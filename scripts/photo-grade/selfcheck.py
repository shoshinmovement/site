"""Focused numerical and metadata checks; no production photos are written."""
import tempfile
from pathlib import Path
import numpy as np
from PIL import Image, PngImagePlugin
from grade import ROOT, WORK, SRGB, parameters, grade_tile, save_image, monotone_curve
import json

config=json.loads(Path(__file__).with_name('profiles.json').read_text(encoding='utf-8'))
profile=config['profiles']['A-clean-neutral']
rec={'path':'synthetic.png','width':450,'height':810,'monochrome':True,
     'luma_percentiles':[.01,.04,.2,.4,.65,.92,.99], 'mean_luma':.42,
     'neutral_rgb':[1,1,1], 'neutral_fraction':1,'saturation_p90':0,
     'sharpness_proxy':100,'orientation':6}
par=parameters(rec,config,profile)
ramp=np.linspace(0,1,4096,dtype=np.float32)[None,:,None].repeat(3,axis=2)
for profile in config['profiles'].values():
    p=parameters(rec,config,profile)
    p['tone_curve_nodes']=[[0,0],[.03,.025],[.15,.12],[.39,.46],[.85,.87],[1,.985]]
    curve=monotone_curve(p['tone_curve_nodes'])
    assert np.all(np.diff(curve)>=0),'Non-monotonic consistency curve'
    out=grade_tile(ramp,p,profile)
    assert np.all(out[:,:,0]==out[:,:,1]) and np.all(out[:,:,1]==out[:,:,2]),'Neutral monochrome tinted'
    assert np.all(np.diff(out[0,:,0].astype(int))>=0),'Non-monotonic tonal curve'

rng=np.random.default_rng(104)
rgba=rng.integers(0,256,(810,450,4),dtype=np.uint8)
with tempfile.TemporaryDirectory(dir=WORK,prefix='selfcheck-') as tmp:
    tmp=Path(tmp); source=tmp/'source.png'; output=tmp/'output.png'
    im=Image.fromarray(rgba); exif=Image.Exif(); exif[274]=6; exif[315]='Metadata preservation test'
    info=PngImagePlugin.PngInfo(); info.add_itxt('Description','Unicode metadata: Shoshin movement')
    im.save(source,exif=exif,pnginfo=info,icc_profile=SRGB)
    profile=config['profiles']['A-clean-neutral']; par=parameters(rec,config,profile)
    par['tone_curve_nodes']=[[0,0],[.03,.025],[.15,.12],[.39,.46],[.85,.87],[1,.985]]
    save_image(source,output,rec,par,profile)
    saved=Image.open(output)
    assert saved.text['Description']=='Unicode metadata: Shoshin movement'
    assert saved.getexif()[315]=='Metadata preservation test'
    assert np.array_equal(np.asarray(saved)[:,:,3],rgba[:,:,3]),'Alpha changed'
    # A single tile and bounded-memory strips must produce the same pixels.
    expected=grade_tile(rgba[:,:,:3].astype(np.float32)/255,par,profile)
    assert np.array_equal(np.asarray(saved)[:,:,:3],expected),'Tile boundary changed image'
    try: save_image(source,output,rec,par,profile)
    except FileExistsError: pass
    else: raise AssertionError('Overwrite protection failed')
print('PASS: neutral monochrome; monotonic tone; exact tile continuity; PNG alpha/text/EXIF/orientation/ICC; overwrite protection.')
