"""Export full-frame web sizes from approved images without overwriting any sources.

Run after the main hero and gallery exports, before building the
homepage. The existing public originals and all photographic masters stay intact.
"""
from pathlib import Path
import hashlib
import json
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
IMAGES = ROOT / 'assets/images'
SRGB = (ROOT / 'scripts/photo-grade/sRGB.icc').read_bytes()
records = []


def read_audit(name):
    return json.loads((ROOT / '.local' / name).read_text(encoding='utf-8'))


def export(source, stem, widths, *, expected=None, logo=False):
    digest = hashlib.sha256(source.read_bytes()).hexdigest()
    if expected and digest != expected:
        raise ValueError(f'Changed master, verify matching original export for {source}')
    with Image.open(source) as raw:
        if raw.info.get('icc_profile', SRGB) != SRGB:
            raise ValueError(f'Expected sRGB for {source}')
        image = ImageOps.exif_transpose(raw).convert('RGBA' if logo else 'RGB')
        for width in widths:
            target = stem.with_name(f'{stem.name}-{width}.webp')
            assert width <= image.width and target != source
            height = round(width * image.height / image.width)
            result = image.resize((width, height), Image.Resampling.LANCZOS, reducing_gap=3)
            result.info.clear()
            result.save(target, 'WEBP', quality=88 if width >= 1500 else 86,
                        method=6, lossless=logo, icc_profile=SRGB)
            records.append(dict(source=source.relative_to(ROOT).as_posix(),
                                source_sha256=digest, output=target.relative_to(ROOT).as_posix(),
                                width=width, height=height, bytes=target.stat().st_size))
    assert hashlib.sha256(source.read_bytes()).hexdigest() == digest


for colour in ('black', 'white'):
    stem = IMAGES / f'sm-logo-{colour}'
    source = stem.with_suffix('.png') if colour == 'black' else ROOT / 'content/source-images/sm-logo-white.png'
    export(source, stem, (768,), logo=True)

hero = read_audit('hero-export-audit.json')
export(ROOT / hero['source'], IMAGES / 'coaching/holly-oahs', (768, 1080, 1600),
       expected=hero['source_sha256'])
archive = {entry['id']: entry for entry in read_audit('studio-gallery-export.json')}
gallery = json.loads((ROOT / 'content/gallery.json').read_text(encoding='utf-8'))
large = {photo['id'].removeprefix('smv-') for photo in gallery if photo['width'] > 1280}
for ident in sorted(large):
    item = archive[ident]
    base = ROOT / item['outputs']['']['path']
    widths = (1080,)
    export(ROOT / item['source'], base.with_suffix(''), widths,
           expected=item['source_sha256'])

# The current portrait is supplied separately from the historical collection.
portrait = json.loads((ROOT / 'content/sources.json').read_text(encoding='utf-8'))['currentPortrait']
export(ROOT / portrait['source'], IMAGES / 'coaching/dave', (640, 1086))

library = json.loads((ROOT / 'content/photo-library.json').read_text(encoding='utf-8'))
master = ROOT / library['488']
with Image.open(master) as image:
    width = image.width
export(master, IMAGES / 'coaching/dave-squat', (width,))

venue = json.loads((ROOT / 'content/home-images.json').read_text(encoding='utf-8'))['location']
if venue.get('type') == 'video':
    poster = ROOT / 'content/source-images/awake-preston-video-poster.jpg'
    export(poster, IMAGES / 'location' / poster.stem, (1280,))
(ROOT / '.local/responsive-image-export.json').write_text(
    json.dumps(records, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print(f'Exported {len(records)} responsive WebP sizes. All sources unchanged.')

