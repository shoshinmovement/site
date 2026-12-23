"""Export approved edited masters for the website; no additional colour grading.

Run with .local/photo-grade/venv/Scripts/python.exe scripts/build-studio-gallery.py.
Follow with scripts/export-responsive.py to create the lightbox's 1080w sources.
Use --reuse for copy, ordering and caption changes to existing photographs.
The source inventory supplies stable IDs. Public selection and alt text live in
content/studio-selection.json. Only assets/images/archive, gallery.json and the
marked gallery blocks in about/index.html are generated. Masters are read-only.
"""
from pathlib import Path
import argparse
import hashlib
import html
import io
import json
from PIL import Image, ImageCms, ImageOps

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--reuse', action='store_true', help='Build from existing web images without exporting masters')
reuse = parser.parse_args().reuse
ROOT = Path(__file__).resolve().parents[1]
SRGB = (ROOT / 'scripts/photo-grade/sRGB.icc').read_bytes()
selection = json.loads((ROOT / 'content/studio-selection.json').read_text(encoding='utf-8'))
library = json.loads((ROOT / 'content/photo-library.json').read_text(encoding='utf-8'))
# New gallery-only originals are separate from the graded archive used for the mosaic.
for ident, original in selection['galleryOriginals'].items():
    assert ident not in library
    library[ident] = original['source']
manifest, provenance = [], []
# Keep dense grids light on small displays. The lightbox still uses the larger sources.
large_albums = {album['key'] for album in selection['albums'] if len(album['photos']) >= 40}
grid_previews = {}


def export(key, ident, output):
    source = ROOT / library[ident]
    before = hashlib.sha256(source.read_bytes()).hexdigest()
    with Image.open(source) as master:
        im = ImageOps.exif_transpose(master)
        profile = master.info.get('icc_profile')
        if profile and profile != SRGB:
            im = ImageCms.profileToProfile(im, ImageCms.ImageCmsProfile(io.BytesIO(profile)),
                                          ImageCms.ImageCmsProfile(io.BytesIO(SRGB)), outputMode='RGB')
        else:
            im = im.convert('RGB')
        output.mkdir(parents=True, exist_ok=True)
        sizes = {}
        variants = [('', 1920, 90), ('-thumb', 640, 85)]
        if key in large_albums and max(im.size) > 320:
            variants.append(('-grid', 320, 82))
        for suffix, limit, quality in variants:
            copy = im.copy()
            copy.thumbnail((limit, limit), Image.Resampling.LANCZOS)
            # Website derivatives omit location/camera metadata; masters retain it.
            copy.info.clear()
            dest = output / f'smv-{ident}{suffix}.webp'
            copy.save(dest, 'WEBP', quality=quality, method=6, icc_profile=SRGB)
            sizes[suffix] = {'path': dest.relative_to(ROOT).as_posix(), 'width': copy.width, 'height': copy.height}
    assert hashlib.sha256(source.read_bytes()).hexdigest() == before
    provenance.append({'id': ident, 'source': source.relative_to(ROOT).as_posix(), 'source_sha256': before,
                       'outputs': sizes})
    return sizes


def photo_entry(key, ident, alt):
    folder = {'mcleod': 'mcleod-st', 'grafton': 'grafton-st'}.get(key, key)
    output = ROOT / 'assets/images/archive' / folder
    if reuse:
        sizes = {}
        for suffix in ('', '-thumb', '-grid'):
            dest = output / f'smv-{ident}{suffix}.webp'
            if suffix == '-grid' and not dest.is_file():
                continue
            with Image.open(dest) as image:
                sizes[suffix] = {'path': dest.relative_to(ROOT).as_posix(), 'width': image.width, 'height': image.height}
    else:
        sizes = export(key, ident, output)
    if '-grid' in sizes:
        grid_previews[f'smv-{ident}'] = sizes['-grid']
    return {'id': f'smv-{ident}', 'src': sizes['']['path'], 'thumbnail': sizes['-thumb']['path'],
            'width': sizes['']['width'], 'height': sizes['']['height'],
            'thumbnailWidth': sizes['-thumb']['width'], 'thumbnailHeight': sizes['-thumb']['height'],
            'alt': alt, 'album': key}


