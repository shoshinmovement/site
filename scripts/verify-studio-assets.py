"""Verify web derivatives, HTML dimensions and immutable photographic masters."""
from pathlib import Path
from html.parser import HTMLParser
import xml.etree.ElementTree as ET
import hashlib
import json
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
read_json = lambda name: json.loads((ROOT / name).read_text(encoding='utf-8'))
digest = lambda path: hashlib.sha256(path.read_bytes()).hexdigest()
inventory = read_json('.local/photo-grade/inventory.json')
final = read_json('.local/photo-grade/final-report.json')
# Keep the input inventory as the stable ID map. A missing input is only
# accepted with its exact recorded source hash and verified replacement.
receipt = ROOT / '.local/site-cleanup/originals.json'
retired = {r['file']: r for r in read_json(receipt)} if receipt.exists() else {}
verified_inputs = 0
master_hashes = {}


def verify_input(path, sha, master, expected):
    global verified_inputs
    if master not in master_hashes:
        master_hashes[master] = digest(ROOT / master)
    assert master_hashes[master] == expected, master
    if (ROOT / path).exists():
        assert digest(ROOT / path) == sha, path
        verified_inputs += 1
    else:
        saved = retired[path]
        assert (sha, master, expected) == (saved['sha256'], saved['master'], saved['output_sha256']), path


additions = read_json('scripts/photo-grade/studio-additions.json')
records = {r['id']: r for r in final + read_json('.local/photo-grade/studio-additions/report.json')}
entries = {r['id']: r for r in inventory + additions}
library = read_json('content/photo-library.json')
assert set(library) == set(entries) | {'489', '490'}
assert set(entries) == set(records)
for key, entry in entries.items():
    record = records[key]
    master = library[key]
    verify_input('unedited-images/' + entry['path'], entry['sha256'], master, record['output_sha256'])
    if 'config' in record:
        assert record['config'] == entry
        if record['before']['monochrome']:
            assert record['after']['monochrome'], master
    else:
        assert record['source'] == entry['path']
    with Image.open(ROOT / master) as result:
        assert result.size == (record['width'], record['height']), master
for alternate in read_json('scripts/photo-grade/alternate-exports.json'):
    key = alternate['id']
    verify_input('unedited-images/' + alternate['path'], alternate['sha256'],
                 library[key], records[key]['output_sha256'])
portrait = read_json('.local/portrait-grade/report.json')
verify_input(portrait['source'], portrait['source_sha256'], portrait['master'], portrait['master_sha256'])
for row in retired.values():
    if row['kind'] in {'square portrait', 'legacy source'}:
        verify_input(row['file'], row['sha256'], row['master'], row['output_sha256'])

audit = read_json('.local/studio-gallery-export.json')
# A tile in the hero mosaic alone does not make a photo individually browsable.
studio_ids = {key for key, entry in entries.items() if not entry['path'].startswith('portraits/')}
assert set(read_json('.local/shoshin-mosaic/about-layout.json')) == set(library), 'Rebuild the About mosaic'
for key, original in read_json('content/studio-selection.json')['galleryOriginals'].items():
    assert key not in library
    source = original['source']
    master_hashes[source] = digest(ROOT / source)
    assert master_hashes[source] == original['sha256'], source
    library[key] = source
    studio_ids.add(key)
exported_ids = {p['id'] for p in audit}
# Some historical IDs refer to the same master. Publish each photograph once.
studio_sources = {library[key] for key in studio_ids}
assert exported_ids <= studio_ids
assert {item['source'] for item in audit} == studio_sources, 'Missing studio photograph'
assert len(audit) == len(studio_sources), 'Duplicate gallery photograph'
assert exported_ids == {photo['id'].removeprefix('smv-') for photo in read_json('content/gallery.json')}
assert all(item['source'] == library[item['id']] for item in audit)
masters = {p.relative_to(ROOT).as_posix() for p in (ROOT / 'photos').rglob('*') if p.is_file()
           and p.suffix.lower() in {'.jpg', '.jpeg', '.png', '.webp', '.tif', '.tiff'}}
sources = read_json('content/sources.json')
current, programs = sources['currentPortrait'], sources['programsPortrait']
assert masters == set(library.values()) | {current['source'], programs['source']}, 'Unregistered or missing masters'
assert set(library.values()) == set(master_hashes), 'Unverified archive master'
profile = 'assets/' + current['web']
programs_profile = 'assets/' + programs['web']
assert portrait['master'] == library['489']
for output in portrait['outputs']:
    assert digest(ROOT / output['src']) == output['sha256'], output['src']
hero = read_json('.local/hero-export-audit.json')
hero_slot = read_json('content/home-images.json')['hero']
assert any(item['src'] == hero_slot['src'] for item in hero['outputs'])
assert any('smv-' + item['id'] == hero_slot['galleryId'] and item['source_sha256'] == hero['source_sha256']
           for item in audit), 'Homepage hero and gallery photo must use the same master'
