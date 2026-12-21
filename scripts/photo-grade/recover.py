"""Image-specific, non-generative reduction of baked-in photographic filters.

This is a separate, reviewable proposal. It never updates edited-images.
Neutral surfaces are marked manually; per-channel inverse curves reduce split casts.
"""
import argparse, json, html, os, csv, re, shutil
from pathlib import Path
from urllib.parse import quote, unquote
import cv2
import numpy as np
from PIL import Image,ImageDraw,ImageOps
import grade as g

DEST=g.WORK/'filter-recovery'
CONFIG=Path(__file__).with_name('recovery-config.json')

def isotonic(values,weights):
    blocks=[]
    for index,(value,weight) in enumerate(zip(values,weights)):
        blocks.append([index,index,weight,float(value)*weight])
        while len(blocks)>1 and blocks[-2][3]/blocks[-2][2]>blocks[-1][3]/blocks[-1][2]:
            b=blocks.pop(); a=blocks.pop(); blocks.append([a[0],b[1],a[2]+b[2],a[3]+b[3]])
    result=np.zeros(len(values),np.float64)
    for lo,hi,w,total in blocks: result[lo:hi+1]=total/w
    return result

def bounded_nodes(points,endpoint=1.):
    """Neutral sample constraints, ordered and slope-limited to avoid channel inversions."""
    points=sorted(points,key=lambda p:p[0]); merged=[]
    for x,y,w in points:
        if merged and x-merged[-1][0]<.018:
            old=merged[-1]; total=old[2]+w
            merged[-1]=[(old[0]*old[2]+x*w)/total,(old[1]*old[2]+y*w)/total,total]
        else: merged.append([x,y,w])
    x=np.array([p[0] for p in merged]); y=isotonic([p[1] for p in merged],[p[2] for p in merged])
    y[0]=0; y[-1]=endpoint
    for _ in range(4):
        for i in range(1,len(x)-1): y[i]=np.clip(y[i],y[i-1]+.15*(x[i]-x[i-1]),y[i-1]+3.5*(x[i]-x[i-1]))
        for i in range(len(x)-2,0,-1): y[i]=np.clip(y[i],y[i+1]-3.5*(x[i+1]-x[i]),y[i+1]-.15*(x[i+1]-x[i]))
    return np.column_stack([x,y]).tolist()

def fit_neutrals(rgb,regions,config):
    pixels=np.asarray(rgb,np.float32)/255; samples=[]
    for box in regions:
        x0,y0,x1,y1=box
        patch=pixels[int(y0*rgb.height):int(y1*rgb.height),int(x0*rgb.width):int(x1*rgb.width)]
        value=np.median(patch.reshape(-1,3),axis=0); y=float(value@g.LUMA)
        if .025<y<.965:
            samples.append({'box':box,'rgb':value.tolist(),'luma':y})
    if len(samples)<2: raise ValueError('Insufficient non-clipped neutral reference samples')
    curves=[]
    for channel in range(3):
        pts=[[0.,0.,50.],[1.,1.,50.]]
        for s in samples:
            x=s['rgb'][channel]; y=s['luma']
            if .012<x<.985:
                warm=[.002,0.,-.003][channel]*4*y*(1-y)
                target=x+np.clip((y+warm-x)*config['neutralization_strength'],-.22,.22)
                pts.append([x,float(target),1.])
        curves.append(bounded_nodes(pts))
    return curves,samples

def fit_lab_cast(samples):
    measured=[]
    for sample in samples:
        lab=cv2.cvtColor(np.array(sample['rgb'],np.float32)[None,None,:],cv2.COLOR_RGB2LAB)[0,0]
        measured.append([float(lab[0]),float(np.clip(lab[1]*.96,-40,40)),float(np.clip((lab[2]-1)*.96,-40,40))])
    merged=[]
    for sample in sorted(measured):
        if merged and sample[0]-merged[-1][0]<6: merged[-1]=((np.array(merged[-1])+sample)/2).tolist()
        else: merged.append(sample)
    points=np.array([[0,0,0]]+merged+[[100,0,0]],np.float32)
    grid=np.linspace(0,100,1024); curves=[]
    for channel in [1,2]:
        values=np.interp(grid,points[:,0],points[:,channel])
        values=cv2.GaussianBlur(values[:,None].astype(np.float32),(1,0),sigmaX=0,sigmaY=12)[:,0]
        curves.append(values)
    return [[float(grid[k]),float(curves[0][k]),float(curves[1][k])] for k in range(0,1024,16)]+[[100,0,0]]

