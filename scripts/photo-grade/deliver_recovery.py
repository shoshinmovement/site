"""Validate and install an explicitly approved recovery batch, with verified backup."""
import json, os, shutil
from pathlib import Path
import numpy as np
from PIL import Image
import grade as g
import finish

BATCH=g.WORK/'filter-recovery/approved-2026-12-17'
BACKUP=g.WORK/'before-filter-recovery-2026-12-17'
TARGET=g.ROOT/'edited-images'

def main():
    config=json.loads((BATCH/'config.json').read_text(encoding='utf-8'))
    if not config.get('approval',{}).get('approved'): raise ValueError('Explicit approval is required')
    records=g.load_audit(); bypath={r['path']:r for r in records}
    entries=json.loads((BATCH/'report.json').read_text(encoding='utf-8'))
    baseline=json.loads((BACKUP/'edited-hashes.json').read_text(encoding='utf-8'))
    approved={r['id']:r for r in json.loads((g.WORK/'filter-recovery/refined/report.json').read_text(encoding='utf-8'))}
    assert len(entries)==len(config['selection'])==48
    assert {r['id'] for r in entries}==set(config['selection'])
    # Verify complete rollback copies and reject any intervening master edits.
    for rel,digest in baseline.items():
        assert g.sha256(BACKUP/'edited-images'/rel)==digest,rel+' backup mismatch'
        assert g.sha256(TARGET/rel)==digest,rel+' changed since backup'
    audit=[]
    for i,entry in enumerate(entries,1):
        rec=bypath[entry['path']]; path=BATCH/'images'/entry['path']
        assert entry['parameters']['source_sha256']==rec['sha256']
        assert g.sha256(path)==entry['output_sha256']
        if entry['id'] in approved:
            assert entry['output_sha256']==approved[entry['id']]['output_sha256'],'Approved preview changed'
        original,src,_=g.load_rgb(g.SOURCE/rec['path']); out,rgb,_=g.load_rgb(path)
        assert original.size==out.size==(rec['width'],rec['height'])
        assert original.getexif().get(274,1)==out.getexif().get(274,1)
        assert out.info.get('icc_profile')==g.SRGB
        for key in ['exif','xmp']:
            if original.info.get(key): assert out.info.get(key)==original.info[key],rec['path']+' '+key
        assert finish.jpeg_editorial_metadata(g.SOURCE/rec['path'])==finish.jpeg_editorial_metadata(path)
        for nodes in entry['parameters'].get('channel_curves',[]): assert np.min(np.diff(g.monotone_curve(nodes)))>=-1e-7
        assert np.min(np.diff(g.monotone_curve(entry['parameters']['tone_nodes'])))>=-1e-7
        src.thumbnail((900,900)); rgb.thumbnail((900,900))
        sy=(np.asarray(src,np.float32)/255)@g.LUMA; oy=(np.asarray(rgb,np.float32)/255)@g.LUMA
        black_delta=float(np.mean(oy<=.001))-float(np.mean(sy<=.001))
        white_delta=float(np.mean(oy>=.999))-float(np.mean(sy>=.999))
        audit.append({'id':rec['id'],'path':rec['path'],'output_sha256':entry['output_sha256'],
                      'new_full_black_fraction':black_delta,'new_full_white_fraction':white_delta,
                      'dimensions_and_metadata_verified':True})
        if i%10==0: print(f'Validated recovery {i}/48',flush=True)
    g.write_json(BATCH/'pre-install-validation.json',audit)
    new_clipping=[r for r in audit if r['new_full_black_fraction']>.003 or r['new_full_white_fraction']>.003]
    if new_clipping: raise ValueError('Review new clipping before install: '+str([r['id'] for r in new_clipping]))
    report=json.loads((BACKUP/'final-report.json').read_text(encoding='utf-8'))
    reports={r['source']:r for r in report}
    for entry in entries:
        output=TARGET/entry['path']; temp=output.with_name('.'+output.name+'.recovery-tmp')
        assert output.resolve().is_relative_to(TARGET.resolve()) and temp.resolve().is_relative_to(TARGET.resolve())
        if temp.exists(): raise FileExistsError(temp)
        shutil.copy2(BATCH/'images'/entry['path'],temp)
        assert g.sha256(temp)==entry['output_sha256']
        os.replace(temp,output)
        reports[entry['path']]={'id':entry['id'],'source':entry['path'],'flags':bypath[entry['path']]['flags'],
                                'parameters':entry['parameters'],'output_sha256':entry['output_sha256'],
                                'width':entry['width'],'height':entry['height'],'bytes':entry['bytes'],
                                'pipeline':'lighter-filter-recovery','approved_preview_reused':entry['id'] in approved}
    combined=[reports[r['path']] for r in records]
    final_config=json.loads((BACKUP/'final-config.json').read_text(encoding='utf-8'))
    final_config['version']=3
    final_config['delivery']={'label':'McLeod reference / lighter filter recovery','date_local':'2026-12-17',
                             'recovered_paths':[r['path'] for r in entries],
                             'recovery_config':config,'recovery_report':'filter-recovery/approved-2026-12-17/report.json',
                             'backup':'before-filter-recovery-2026-12-17/edited-images',
                             'verification_cache':'before-filter-recovery-2026-12-17/final-validation.json',
                             'website_baseline':'before-filter-recovery-2026-12-17/website-hashes.json'}
    g.write_json(g.WORK/'final-report.json',combined); g.write_json(g.WORK/'final-progress.json',combined)
    g.write_json(g.WORK/'final-config.json',final_config)
    paths={r['path'] for r in entries}
    for rel,digest in baseline.items():
        if rel not in paths: assert g.sha256(TARGET/rel)==digest,rel+' unexpectedly changed'
    assert {p.relative_to(TARGET).as_posix() for p in g.original_batch_files(TARGET)}==set(bypath)
    g.contact_sheets_final(records,{'label':'McLeod reference / lighter filters'},TARGET,g.WORK/'final-contact-sheets',only_ids={r['id'] for r in entries})
    g.load_audit()
    finish.verify()
    g.write_json(g.WORK/'final-processing-manifest.json',{
        'photographs':len(records),'recovered_photographs':len(entries),'approved_previews_reused':len(approved),
        'other_edits_unchanged':len(records)-len(entries),'all_originals_verified_unchanged':True,
        'backup':str(BACKUP/'edited-images'),'config_sha256':g.sha256(g.WORK/'final-config.json'),
        'working_icc_sha256':g.sha256(g.SRGB_PATH),
        'scripts':{name:g.sha256(Path(__file__).with_name(name)) for name in ['grade.py','recover.py','finish.py','deliver_recovery.py']}})
    print('Installed 48 lighter recoveries. Retained 195 edits unchanged, including all McLeod photographs.',flush=True)

if __name__=='__main__': main()
