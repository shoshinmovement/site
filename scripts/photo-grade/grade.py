"""Non-generative, source-safe Shoshin photographic grading and review tools."""
from __future__ import annotations
import argparse, hashlib, io, json, math, csv, html, shutil
from pathlib import Path
import cv2
import numpy as np
from PIL import Image, ImageCms, ImageDraw, ImageFont, ImageOps, PngImagePlugin

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / 'unedited-images'
WORK = ROOT / '.local/photo-grade'
SRGB_PATH = Path(__file__).with_name('sRGB.icc')
SRGB = SRGB_PATH.read_bytes() if SRGB_PATH.exists() else ImageCms.ImageCmsProfile(ImageCms.createProfile('sRGB')).tobytes()
EXTENSIONS = {'.jpg', '.jpeg', '.png', '.tif', '.tiff', '.webp'}
CONFIG_PATH = Path(__file__).with_name('profiles.json')

def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=2, ensure_ascii=False), encoding='utf-8')

def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def font(size):
    for p in ['C:/Windows/Fonts/arial.ttf', 'C:/Windows/Fonts/segoeui.ttf']:
        if Path(p).exists(): return ImageFont.truetype(p, size)
    return ImageFont.load_default()

def load_rgb(path):
    """Work in sRGB; do not transpose pixels (retain EXIF orientation/dimensions)."""
    im = Image.open(path)
    im.load()
    rgb = im.convert('RGB')
    icc_status = 'assumed sRGB (untagged)'
    if im.info.get('icc_profile'):
        try:
            rgb = ImageCms.profileToProfile(im, ImageCms.ImageCmsProfile(io.BytesIO(im.info['icc_profile'])), ImageCms.ImageCmsProfile(io.BytesIO(SRGB)), outputMode='RGB')
            icc_status = 'converted from embedded ICC to sRGB'
        except Exception as e:
            raise ValueError(f'Cannot safely interpret embedded ICC: {e}') from e
    return im, rgb, icc_status

def sample_metrics(rgb):
    sm = rgb.copy(); sm.thumbnail((900,900), Image.Resampling.LANCZOS)
    a = np.asarray(sm, dtype=np.float32)/255
    y = a @ np.array([.2126,.7152,.0722], dtype=np.float32)
    spread = a.max(2)-a.min(2)
    p = np.percentile(y,[1,5,25,50,75,95,99])
    mono = bool(np.percentile(spread,95)<.026)
    # Restrict cast evidence to near-neutral, non-clipped surfaces; never grey-world a whole scene.
    neutral = (spread < .16) & (y>.18) & (y<.88)
    neutral_rgb = np.median(a[neutral],axis=0) if neutral.sum()>100 else np.ones(3)*.5
    neutral_rgb /= max(float(np.mean(neutral_rgb)),1e-5)
    hsv = cv2.cvtColor(a,cv2.COLOR_RGB2HSV)
    return {'luma_percentiles':p.tolist(), 'mean_luma':float(y.mean()),
            'saturation_median':float(np.median(hsv[:,:,1])),
            'saturation_p90':float(np.percentile(hsv[:,:,1],90)),
            'neutral_rgb':neutral_rgb.tolist(), 'neutral_fraction':float(neutral.mean()),
            'monochrome':mono, 'channel_spread_p95':float(np.percentile(spread,95)),
            'highlight_clipped_fraction':float(np.mean(y>=.985)),
            'channel_clipped_fraction':float(np.mean(a.max(2)>=.995)),
            'black_clipped_fraction':float(np.mean(y<=.012)),
            'sharpness_proxy':float(cv2.Laplacian((y*255).astype(np.uint8),cv2.CV_32F).var())}

def original_batch_files(root):
    """Keep separately catalogued additions out of the original picker's sorted IDs."""
    additions = json.loads(Path(__file__).with_name('studio-additions.json').read_text(encoding='utf-8'))
    if root == SOURCE:
        additions.extend(json.loads(Path(__file__).with_name('alternate-exports.json').read_text(encoding='utf-8')))
    separate = {root / entry['path'] for entry in additions}
    if root == ROOT / 'edited-images':
        portrait = json.loads(Path(__file__).with_name('portrait-config.json').read_text(encoding='utf-8'))
        separate.add(ROOT / portrait['master'])
    return (p for p in root.rglob('*') if p.is_file() and p not in separate)