def recover_tile(a,plan,config):
    if plan.get('base_grade_parameters'):
        a=g.grade_tile(a,plan['base_grade_parameters'],plan['base_profile']).astype(np.float32)/255
    if plan.get('tint_retention') is not None:
        y=a@g.LUMA; a=y[:,:,None]+(a-y[:,:,None])*plan['tint_retention']
    elif plan.get('lab_cast_curve'):
        lab=cv2.cvtColor(np.clip(a,0,1).astype(np.float32),cv2.COLOR_RGB2LAB)
        nodes=np.array(plan['lab_cast_curve'],np.float32)
        for channel in [1,2]:
            correction=np.interp(lab[:,:,0],nodes[:,0],nodes[:,channel])
            lab[:,:,channel]-=correction*plan.get('lab_strength',1.)
        chroma=np.sqrt(lab[:,:,1]**2+lab[:,:,2]**2)
        target=np.where(chroma>45,45+20*(1-np.exp(-(chroma-45)/20)),chroma)
        scale=np.minimum(1,target/np.maximum(chroma,1e-5))*plan.get('chroma_retention',.97)
        lab[:,:,1:]*=scale[:,:,None]
        a=np.clip(cv2.cvtColor(lab,cv2.COLOR_LAB2RGB),0,1)
    else:
        adjusted=np.empty_like(a)
        for channel,nodes in enumerate(plan['channel_curves']):
            lut=g.monotone_curve(nodes)
            adjusted[:,:,channel]=np.interp(a[:,:,channel],np.linspace(0,1,len(lut)),lut)
        a=np.clip(adjusted,0,1)
        lab=cv2.cvtColor(a,cv2.COLOR_RGB2LAB)
        chroma=np.sqrt(lab[:,:,1]**2+lab[:,:,2]**2)
        # Quiet the most excessive filter colours while retaining real garment/mat colour.
        target=np.where(chroma>45,45+20*(1-np.exp(-(chroma-45)/20)),chroma)
        scale=np.minimum(1,target/np.maximum(chroma,1e-5))*plan.get('chroma_retention',config['chroma_retention'])
        lab[:,:,1:]*=scale[:,:,None]
        a=np.clip(cv2.cvtColor(lab,cv2.COLOR_LAB2RGB),0,1)
    y=a@g.LUMA
    if plan.get('tone_nodes'):
        lut=g.monotone_curve(plan['tone_nodes']); tone=np.interp(y,np.linspace(0,1,len(lut)),lut).astype(np.float32)
    else: tone=y
    chroma=a-y[:,:,None]; pos=chroma.max(2); neg=-chroma.min(2)
    room=np.minimum(1,np.minimum((1-tone)/np.maximum(pos,1e-6),tone/np.maximum(neg,1e-6)))
    out=tone[:,:,None]+chroma*room[:,:,None]
    return np.rint(np.clip(out,0,1)*255).astype(np.uint8)

def make_plan(rec,config,regions,source_path=None):
    original,rgb,_=g.load_rgb(source_path if source_path is not None else g.SOURCE/rec['path'])
    entry=regions[rec['id']]; plan={'source_sha256':rec['sha256'],'source':rec['path']}
    method=config.get('methods',{}).get(rec['id'],'channel')
    plan['method']=method
    if isinstance(entry,dict): plan.update(entry)
    elif method=='current-soft':
        prior=json.loads((g.WORK/'tonal-plan.json').read_text(encoding='utf-8'))
        existing=json.loads(g.CONFIG_PATH.read_text(encoding='utf-8'))
        base=existing['profiles']['C-defined-neutral'].copy(); base['contrast']=.03; base['highlight_rolloff']=.018
        plan.update(base_grade_parameters=prior['images'][rec['path']]['parameters'],base_profile=base,tint_retention=.94)
    else:
        curves,samples=fit_neutrals(rgb,entry,config)
        plan.update(channel_curves=curves,neutral_samples=samples)
        if method=='lab': plan['lab_cast_curve']=fit_lab_cast(samples)
    if rec['id'] in config.get('chroma_overrides',{}): plan['chroma_retention']=config['chroma_overrides'][rec['id']]
    if rec['id'] in config.get('lab_strength_overrides',{}): plan['lab_strength']=config['lab_strength_overrides'][rec['id']]
    sample=rgb.copy(); sample.thumbnail((900,900))
    corrected=recover_tile(np.asarray(sample,np.float32)/255,plan,config).astype(np.float32)/255
    y=corrected@g.LUMA; blur=cv2.GaussianBlur(y,(0,0),4)
    variance=np.maximum(cv2.GaussianBlur(y*y,(0,0),4)-blur*blur,0)
    detail=(variance>.012**2)&(y>.12)&(y<.84)
    mid=float(np.median(y[detail])) if detail.sum()>300 else float(np.median(y))
    p1,p10,p90,p99=np.percentile(y,[1,10,90,99]).tolist()
    t=config['tonal_targets']; pts=[[0,0,100],[1,.985,100]]
    if .008<p1<mid-.04: pts.append([p1,p1+np.clip((t['black']-p1)*.8,-.14,.018),2])
    if p1+.03<p10<mid-.06: pts.append([p10,p10+np.clip((t['shadow']-p10)*.65,-.07,.065),2])
    if .14<mid<.82: pts.append([mid,mid+np.clip((t['midtone']-mid)*.8,-.10,.12),3])
    if mid+.09<p90<p99-.025: pts.append([p90,p90+np.clip((t['highlight']-p90)*.65,-.09,.07),2])
    if mid+.08<p99<.975: pts.append([p99,p99+np.clip((t['white']-p99)*.7,-.08,.08),2])
    plan['tone_nodes']=bounded_nodes(pts,endpoint=.985)
    plan['tone_metering']={'black':p1,'shadow':p10,'detail_midtone':mid,'highlight':p90,'white':p99}
    return plan