icc = (ROOT / 'scripts/photo-grade/sRGB.icc').read_bytes()
total_bytes = 0
for record in audit:
    source = ROOT / record['source']
    assert digest(source) == record['source_sha256']
    with Image.open(source) as master:
        original = ImageOps.exif_transpose(master)
        for suffix, item in record['outputs'].items():
            dest = ROOT / item['path']
            with Image.open(dest) as im:
                assert im.size == (item['width'], item['height']), dest
                assert im.width <= original.width and im.height <= original.height, 'Upscaling'
                assert abs(im.width - original.width * im.height / original.height) <= 1.5, 'Cropped frame'
                assert max(im.size) <= {'-grid': 320, '-thumb': 640, '': 1920}[suffix]
                assert im.info.get('icc_profile') == icc, 'Missing sRGB profile'
                assert not im.getexif(), 'Unexpected EXIF in public derivative'
            total_bytes += dest.stat().st_size

for item in hero['outputs']:
    assert digest(ROOT / item['src']) == item['sha256'], item['src']

responsive = read_json('.local/responsive-image-export.json')
for photo in (current, programs):
    assert {r['output'] for r in responsive if r['source'] == photo['source']} == {
        'assets/' + photo['web'], 'assets/' + photo['thumbnail']}
for record in responsive:
    source = ROOT / record['source']
    dest = ROOT / record['output']
    assert digest(source) == record['source_sha256'], source
    assert dest.stat().st_size == record['bytes'], dest
    with Image.open(source) as master, Image.open(dest) as im:
        original = ImageOps.exif_transpose(master)
        assert im.size == (record['width'], record['height']), dest
        assert im.width <= original.width and im.height <= original.height, dest
        assert im.height == round(im.width * original.height / original.width), dest
        assert im.info.get('icc_profile') == icc and not im.getexif(), dest
    total_bytes += dest.stat().st_size


squat = 'assets/images/coaching/dave-squat-500.webp'
assert any(r['source'] == library['488'] and r['output'] == squat for r in responsive)
profile_images = []


class Images(HTMLParser):
    def __init__(self, page):
        super().__init__()
        self.base = (ROOT / page).parent

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'img' and attrs.get('src'):
            src = (self.base / attrs['src']).resolve().relative_to(ROOT).as_posix()
            if src in (profile, programs_profile, squat):
                profile_images.append(src)
        if attrs.get('data-full-width'):
            with Image.open(self.base / attrs['href']) as full:
                assert full.width == int(attrs['data-full-width']), attrs['href']
            if 'data-medium' in attrs:
                with Image.open(self.base / attrs['data-medium']) as medium:
                    assert medium.width == 1080, attrs['data-medium']
        for source in (attrs.get('srcset'), attrs.get('data-srcset')):
            if not source:
                continue
            seen = set()
            for candidate in source.split(','):
                src, descriptor = candidate.split()
                with Image.open(self.base / src) as im:
                    assert descriptor == f'{im.width}w' and im.width not in seen, candidate
                    seen.add(im.width)
        if tag != 'img' or not attrs.get('src'):
            return
        path = self.base / attrs['src']
        expected = int(attrs['width']), int(attrs['height'])
        if path.suffix.lower() == '.svg':
            svg = ET.parse(path).getroot()
            if 'width' in svg.attrib and 'height' in svg.attrib:
                assert (int(svg.attrib['width']), int(svg.attrib['height'])) == expected, attrs['src']
            else:
                _, _, width, height = map(float, svg.attrib['viewBox'].split())
                assert width > 0 and height > 0 and width * expected[1] == height * expected[0], attrs['src']
        else:
            with Image.open(path) as im:
                assert im.size == expected, attrs['src']


for page, expected_profile in {
    'index.html': [profile],
    'about/index.html': [profile, squat],
    'programs/index.html': [programs_profile],
}.items():
    Images(page).feed((ROOT / page).read_text(encoding='utf-8'))
    assert profile_images == expected_profile, (page, profile_images)
    profile_images.clear()
report = {'originals_verified': verified_inputs,
          'profile_photographs': 3,
          'browsable_photographs': len(studio_sources),
          'retired_originals': sum(not (ROOT / p).exists() for p in retired),
          'edited_masters_verified': len(master_hashes),
          'gallery_photographs': len(audit), 'hero_exports_verified': len(hero['outputs']),
          'derivatives_verified': sum(len(item['outputs']) for item in audit) + len(responsive),
          'responsive_derivatives_verified': len(responsive),
          'gallery_and_responsive_bytes': total_bytes, 'html_image_dimensions': 'passed',
          'master_hashes': 'unchanged', 'profiles': 'sRGB', 'frame_integrity': 'passed'}
(ROOT / '.local/studio-gallery-validation.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
print(json.dumps(report, indent=2))