def inventory():
    if (WORK.parent / 'site-cleanup/originals.json').exists() and (WORK / 'inventory.json').exists():
        raise RuntimeError('The existing inventory maps archived IDs. Use grade-studio-additions.py for new imports.')
    files=sorted(p for p in original_batch_files(SOURCE) if p.suffix.lower() in EXTENSIONS)
    review_path=Path(__file__).with_name('source-review.json')
    reviewed=json.loads(review_path.read_text(encoding='utf-8')) if review_path.exists() else {}
    records=[]
    for i,path in enumerate(files,1):
        rec={'id':f'{i:03}', 'path':path.relative_to(SOURCE).as_posix(), 'sha256':sha256(path), 'bytes':path.stat().st_size}
        try:
            im,rgb,icc=load_rgb(path)
            rec.update(width=im.width,height=im.height,mode=im.mode,format=im.format,icc_status=icc,
                       orientation=im.getexif().get(274,1), has_exif=bool(im.info.get('exif')),has_xmp=bool(im.info.get('xmp')), **sample_metrics(rgb))
            flags=[]
            if min(im.size)<900 or im.width*im.height<1_000_000: flags.append('low resolution: limited crop/large-print latitude')
            if rec['highlight_clipped_fraction']>.01: flags.append('pre-existing clipped highlights; detail cannot be recovered')
            if rec['channel_clipped_fraction']>.03: flags.append('pre-existing colour-channel clipping')
            if rec['black_clipped_fraction']>.06: flags.append('pre-existing blocked blacks')
            if not rec['monochrome'] and max(rec['neutral_rgb'])/min(rec['neutral_rgb'])>1.2: flags.append('possible colour cast; neutral evidence requires visual confirmation')
            if rec['sharpness_proxy']<45: flags.append('possible softness or intentional shallow depth of field')
            rec['flags']=flags
            note=reviewed.get(rec['path'],{})
            if note.get('sha256')==rec['sha256']:
                rec['monochrome']=note.get('monochrome',rec['monochrome'])
                rec['visual_review']=note.get('visual_review','')
                rec['flags']+=note.get('extra_flags',[])
                if rec['monochrome']: rec['flags']=[f for f in rec['flags'] if 'colour cast' not in f]
        except Exception as e: rec['error']=str(e)
        records.append(rec)
        if i%25==0: print(f'Audited {i}/{len(files)}',flush=True)
    write_json(WORK/'inventory.json',records)
    write_issues(records, WORK/'source-issues.csv')
    sheet_dir=WORK/'inventory-sheets'; sheet_dir.mkdir(parents=True,exist_ok=True)
    for start in range(0,len(records),35):
        canvas=Image.new('RGB',(1500,1730),'#17191a'); d=ImageDraw.Draw(canvas)
        d.text((20,12),f'SHOSHIN / SOURCE AUDIT / {start+1}–{min(start+35,len(records))}',font=font(24),fill='white')
        for j,r in enumerate(records[start:start+35]):
            x=(j%5)*300; y=55+(j//5)*238
            if 'error' not in r:
                im,rgb,_=load_rgb(SOURCE/r['path']); rgb.info['exif']=im.info.get('exif',b'')
                thumb=ImageOps.exif_transpose(rgb); thumb.thumbnail((290,192))
                canvas.paste(thumb,(x+(300-thumb.width)//2,y+(192-thumb.height)//2))
                label=f"{r['id']} | {r['width']}×{r['height']}"+(' | MONO' if r['monochrome'] else '')
                d.text((x+7,y+195),label,font=font(15),fill='white')
                d.text((x+7,y+215),r['path'][:37],font=font(11),fill='#aeb5b9')
        canvas.save(sheet_dir/f'audit-{start//35+1:02}.jpg',quality=92,subsampling=0)
    print(json.dumps({'files':len(records),'errors':[r for r in records if 'error' in r], 'monochrome':[r['id'] for r in records if r.get('monochrome')], 'sheets':str(sheet_dir)},indent=2))

def write_issues(records,path):
    with path.open('w',newline='',encoding='utf-8-sig') as f:
        writer=csv.writer(f); writer.writerow(['id','path','width','height','flags'])
        for rec in records:
            if rec.get('flags') or rec.get('error'):
                writer.writerow([rec['id'],rec['path'],rec.get('width',''),rec.get('height',''),'; '.join(rec.get('flags',[])) or rec.get('error','')])

def parameters(rec, config, profile):
    ad=config['adaptive']; override=config['overrides'].get(rec['path'],{})
    if override.get('reference_source_sha256') and override['reference_source_sha256']!=rec.get('sha256'):
        raise ValueError(f'Image-specific reference no longer matches {rec["path"]}; review the override')
    mono=override.get('monochrome',rec['monochrome'])
    p1,p5,p25,p50,p75,p95,p99=rec['luma_percentiles']
    # High-key walls and dark equipment are scene content: do not histogram-match them.
    ev=float(np.clip((.34-rec['mean_luma'])*1.1,0,ad['max_exposure_ev'])) if p75<.63 else 0.
    ev=override.get('exposure_ev',ev)
    mid=float(np.clip((ad['target_midtone']-p50)*.12,-ad['max_midtone_shift'],ad['max_midtone_shift'])) if .18<p50<.62 else 0.
    neutral=np.array(rec['neutral_rgb'],np.float32)
    wb=np.clip((1/neutral)**ad['auto_wb_strength'],1/ad['max_wb_gain'],ad['max_wb_gain']) if rec['neutral_fraction']>.12 else np.ones(3)
    if override.get('wb_disabled'): wb=np.ones(3)
    if 'wb_gains' in override: wb=np.array(override['wb_gains'],np.float32)
    # Applying scene-wide corrective gains in encoded RGB is intentionally restrained.
    wb=wb/float(wb @ np.array([.2126,.7152,.0722]))
    sat=profile['saturation']-float(np.clip((rec['saturation_p90']-.55)*.15,0,ad['max_additional_saturation_reduction']))
    return {'monochrome':mono,'exposure_ev':ev,'midtone_shift':mid,'wb_gains':wb.tolist(),
            'saturation':override.get('saturation',sat),
            'black_refinement':min(.055,max(0,p1-.035)*.45),
            'white_refinement':min(.040,max(0,.95-p99)*.30),
            'neutral_chroma_curve':override.get('neutral_chroma_curve',[]),
            'sharpen':profile['sharpen'] if rec['width']*rec['height']>=1_200_000 and rec['sharpness_proxy']<1600 else 0.,
            'note':override.get('note','Adaptive measured correction; inspect skin and scene neutrals.')}

LUMA=np.array([.2126,.7152,.0722],np.float32)

def smoothstep(lo,hi,x):
    z=np.clip((x-lo)/(hi-lo),0,1)
    return z*z*(3-2*z)

def monotone_curve(nodes, samples=4096):
    """Shape-preserving cubic Hermite LUT; strictly ordered input/output anchors."""
    xy=np.array(nodes,np.float64); x=xy[:,0]; y=xy[:,1]
    if np.any(np.diff(x)<=0) or np.any(np.diff(y)<0):
        raise ValueError('Tone anchors must increase monotonically')
    h=np.diff(x); slopes=np.diff(y)/h; tangent=np.zeros(len(x))
    tangent[0]=slopes[0]; tangent[-1]=slopes[-1]
    for i in range(1,len(x)-1):
        if slopes[i-1]>0 and slopes[i]>0:
            w1=2*h[i]+h[i-1]; w2=h[i]+2*h[i-1]
            tangent[i]=(w1+w2)/(w1/slopes[i-1]+w2/slopes[i])
    grid=np.linspace(0,1,samples); idx=np.clip(np.searchsorted(x,grid,side='right')-1,0,len(x)-2)
    t=np.clip((grid-x[idx])/h[idx],0,1)
    curve=((2*t**3-3*t**2+1)*y[idx]+(t**3-2*t**2+t)*h[idx]*tangent[idx]
           +(-2*t**3+3*t**2)*y[idx+1]+(t**3-t**2)*h[idx]*tangent[idx+1])
    return curve.astype(np.float32)

def prepare_parameters(rec,config,profile,source_path=None):
    """Fit a shared tonal finish to each graded image, excluding uniform walls from midtone metering."""
    par=parameters(rec,config,profile)
    tuning=profile.get('tonal_consistency')
    if not tuning or not tuning.get('enabled'): return par
    original,rgb,_=load_rgb(source_path if source_path is not None else SOURCE/rec['path'])
    rgb.thumbnail((900,900),Image.Resampling.LANCZOS)
    rendered=grade_tile(np.asarray(rgb,np.float32)/255,par,profile).astype(np.float32)/255
    y=rendered@LUMA; valid=np.ones(y.shape,bool)
    if 'A' in original.getbands():
        alpha=original.getchannel('A'); alpha=alpha.resize(rgb.size,Image.Resampling.LANCZOS)
        valid=np.asarray(alpha)>.98*255
    if valid.sum()<200: return par
    blur=cv2.GaussianBlur(y,(0,0),4)
    local_var=np.maximum(cv2.GaussianBlur(y*y,(0,0),4)-blur*blur,0)
    texture=valid & (local_var>tuning['texture_std_min']**2) & (y>.10) & (y<.85)
    # Meter detail-bearing midtones, not the proportion of white wall or black mat in frame.
    midpixels=y[texture] if texture.sum()>300 else y[valid & (y>.10) & (y<.85)]
    if not len(midpixels): midpixels=y[valid]
    mid=float(np.median(midpixels))
    low,shadow,high,white=np.percentile(y[valid],[1,10,90,99]).tolist()
    targets=tuning['targets']; nodes=[[0.,0.]]
    candidates=[]
    def target(value,name,strength,down,up):
        return value+float(np.clip((targets[name]-value)*strength,-down,up))
    if .006<low<mid-.04:
        candidates.append([low,target(low,'black',.85,.14,.012)])
    if low+.035<shadow<mid-.07:
        candidates.append([shadow,target(shadow,'shadow',.70,.065,.055)])
    if .14<mid<.82:
        candidates.append([mid,target(mid,'midtone',.80,.08,.09)])
    if mid+.08<high<white-.025:
        candidates.append([high,target(high,'highlight',.75,.06,.065)])
    if mid+.06<white<.995:
        candidates.append([white,target(white,'white',.80,.075,.075)])
    for x,out in sorted(candidates):
        if x>nodes[-1][0]+.025 and x<.975:
            nodes.append([x,float(np.clip(out,.004,.975))])
    nodes.append([1.,.985])
    # Enforce positive, bounded slopes. No flattening, posterization or tonal inversions.
    for _ in range(3):
        for i in range(1,len(nodes)-1):
            gap=nodes[i][0]-nodes[i-1][0]
            nodes[i][1]=float(np.clip(nodes[i][1],nodes[i-1][1]+.25*gap,nodes[i-1][1]+2.7*gap))
        for i in range(len(nodes)-2,0,-1):
            gap=nodes[i+1][0]-nodes[i][0]
            nodes[i][1]=float(np.clip(nodes[i][1],nodes[i+1][1]-2.7*gap,nodes[i+1][1]-.25*gap))
    par['tone_curve_nodes']=nodes
    par['tone_metering']={'detail_midtone_before':mid,'black_before':low,'shadow_before':shadow,
                          'highlight_before':high,'white_before':white,
                          'detail_pixel_fraction':float(texture.mean()),'targets':targets}
    return par

def grade_tile(a, par, profile):
    # Only deterministic tonal/colour operations; no geometric or content changes.
    if not par['monochrome']:
        # Image-specific measured neutral references can remove a baked-in split cast.
        # This is a smooth luminance-indexed colour curve, not a spatial/content edit.
        if par['neutral_chroma_curve']:
            curve=np.array(par['neutral_chroma_curve'],np.float32)
            source_y=a@LUMA
            for channel in range(3):
                a[:,:,channel]-=np.interp(source_y,curve[:,0],curve[:,channel+1])
            a=np.clip(a,0,1)
        a=a*np.array(par['wb_gains'],np.float32)
    if par['exposure_ev']:
        exposure_weight=1-smoothstep(.55,.95,np.clip(a@LUMA,0,1))
        linear=np.where(a<=.04045,a/12.92,((a+.055)/1.055)**2.4)
        linear*=1+(2**par['exposure_ev']-1)*exposure_weight[:,:,None]
        a=np.where(linear<=.0031308,linear*12.92,1.055*np.maximum(linear,0)**(1/2.4)-.055)
    y=a@LUMA
    if not par['monochrome']:
        hsv=cv2.cvtColor(np.clip(a,0,1).astype(np.float32),cv2.COLOR_RGB2HSV)
        hue=hsv[:,:,0]; sat=hsv[:,:,1]
        hue_dist=np.minimum(np.abs(hue-25),360-np.abs(hue-25))
        skin=np.exp(-(hue_dist/25)**2)*smoothstep(.06,.2,sat)*(1-smoothstep(.6,.85,sat))
        # Protect plausible skin colours without face detection, masks, or reconstruction.
        sat_scale=1+(par['saturation']-1)*(1-.65*skin)
        a=y[:,:,None]+(a-y[:,:,None])*sat_scale[:,:,None]
        warmth=profile['warmth']*4*y*(1-y)
        a+=warmth[:,:,None]*np.array([.6,.06,-.8],np.float32)
        y=a@LUMA
    tone=(y+par['midtone_shift']*4*y*(1-y)
          +profile['contrast']*(y-.45)*4*y*(1-y)
          +profile['shadow_lift']*np.exp(-(y/.22)**2)*y/(y+.025)
          -profile['highlight_rolloff']*smoothstep(.72,1,y)
          -par['black_refinement']*(1-y)**2
          +par['white_refinement']*y**3)
    tone=np.clip(tone,0,1)
    if par.get('tone_curve_nodes'):
        curve=monotone_curve(par['tone_curve_nodes'])
        tone=np.interp(tone,np.linspace(0,1,len(curve)),curve).astype(np.float32)
    if par['sharpen']:
        detail=tone-cv2.GaussianBlur(tone,(0,0),.65)
        # Noise threshold, tiny radius, luma only, and a strict halo bound.
        detail=np.sign(detail)*np.maximum(np.abs(detail)-.004,0)
        tone=np.clip(tone+np.clip(par['sharpen']*detail,-.006,.006),0,1)
    # Additive luma mapping preserves RGB differences; compress chroma only at gamut limits.
    chroma=a-y[:,:,None]
    pos=np.max(chroma,axis=2); neg=-np.min(chroma,axis=2)
    room=np.minimum(1,np.minimum((1-tone)/np.maximum(pos,1e-6),tone/np.maximum(neg,1e-6)))
    out=tone[:,:,None]+chroma*room[:,:,None]
    return np.rint(np.clip(out,0,1)*255).astype(np.uint8)

def jpeg_extra_metadata(source, dest):
    """Copy APP13 IPTC/Photoshop and COM blocks that Pillow otherwise drops.

    EXIF, XMP and the new working ICC are handled explicitly by save_image.
    Do not copy MPF offsets, stale ICC blocks or obsolete JFIF colour declarations.
    """
    data=source.read_bytes(); offset=2; blocks=[]
    while offset+4<len(data) and data[offset]==255:
        marker=data[offset+1]
        if marker in (0xDA,0xD9): break
        size=int.from_bytes(data[offset+2:offset+4],'big')
        if size<2: break
        block=data[offset:offset+2+size]
        if marker in (0xED,0xFE): blocks.append(block)
        offset+=2+size
    if blocks:
        saved=dest.read_bytes(); dest.write_bytes(saved[:2]+b''.join(blocks)+saved[2:])

def save_image(source, output, rec, par, profile, renderer=None):
    if output.resolve().is_relative_to(SOURCE.resolve()): raise ValueError('Output cannot be inside source tree')
    if output.exists(): raise FileExistsError(f'Refusing to overwrite {output}')
    original,rgb,_=load_rgb(source)
    result=Image.new('RGB',rgb.size)
    # Bounded-memory stripes also accommodate the 38 MP panorama at original size.
    for top in range(0,rgb.height,384):
        lo=max(0,top-4); hi=min(rgb.height,top+384+4)
        tile=np.asarray(rgb.crop((0,lo,rgb.width,hi)),np.float32)/255
        rendered=Image.fromarray((renderer or grade_tile)(tile,par,profile))
        result.paste(rendered.crop((0,top-lo,rgb.width,min(top+384,rgb.height)-lo)),(0,top))
    if 'A' in original.getbands(): result.putalpha(original.getchannel('A'))
    output.parent.mkdir(parents=True,exist_ok=True)
    kwargs={'icc_profile':SRGB}
    for key in ('exif','xmp','dpi'):
        if original.info.get(key): kwargs[key]=original.info[key]
    if source.suffix.lower() in ('.jpg','.jpeg'):
        result.save(output,quality=97,subsampling=0,optimize=True,**kwargs)
        jpeg_extra_metadata(source,output)
    elif source.suffix.lower()=='.png':
        pnginfo=PngImagePlugin.PngInfo()
        for key,value in getattr(original,'text',{}).items(): pnginfo.add_itxt(key,value)
        result.save(output,pnginfo=pnginfo,compress_level=6,**kwargs)
    else: raise ValueError('This audited collection supports JPEG and PNG outputs only')
    with Image.open(output) as check:
        assert check.size==original.size, 'Dimension mismatch'
        assert check.getexif().get(274,1)==rec['orientation'], 'Orientation mismatch'
        assert check.info.get('icc_profile')==SRGB, 'Missing working ICC'
        if original.info.get('exif'): assert check.info.get('exif')==original.info['exif'],'EXIF mismatch'
        if original.info.get('xmp'): assert check.info.get('xmp')==original.info['xmp'],'XMP mismatch'
        if 'A' in original.getbands(): assert check.getchannel('A').tobytes()==original.getchannel('A').tobytes(),'Alpha changed'
    return {'output_sha256':sha256(output),'width':result.width,'height':result.height, 'bytes':output.stat().st_size}

def display_image(path):
    im,rgb,_=load_rgb(path); rgb.info['exif']=im.info.get('exif',b'')
    return ImageOps.exif_transpose(rgb)

def contact_sheets(records, config, base, dest, prefix='comparison'):
    keys=list(config['profiles']); columns=['BEFORE / ORIGINAL']+[config['profiles'][k]['label'] for k in keys]
    dest.mkdir(parents=True,exist_ok=True)
    for start in range(0,len(records),5):
        subset=records[start:start+5]
        canvas=Image.new('RGB',(2000,100+len(subset)*370),'#eeeeec'); d=ImageDraw.Draw(canvas)
        d.text((18,12),'SHOSHIN MOVEMENT / EDITORIAL GRADE REVIEW',font=font(27),fill='#172023')
        for col,label in enumerate(columns): d.text((col*500+15,58),label,font=font(21),fill='#172023')
        for row,rec in enumerate(subset):
            y=100+row*370
            for col,key in enumerate([None]+keys):
                source=SOURCE/rec['path'] if key is None else base/key/rec['path']
                im=display_image(source); im.thumbnail((480,310),Image.Resampling.LANCZOS)
                canvas.paste(im,(col*500+(500-im.width)//2,y+(310-im.height)//2))
                d.text((col*500+12,y+316),f"{rec['id']} | {rec['width']} × {rec['height']}",font=font(15),fill='#172023')
                if col==0: d.text((12,y+340),rec['path'][:62],font=font(12),fill='#454b4d')
        canvas.save(dest/f'{prefix}-{start//5+1:02}.jpg',quality=95,subsampling=0,icc_profile=SRGB)

def build_review(records,config):
    from urllib.parse import quote
    dest=WORK/'review'; dest.mkdir(parents=True,exist_ok=True)
    thumbs=dest/'display'; thumbs.mkdir(exist_ok=True)
    blocks=[]
    for rec in records:
        cards=[]
        for key in ['original']+list(config['profiles']):
            path=SOURCE/rec['path'] if key=='original' else WORK/'previews'/key/rec['path']
            im=display_image(path); im.thumbnail((1300,1000),Image.Resampling.LANCZOS)
            name=f"{rec['id']}-{key}.jpg"; im.save(thumbs/name,quality=94,subsampling=0,icc_profile=SRGB)
            full=quote(Path(__import__('os').path.relpath(path,dest)).as_posix(),safe='/')
            label='Before · Original' if key=='original' else config['profiles'][key]['label']
            cards.append(f'<figure><figcaption>{html.escape(label)}</figcaption><a href="{full}" target="_blank"><img loading="lazy" src="display/{name}" alt="{html.escape(label)}: image {rec["id"]}"></a><a href="{full}" target="_blank">Open full resolution ↗</a></figure>')
        note=config['overrides'].get(rec['path'],{}).get('note','')
        blocks.append(f'<section><h2>{rec["id"]} · {html.escape(rec["path"])}</h2><p>{html.escape(rec.get("selection_reason",""))} · {rec["width"]} × {rec["height"]}</p><p>{html.escape(note)}</p><div class="grid">{"".join(cards)}</div><details><summary>Source limitations</summary><ul>{"".join("<li>"+html.escape(f)+"</li>" for f in rec["flags"]) or "<li>No automated issue threshold exceeded.</li>"}</ul></details></section>')
    descriptions=''.join(f'<p><strong>{html.escape(p["label"])}</strong> — {html.escape(p["description"])}</p>' for p in config['profiles'].values())
    sheets=' '.join(f'<a href="../contact-sheets/comparison-{i:02}.jpg" target="_blank">Contact sheet {i}</a>' for i in range(1,math.ceil(len(records)/5)+1))
    page='''<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Shoshin photography — grading review</title><style>body{font:16px/1.5 system-ui,sans-serif;background:#e9e9e6;color:#202628;margin:0}header,main{padding:30px;max-width:2000px;margin:auto}header{border-bottom:1px solid #bfc3c3}h1{font-size:clamp(28px,4vw,48px);margin:0}h2{font-size:19px;overflow-wrap:anywhere}section{padding:22px 0 38px;border-bottom:1px solid #bfc3c3}.grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:15px}figure{margin:0}figcaption{font-weight:700;margin:8px 0}img{display:block;width:100%;height:330px;object-fit:contain;background:#dcdeda}a{color:#154759;margin-right:14px}details{margin-top:14px}.tools{position:sticky;top:0;background:#e9e9e6ee;padding:12px 30px;z-index:2;border-bottom:1px solid #bfc3c3}button{padding:9px 16px;font:inherit;cursor:pointer}body.large .grid{grid-template-columns:repeat(2,minmax(0,1fr))}body.large img{height:65vh}@media(max-width:900px){.grid{grid-template-columns:repeat(2,minmax(0,1fr))}img{height:250px}}@media(max-width:500px){.grid,body.large .grid{grid-template-columns:1fr}}</style><header><h1>Shoshin / Photography review</h1><p>15 representative originals · Three adaptive editorial profiles · Preview only</p>'''+descriptions+f'<p>{sheets}</p><p>Click any image for its original-size file. All original files remain untouched. Use the same screen and brightness when comparing. No generated content, cropping, resizing of master previews, skin smoothing or shape changes. Existing tinted monochrome retains its tint; neutral black-and-white stays neutral. Lost detail in clipped or compressed originals cannot be recreated.</p></header><div class="tools"><button onclick="document.body.classList.toggle(\'large\')">Toggle larger comparisons</button></div><main>'+''.join(blocks)+'</main></html>'
    (dest/'index.html').write_text(page,encoding='utf-8')

def load_audit():
    records=json.loads((WORK/'inventory.json').read_text(encoding='utf-8'))
    current={p.relative_to(SOURCE).as_posix() for p in original_batch_files(SOURCE) if p.suffix.lower() in EXTENSIONS}
    if current!={r['path'] for r in records}: raise ValueError('Source inventory changed; rerun inventory')
    for rec in records:
        if sha256(SOURCE/rec['path'])!=rec['sha256']: raise ValueError(f'Source changed: {rec["path"]}')
    return records

def preview():
    config=json.loads(CONFIG_PATH.read_text(encoding='utf-8')); records=load_audit()
    chosen=[]
    for entry in config['selection']:
        rec=next(r.copy() for r in records if r['id']==entry['id'])
        rec['selection_reason']=entry['reason']; chosen.append(rec)
    if not 12<=len(chosen)<=15: raise ValueError('Select 12–15 representative images')
    report=[]
    for rec in chosen:
        for key,profile in config['profiles'].items():
            par=parameters(rec,config,profile); out=WORK/'previews'/key/rec['path']
            saved=save_image(SOURCE/rec['path'],out,rec,par,profile)
            report.append({'id':rec['id'],'source':rec['path'],'profile':key,'parameters':par,**saved})
        print(f'Previewed {rec["id"]}: {rec["path"]}',flush=True)
    write_json(WORK/'preview-report.json',report)
    write_json(WORK/'selected-images.json',chosen)
    shutil.copy2(CONFIG_PATH,WORK/'preview-config.json')
    contact_sheets(chosen,config,WORK/'previews',WORK/'contact-sheets')
    build_review(chosen,config)
    load_audit() # Verify every source hash again after rendering.
    print('Finished: 45 full-resolution previews; originals verified unchanged.',flush=True)

def process_all(approved_profile):
    config=json.loads(CONFIG_PATH.read_text(encoding='utf-8'))
    approval=config['approval']
    if not approval['approved'] or approval['selected_profile']!=approved_profile:
        raise ValueError('Full processing is locked until user approval is recorded in profiles.json')
    profile=config['profiles'][approved_profile]; records=load_audit(); dest=ROOT/'edited-images'
    if dest.exists(): raise FileExistsError('edited-images already exists; review it before a new run')
    plan_path=WORK/'tonal-plan.json'
    plan=json.loads(plan_path.read_text(encoding='utf-8')) if plan_path.exists() else None
    if plan and (plan['config_sha256']!=sha256(CONFIG_PATH) or plan['profile']!=approved_profile):
        raise ValueError('Tonal plan is stale; run plan again after configuration changes')
    report=[]
    for rec in records:
        if 'error' in rec: report.append(rec); continue
        par=plan['images'][rec['path']]['parameters'] if plan else prepare_parameters(rec,config,profile)
        if plan and plan['images'][rec['path']]['source_sha256']!=rec['sha256']:
            raise ValueError('Source does not match tonal plan')
        saved=save_image(SOURCE/rec['path'],dest/rec['path'],rec,par,profile)
        report.append({'id':rec['id'],'source':rec['path'],'flags':rec['flags'],'parameters':par,**saved})
        write_json(WORK/'final-progress.json',report)
        print(f'Processed {rec["id"]}/{len(records)}',flush=True)
    write_json(WORK/'final-report.json',report)
    write_issues(records,WORK/'final-issues.csv')
    contact_sheets_final(records,profile,dest,WORK/'final-contact-sheets')
    load_audit()
    write_json(WORK/'final-config.json',config)
    print('Collection rendered; all original hashes verified. Inspect every final QA sheet before delivery.',flush=True)

def plan_collection(profile_key):
    config=json.loads(CONFIG_PATH.read_text(encoding='utf-8'))
    profile=config['profiles'][profile_key]; records=load_audit()
    plan={'config_sha256':sha256(CONFIG_PATH),'profile':profile_key,'images':{}}
    pilot=WORK/'tonal-pilot'; pilot.mkdir(exist_ok=True)
    selected={x['id'] for x in config['selection']}
    for rec in records:
        if 'error' in rec: continue
        par=prepare_parameters(rec,config,profile)
        if par.get('tone_curve_nodes'):
            curve=monotone_curve(par['tone_curve_nodes'])
            assert np.min(np.diff(curve))>=-1e-7, 'Non-monotonic image curve'
        plan['images'][rec['path']]={'source_sha256':rec['sha256'],'parameters':par}
        if rec['id'] in selected:
            original,rgb,_=load_rgb(SOURCE/rec['path']); rgb.thumbnail((1000,1000))
            graded=Image.fromarray(grade_tile(np.asarray(rgb,np.float32)/255,par,profile))
            graded.info['exif']=original.info.get('exif',b'')
            ImageOps.exif_transpose(graded).save(pilot/f'{rec["id"]}.jpg',quality=95,subsampling=0,icc_profile=SRGB)
        if int(rec['id'])%25==0: print(f'Planned {rec["id"]}/{len(records)}',flush=True)
    write_json(WORK/'tonal-plan.json',plan)
    chosen=[r for r in records if r['id'] in selected]
    for start in range(0,len(chosen),5):
        canvas=Image.new('RGB',(1800,1900),'#eeeeec'); d=ImageDraw.Draw(canvas)
        for col,label in enumerate(['SOURCE','APPROVED DEFINED NEUTRAL','DEFINED NEUTRAL + TONAL MATCH']):
            d.text((col*600+10,18),label,font=font(20),fill='#172023')
        for row,rec in enumerate(chosen[start:start+5]):
            for col,path in enumerate([SOURCE/rec['path'],WORK/'previews'/profile_key/rec['path'],pilot/f'{rec["id"]}.jpg']):
                im=display_image(path); im.thumbnail((580,320))
                canvas.paste(im,(col*600+(600-im.width)//2,65+row*365+(320-im.height)//2))
                d.text((col*600+12,65+row*365+325),rec['id']+' | '+rec['path'][:65],font=font(12),fill='#172023')
        canvas.save(pilot/f'pilot-{start//5+1:02}.jpg',quality=94,subsampling=0,icc_profile=SRGB)
    print(f'Planned {len(plan["images"])} photographs. Individual curves verified monotonic.',flush=True)

def contact_sheets_final(records,profile,base,dest,only_ids=None):
    dest.mkdir(parents=True,exist_ok=True)
    for start in range(0,len(records),24):
        if only_ids is not None and not any(r['id'] in only_ids for r in records[start:start+24]): continue
        canvas=Image.new('RGB',(1800,1750),'#eeeeec'); d=ImageDraw.Draw(canvas)
        d.text((20,12),'SHOSHIN / FINAL QA / '+profile['label'],font=font(25),fill='#172023')
        for j,rec in enumerate(records[start:start+24]):
            path=base/rec['path']
            if not path.exists(): continue
            im=display_image(path); im.thumbnail((430,235))
            x=(j%4)*450; y=60+(j//4)*280
            canvas.paste(im,(x+(450-im.width)//2,y+(235-im.height)//2))
            d.text((x+10,y+240),rec['id']+' | '+rec['path'][:50],font=font(12),fill='#172023')
        canvas.save(dest/f'final-qa-{start//24+1:02}.jpg',quality=94,subsampling=0,icc_profile=SRGB)

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command',choices=['inventory','preview','plan','process'])
    parser.add_argument('--approved-profile',choices=['A-clean-neutral','B-soft-warm','C-defined-neutral'])
    args=parser.parse_args()
    if args.command=='inventory': inventory()
    elif args.command=='preview': preview()
    elif args.command=='process': process_all(args.approved_profile)
    elif args.command=='plan': plan_collection(args.approved_profile or 'C-defined-neutral')