def process():
    config=json.loads(CONFIG.read_text(encoding='utf-8'))
    regions=json.loads(Path(__file__).with_name('recovery-regions.json').read_text(encoding='utf-8'))
    records=g.load_audit(); byid={r['id']:r for r in records}; report=[]
    old_hashes={r['path']:g.sha256(g.ROOT/'edited-images'/r['path']) for r in records}
    approved={}; approved_dir=None
    if config.get('reuse_approved'):
        approved_dir=(g.WORK/config['reuse_approved']).resolve()
        if not approved_dir.is_relative_to(g.WORK.resolve()): raise ValueError('Approved review must stay inside local workspace')
        approved={r['id']:r for r in json.loads((approved_dir/'report.json').read_text(encoding='utf-8'))}
    for image_id in config['selection']:
        rec=byid[image_id]
        output=DEST/'images'/rec['path']
        if image_id in approved:
            previous=approved[image_id]
            assert previous['parameters']['source_sha256']==rec['sha256']
            source=approved_dir/'images'/rec['path']; assert g.sha256(source)==previous['output_sha256']
            if output.exists(): raise FileExistsError(output)
            output.parent.mkdir(parents=True,exist_ok=True); shutil.copy2(source,output)
            assert g.sha256(output)==previous['output_sha256']
            report.append({**previous,'reused_approved_preview':True})
        else:
            plan=make_plan(rec,config,regions)
            saved=g.save_image(g.SOURCE/rec['path'],output,rec,plan,config,renderer=recover_tile)
            report.append({'id':image_id,'path':rec['path'],'parameters':plan,**saved})
        g.write_json(DEST/'report.json',report)
        print(f'Recovered preview {image_id}',flush=True)
    g.write_json(DEST/'config.json',config)
    g.write_json(DEST/'regions.json',{i:regions[i] for i in config['selection']})
    build_review([byid[i] for i in config['selection']],byid,config)
    for path,digest in old_hashes.items(): assert g.sha256(g.ROOT/'edited-images'/path)==digest
    g.load_audit()
    g.write_json(DEST/'validation.json',{'original_count':len(records),'originals_hashes_unchanged':True,'existing_edited_hashes_unchanged':True,'recovery_previews':len(report),'full_resolution_preserved':True,'metadata_checked_by_save_image':True})
    print('Recovery comparisons ready; originals and the current edited collection verified unchanged.',flush=True)