for album in selection['albums']:
    for ident, alt in album['photos']:
        photo = photo_entry(album['key'], ident, alt)
        photo['albumTitle'] = album['title']
        manifest.append(photo)

(ROOT / 'content/gallery.json').write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
page = (ROOT / 'about/index.html').read_bytes().decode('utf-8')
for album in selection['albums']:
    key = album['key']
    highlights = album['highlights']
    featured_ids = [ident for highlight in highlights for ident in highlight['ids']]
    assert len(set(featured_ids)) == len(featured_ids), 'Duplicate spotlight image'
    assert [entry[0] for entry in album['photos'][:len(featured_ids)]] == featured_ids
    featured_links = {}
    figures = []
    for photo in [p for p in manifest if p['album'] == key]:
        esc = html.escape
        # Reuse the native link and thumbnail as viewer candidates.
        medium = ''
        if photo['width'] > 1280:
            medium = ' data-medium="../' + photo['src'].removesuffix('.webp') + '-1080.webp"'
        preview = grid_previews.get(photo['id'])
        ident = photo['id'].removeprefix('smv-')
        featured = ident in featured_ids
        candidates = []
        if preview:
            candidates.append(f'../{preview["path"]} {preview["width"]}w')
        candidates.append(f'../{photo["thumbnail"]} {photo["thumbnailWidth"]}w')
        sizes = 'auto, (max-width: 600px) 25vw, 145px'
        if featured:
            sizes = 'auto, (max-width: 850px) 46vw, min(23vw, 345px)'
            if medium:
                candidates.append('../' + photo['src'].removesuffix('.webp') + '-1080.webp 1080w')
            candidates.append(f'../{photo["src"]} {photo["width"]}w')
        link = (f'<a href="../{photo["src"]}" data-photo="{photo["id"]}" '
                f'data-full-width="{photo["width"]}"{medium}>'
                f'<img src="../{photo["thumbnail"]}" width="{photo["thumbnailWidth"]}" '
                f'height="{photo["thumbnailHeight"]}" alt="{esc(photo["alt"], quote=True)}" '
                f'srcset="{", ".join(candidates)}" sizes="{sizes}" loading="lazy" decoding="async"></a>')
        if featured:
            featured_links[ident] = link
        else:
            figures.append(f'<figure>{link}</figure>')
    spotlights = []
    for highlight in highlights:
        links = ''.join(featured_links[ident] for ident in highlight['ids'])
        spotlights.append(f'<figure class="studio-highlight">{links}'
                          f'<figcaption><strong>{esc(highlight["name"])}</strong> '
                          f'{esc(highlight["achievement"])}</figcaption></figure>')
    start, end = f'<!-- gallery:{key} -->', f'<!-- /gallery:{key} -->'
    assert page.count(start) == page.count(end) == 1, f'Missing unique gallery markers for {key}'
    a, b = page.index(start) + len(start), page.index(end)
    newline = '\r\n' if page.startswith('\r\n', a) else '\n'
    count_start = page.index('<span class="collection-count">', b) + len('<span class="collection-count">')
    count_end = page.index('</span>', count_start)
    page = page[:count_start] + f'{len(featured_links) + len(figures)} photos' + page[count_end:]
    block = ['            <div class="studio-highlights">', *spotlights, '            </div>',
             '            <div class="studio-gallery">', *figures, '            </div>']
    page = page[:a] + newline + newline.join(block) + newline + page[b:]

(ROOT / 'about/index.html').write_bytes(page.encode('utf-8'))
if not reuse:
    report = ROOT / '.local/studio-gallery-export.json'
    report.parent.mkdir(exist_ok=True)
    report.write_text(json.dumps(provenance, indent=2), encoding='utf-8')
print(f'Built galleries for {len(manifest)} photographs. Masters unchanged.')
