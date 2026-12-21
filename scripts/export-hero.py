"""Create responsive hero copies from the approved Holly master; no new grading."""
from pathlib import Path
import hashlib
import json
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
library = json.loads((ROOT / 'content/photo-library.json').read_text(encoding='utf-8'))
hero = json.loads((ROOT / 'content/home-images.json').read_text(encoding='utf-8'))['hero']
master = ROOT / library[hero['galleryId'].removeprefix('smv-')]
source_hash = hashlib.sha256(master.read_bytes()).hexdigest()
outputs = []
with Image.open(master) as im:
    profile = im.info.get('icc_profile')
    assert profile == (ROOT / 'scripts/photo-grade/sRGB.icc').read_bytes()
    original = ImageOps.exif_transpose(im).convert('RGB')
    for width in (2560, 1280):
        image = original.copy()
        image.thumbnail((width, width), Image.Resampling.LANCZOS)
        output = ROOT / f'assets/images/coaching/holly-oahs-{width}.webp'
        output.parent.mkdir(parents=True, exist_ok=True)
        image.info.clear()
        image.save(output, 'WEBP', quality=90, method=6, icc_profile=profile)
        outputs.append({'src': output.relative_to(ROOT).as_posix(),
                        'width': image.width, 'height': image.height,
                        'sha256': hashlib.sha256(output.read_bytes()).hexdigest()})
assert hashlib.sha256(master.read_bytes()).hexdigest() == source_hash
(ROOT / '.local/hero-export-audit.json').write_text(json.dumps({
    'source': master.relative_to(ROOT).as_posix(), 'source_sha256': source_hash,
    'outputs': outputs, 'processing': 'Resize only; approved grading and full frame retained'
}, indent=2), encoding='utf-8')
print('Exported two responsive Holly hero images. Approved master unchanged.')