def build_review(records,byid,config):
    display=DEST/'display'; display.mkdir(exist_ok=True)
    def thumb(path,name,size=(1100,800)):
        im=g.display_image(path); im.thumbnail(size); im.save(display/name,quality=94,subsampling=0,icc_profile=g.SRGB)
    refs=[]
    for image_id in config['mcleod_references']:
        rec=byid[image_id]; thumb(g.ROOT/'edited-images'/rec['path'],f'reference-{image_id}.jpg')
        refs.append(f'<figure><img src="display/reference-{image_id}.jpg" alt="McLeod reference {image_id}"><figcaption>McLeod reference {image_id}</figcaption></figure>')
    cards=[]
    comparison_base=(g.WORK/config['comparison_base']).resolve() if config.get('comparison_base') else g.ROOT/'edited-images'
    for rec in records:
        figures=[]
        for key,label,path in [('source','Original filtered source',g.SOURCE/rec['path']),('current','Previous Defined Neutral',comparison_base/rec['path']),('recovered','Filter reduced · McLeod direction',DEST/'images'/rec['path'])]:
            name=f'{rec["id"]}-{key}.jpg'; thumb(path,name)
            url=quote(Path(os.path.relpath(path,DEST)).as_posix(),safe='/')
            figures.append(f'<figure><figcaption>{label}</figcaption><a target="_blank" href="{url}"><img loading="lazy" src="display/{name}" alt="{label} {rec["id"]}"></a><a target="_blank" href="{url}">Full resolution</a></figure>')
        flags=''.join('<li>'+html.escape(f)+'</li>' for f in rec.get('flags',[]))
        cards.append(f'<section><h2>{rec["id"]} · {html.escape(rec["path"])}</h2><div class="grid">{"".join(figures)}</div><details><summary>Source limitations and review notes</summary><ul>{flags}</ul></details></section>')
    sheets=[]
    for start in range(0,len(records),5):
        canvas=Image.new('RGB',(1800,1930),'#eeefec'); d=ImageDraw.Draw(canvas)
        for col,label in enumerate(['ORIGINAL FILTERED SOURCE','CURRENT DEFINED NEUTRAL','FILTER REDUCED / MCLEOD DIRECTION']): d.text((col*600+10,18),label,font=g.font(19),fill='#202829')
        for row,rec in enumerate(records[start:start+5]):
            for col,key in enumerate(['source','current','recovered']):
                im=Image.open(display/f'{rec["id"]}-{key}.jpg'); im.thumbnail((580,320)); canvas.paste(im,(col*600+(600-im.width)//2,65+row*370+(320-im.height)//2))
                d.text((col*600+10,65+row*370+326),rec['id']+' | '+rec['path'][:64],font=g.font(12),fill='#202829')
        filename=f'comparison-{start//5+1:02}.jpg'; canvas.save(DEST/filename,quality=95,subsampling=0,icc_profile=g.SRGB)
        sheets.append(f'<a href="{filename}" target="_blank">Contact sheet {len(sheets)+1}</a>')
    page='''<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Shoshin — lighter filter recovery</title><style>body{margin:0;font:16px/1.5 system-ui,sans-serif;background:#eeefec;color:#202829}header,main{max-width:1900px;margin:auto;padding:28px}h1{font-size:clamp(28px,4vw,46px)}h2{font-size:18px;overflow-wrap:anywhere}.references{display:grid;grid-template-columns:repeat(4,1fr);gap:14px}.references img{height:200px}.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px}figure{margin:0}figcaption{font-weight:650;margin:8px 0}img{width:100%;height:370px;object-fit:contain;background:#dedfdc;display:block}section{padding:22px 0 38px;border-bottom:1px solid #c0c6c1}a{color:#195467;margin-right:12px}.tools{position:sticky;top:0;background:#eeefecf0;padding:12px 28px;z-index:1}button{font:inherit;padding:9px;cursor:pointer}body.large .grid{grid-template-columns:1fr}body.large img{height:75vh}@media(max-width:800px){.grid{grid-template-columns:1fr}.references{grid-template-columns:repeat(2,1fr)}img{height:350px}}</style><header><h1>Shoshin / lighter filter recovery</h1><p>15 strongly filtered photographs · McLeod as the visual reference · Separate review set</p><p>Per-image neutral references reduce the old cross-colour filters, followed by restrained colour and softer tonal balancing. Real blue mats, clothing and skin differences remain. Sepia treatments are reduced while staying monochrome. Existing clipped detail and old vignettes remain source limitations.</p><div class="references">'''+''.join(refs)+'</div><p>'+''.join(sheets)+'''</p></header><div class="tools"><button onclick="document.body.classList.toggle('large')">Toggle larger comparisons</button></div><main>'''+''.join(cards)+'</main></html>'
    page=page.replace('15 strongly filtered photographs',f'{len(records)} strongly filtered photographs')
    if config.get('approval',{}).get('approved'): page=page.replace('Separate review set','Approved lighter treatment')
    (DEST/'index.html').write_text(page,encoding='utf-8')
    assert all((DEST/unquote(link)).exists() for link in re.findall(r'(?:href|src)="([^"]+)"',page))

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--destination',default='filter-recovery',help='Relative directory inside .local/photo-grade')
    parser.add_argument('--config',default=str(CONFIG),help='Recovery configuration JSON')
    args=parser.parse_args(); DEST=(g.WORK/args.destination).resolve(); CONFIG=Path(args.config).resolve()
    if not DEST.is_relative_to(g.WORK.resolve()): raise ValueError('Recovery destination must stay inside the local review workspace')
    process()
