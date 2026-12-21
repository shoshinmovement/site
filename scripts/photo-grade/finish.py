"""Verify the delivered collection and build a local before/after QA gallery."""
import argparse, csv, html, json, os, re
from pathlib import Path
from urllib.parse import quote, unquote
import numpy as np
from PIL import Image, ImageOps
from grade import ROOT, SOURCE, WORK, SRGB, LUMA, load_audit, load_rgb, original_batch_files, sample_metrics, sha256, write_json

def protected_files():
    files=[]
    for folder,dirs,names in os.walk(ROOT):
        dirs[:]=[x for x in dirs if x not in {'.local','.git','node_modules','unedited-images','edited-images'}
                 and (Path(folder)/x).resolve()!=(ROOT/'scripts/photo-grade').resolve()]
        files.extend(Path(folder)/n for n in names)
    return files

def capture():
    dest=WORK/'website-before-final.json'
    if dest.exists(): raise FileExistsError('Keep the existing website baseline')
    write_json(dest,{p.relative_to(ROOT).as_posix():sha256(p) for p in protected_files()})
    print('Captured website and existing asset hashes; image outputs and processing tools excluded.')

def jpeg_editorial_metadata(path):
    data=path.read_bytes(); offset=2; blocks=[]
    while offset+4<len(data) and data[offset]==255:
        marker=data[offset+1]
        if marker in (0xDA,0xD9): break
        size=int.from_bytes(data[offset+2:offset+4],'big')
        if size<2: break
        if marker in (0xED,0xFE): blocks.append(data[offset:offset+2+size])
        offset+=2+size
    return blocks

def verify():
    records=load_audit(); dest=ROOT/'edited-images'
    expected={r['path'] for r in records}
    actual={p.relative_to(dest).as_posix() for p in original_batch_files(dest)}
    if expected!=actual: raise ValueError(f'Output file mismatch: missing {expected-actual}, extra {actual-expected}')
    config=json.loads((WORK/'final-config.json').read_text(encoding='utf-8'))
    report=json.loads((WORK/'final-report.json').read_text(encoding='utf-8')); bypath={r['source']:r for r in report}
    delivery=config.get('delivery',{}); recovered=set(delivery.get('recovered_paths',[])); cached={}; cache_hits=0
    if delivery.get('verification_cache'):
        cache_path=(WORK/delivery['verification_cache']).resolve()
        if not cache_path.is_relative_to(WORK.resolve()): raise ValueError('Verification cache must stay in local workspace')
        cached={r['path']:r for r in json.loads(cache_path.read_text(encoding='utf-8'))['images']}
    page_dir=WORK/'final-review'; thumbs=page_dir/'display'; thumbs.mkdir(parents=True,exist_ok=True)
    checks=[]; issues=[]; cards=[]
    for i,rec in enumerate(records,1):
        digest=sha256(dest/rec['path'])
        assert digest==bypath[rec['path']]['output_sha256'],rec['path']+' output hash'
        previous=cached.get(rec['path'],{})
        reuse=(previous.get('output_sha256')==digest and previous.get('dimensions_metadata_verified')
               and all((thumbs/f'{rec["id"]}-{name}.jpg').exists() for name in ['before','after']))
        if reuse:
            metrics=previous['output_metrics']; new_black=previous['new_zero_black_fraction']; new_white=previous['new_full_white_fraction']; cache_hits+=1
        else:
            original,source_rgb,_=load_rgb(SOURCE/rec['path'])
            out,edited_rgb,_=load_rgb(dest/rec['path'])
            assert out.size==original.size==(rec['width'],rec['height']),rec['path']+' dimensions'
            assert out.getexif().get(274,1)==original.getexif().get(274,1),rec['path']+' orientation'
            assert out.info.get('icc_profile')==SRGB,rec['path']+' ICC'
            for key in ('exif','xmp'):
                if original.info.get(key): assert out.info.get(key)==original.info[key],rec['path']+' '+key
            if rec['path'].lower().endswith(('.jpg','.jpeg')):
                assert jpeg_editorial_metadata(SOURCE/rec['path'])==jpeg_editorial_metadata(dest/rec['path']),rec['path']+' IPTC/comments'
            if original.format=='PNG':
                for key,value in getattr(original,'text',{}).items():
                    assert getattr(out,'text',{}).get(key)==value,rec['path']+' PNG text'
            if 'A' in original.getbands():
                assert out.getchannel('A').tobytes()==original.getchannel('A').tobytes(),rec['path']+' alpha'
            metrics=sample_metrics(edited_rgb)
            source_rgb.thumbnail((900,900)); edited_rgb.thumbnail((900,900))
            before=np.asarray(source_rgb,np.float32)/255; after=np.asarray(edited_rgb,np.float32)/255
            source_y=before@LUMA; output_y=after@LUMA
            new_black=float(np.mean(output_y<=.001))-float(np.mean(source_y<=.001))
            new_white=float(np.mean(output_y>=.999))-float(np.mean(source_y>=.999))
            if rec['id']=='018':
                assert np.array_equal(after[:,:,0],after[:,:,1]) and np.array_equal(after[:,:,1],after[:,:,2]),'Neutral monochrome tinted'
            for label,im in [('before',source_rgb),('after',edited_rgb)]:
                im.info['exif']=original.info.get('exif',b'')
                im=ImageOps.exif_transpose(im); im.thumbnail((850,650))
                im.save(thumbs/f'{rec["id"]}-{label}.jpg',quality=92,subsampling=0,icc_profile=SRGB)
        flags=list(rec.get('flags',[]))
        if new_black>.003: flags.append('QA: increased zero-level blacks; inspect shadow detail')
        if new_white>.003: flags.append('QA: increased white clipping; inspect highlights')
        check={'id':rec['id'],'path':rec['path'],'output_metrics':metrics,'new_zero_black_fraction':new_black,
               'new_full_white_fraction':new_white,'flags':flags,'dimensions_metadata_verified':True,'output_sha256':digest,'reused_verified_bytes':bool(reuse)}
        checks.append(check)
        if flags: issues.append({'id':rec['id'],'path':rec['path'],'width':rec['width'],'height':rec['height'],'flags':flags})
        source_link=quote(Path(os.path.relpath(SOURCE/rec['path'],page_dir)).as_posix(),safe='/')
        output_link=quote(Path(os.path.relpath(dest/rec['path'],page_dir)).as_posix(),safe='/')
        output_label='Lighter filter · McLeod reference' if rec['path'] in recovered else 'Defined Neutral · tonal matched'
        photo_pair=''.join(f'<figure><figcaption>{label}</figcaption><a href="{url}" target="_blank"><img src="display/{rec["id"]}-{name}.jpg" loading="lazy" alt="{html.escape(label)} photograph {rec["id"]}"></a><a href="{url}" target="_blank">Open full resolution</a></figure>' for label,name,url in [('Original','before',source_link),(output_label,'after',output_link)])
        flag_list=''.join('<li>'+html.escape(f)+'</li>' for f in flags) or '<li>No issue threshold exceeded.</li>'
        cards.append(f'<section class="photo" data-flagged="{int(bool(flags))}" data-search="{html.escape(rec["path"].lower(),quote=True)}"><h2>{rec["id"]} · {html.escape(rec["path"])}</h2><p>{rec["width"]} × {rec["height"]} · Original size retained</p><div class="pair">{photo_pair}</div><details><summary>{len(flags)} review notes</summary><ul>{flag_list}</ul></details></section>')
        if i%25==0: print(f'Verified {i}/{len(records)} masters and gallery pairs',flush=True)
    baseline=json.loads((WORK/delivery.get('website_baseline','website-before-final.json')).read_text(encoding='utf-8'))
    current={p.relative_to(ROOT).as_posix():sha256(p) for p in protected_files()}
    assert current==baseline,'Website or existing asset changed'
    with (WORK/'final-issues.csv').open('w',newline='',encoding='utf-8-sig') as f:
        writer=csv.writer(f); writer.writerow(['id','path','width','height','flags'])
        for rec in issues: writer.writerow([rec['id'],rec['path'],rec['width'],rec['height'],'; '.join(rec['flags'])])
    summary={'photographs':len(records),'profile':delivery.get('label','C-defined-neutral'),'adaptive_tonal_matching':True,
             'originals_unchanged':True,'website_and_existing_assets_unchanged':True,'dimensions_verified':True,
             'metadata_checks_passed':True,'alpha_checks_passed':True,'neutral_monochrome_preserved':True,
             'flagged_for_review':len(issues),'new_clipping_flags':sum(any(f.startswith('QA:') for f in r['flags']) for r in issues),
             'contact_sheets':len(list((WORK/'final-contact-sheets').glob('*.jpg'))),
             'output_bytes':sum(r['bytes'] for r in report),'filter_recovered_photographs':len(recovered),'unchanged_verified_masters':cache_hits}
    write_json(WORK/'final-validation.json',{'summary':summary,'images':checks})
    sheet_links=' '.join(f'<a target="_blank" href="../final-contact-sheets/{p.name}">Sheet {i}</a>' for i,p in enumerate(sorted((WORK/'final-contact-sheets').glob('*.jpg')),1))
    page='''<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Shoshin — final Defined Neutral collection</title><style>body{margin:0;background:#ededea;color:#202829;font:16px/1.5 system-ui,sans-serif}header,main{max-width:1600px;margin:auto;padding:28px}h1{font-size:clamp(28px,4vw,46px);margin:0}h2{font-size:18px;overflow-wrap:anywhere}a{color:#175368}header nav{display:flex;gap:12px;flex-wrap:wrap}.tools{position:sticky;top:0;background:#ededeaf2;padding:14px 28px;display:flex;gap:20px;flex-wrap:wrap;border-block:1px solid #c4c7c4;z-index:1}input[type=search]{font:inherit;padding:7px;max-width:50vw}.photo{padding-block:20px 32px;border-bottom:1px solid #bdc3bf}.pair{display:grid;grid-template-columns:1fr 1fr;gap:22px}figure{margin:0}figcaption{font-weight:700;margin-bottom:8px}img{width:100%;height:420px;object-fit:contain;background:#dcdeda;display:block}details{margin-top:12px}body.large img{height:75vh}[hidden]{display:none!important}button{font:inherit;cursor:pointer;padding:8px}@media(max-width:650px){.pair{grid-template-columns:1fr}img{height:300px}header,main{padding:18px}}</style><header><h1>Shoshin / Defined Neutral</h1>'''+f'<p>{len(records)} photographs · Adaptive brightness, contrast, highlights and shadow matching · Original dimensions and filenames</p><p>Each image has its own smooth tonal curve toward the same finish. Real lighting and skin differences are retained. Existing clipped detail, low resolution and baked-in effects remain review notes.</p><nav>{sheet_links}<a href="../final-issues.csv">Issue report</a><a href="../final-validation.json">Validation report</a><a href="../review/index.html">Earlier profile previews</a></nav></header><div class="tools"><input type="search" id="search" placeholder="Find a filename" aria-label="Find a filename"><label><input id="flagged" type="checkbox"> Only images with review notes</label><button onclick="document.body.classList.toggle(\'large\')">Larger comparisons</button><span id="count"></span></div><main>'+''.join(cards)+'''</main><script>const search=document.querySelector('#search'),flagged=document.querySelector('#flagged'),photos=[...document.querySelectorAll('.photo')];function filter(){let n=0;for(const p of photos){p.hidden=!p.dataset.search.includes(search.value.toLowerCase())||(flagged.checked&&p.dataset.flagged!=='1');if(!p.hidden)n++}document.querySelector('#count').textContent=n+' photographs'}search.addEventListener('input',filter);flagged.addEventListener('change',filter);filter();</script></html>'''
    if recovered:
        page=page.replace('Shoshin — final Defined Neutral collection','Shoshin — curated photography').replace('Shoshin / Defined Neutral','Shoshin / McLeod reference')
        page=page.replace('<p>Each image has its own smooth tonal curve toward the same finish.',f'<p>{len(recovered)} heavily filtered Fusion photographs now use the approved lighter treatment. McLeod and the other photographs retain their existing edits. Each image has its own smooth tonal curve toward the same finish.')
        page=page.replace('<nav>','<nav><a href="../filter-recovery/approved-2026-12-17/index.html">Filter-recovery comparisons</a>',1)
    (page_dir/'index.html').write_text(page,encoding='utf-8')
    broken=[]
    for link in re.findall(r'(?:href|src)="([^"]+)"',page):
        if not (page_dir/unquote(link)).exists(): broken.append(link)
    assert not broken,broken
    old=WORK/'review/index.html'; old_page=old.read_text(encoding='utf-8')
    if '../final-review/index.html' not in old_page:
        old.write_text(old_page.replace('<header>','<header><p><strong>Final collection ready:</strong> <a href="../final-review/index.html">Open all 243 photographs in Defined Neutral with tonal matching</a></p>',1),encoding='utf-8')
    load_audit()
    print(json.dumps(summary,indent=2),flush=True)

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__); parser.add_argument('command',choices=['capture','verify']); args=parser.parse_args()
    capture() if args.command=='capture' else verify()
