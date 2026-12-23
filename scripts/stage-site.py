"""Validate page dependencies and copy the public site into a new dist/."""
import argparse
import re
from hashlib import sha256
from html.parser import HTMLParser
from pathlib import Path
from shutil import copyfile
from urllib.parse import unquote, urljoin, urlsplit

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'dist'
ORIGIN = 'https://www.shmv.com.au/'
PAGES = {'index.html', 'about/index.html', 'programs/index.html', 'privacy/index.html', '404.html',
         'about.html', 'programs.html'}
RUNTIME = {'app.js', 'experience.js', 'styles.css', 'home.css'}
TYPES = {'.css', '.js', '.svg', '.png', '.webp', '.jpg', '.otf', '.woff2'}
NOTICES = {'assets/licenses/tabler-icons.txt', 'assets/fonts/DM-Sans-OFL.txt'}


class PageLinks(HTMLParser):
    def __init__(self):
        super().__init__()
        self.urls = set()

    def handle_starttag(self, tag, attrs):
        for key, value in attrs:
            if not value:
                continue
            if key in ('src', 'href', 'data-medium') or (key == 'content' and '/assets/' in value):
                self.urls.add(value)
            elif key in ('srcset', 'imagesrcset', 'data-srcset'):
                for item in value.split(','):
                    if item.strip():
                        self.urls.add(item.split()[0])

    def handle_data(self, data):
        # The organisation logo also appears in the JSON-LD metadata.
        if self.lasttag == 'script':
            self.urls.update(re.findall(re.escape(ORIGIN) + r'assets/[^"\s]+', data))


def references(path):
    if path.suffix not in {'.html', '.css'}:
        return
    text = path.read_text(encoding='utf-8')
    if path.suffix == '.html':
        parser = PageLinks()
        parser.feed(text)
        urls = parser.urls
    else:
        css = re.sub(r'/\*.*?\*/', '', text, flags=re.S)
        urls = re.findall(r'''url\(\s*['"]?([^'")\s]+)''', css)
    base = ORIGIN + path.relative_to(ROOT).as_posix()
    for url in urls:
        link = urlsplit(urljoin(base, url))
        if link.netloc != urlsplit(ORIGIN).netloc:
            continue
        name = unquote(link.path).lstrip('/')
        if name in RUNTIME or name.startswith('assets/'):
            if (Path(name).suffix not in TYPES or '\\' in name or ':' in name
                    or any(part.startswith('.') for part in name.split('/'))):
                raise SystemExit(f'Unexpected public asset in {path.name}: {name}')
            yield name


def public_files():
    files = set()
    pending = PAGES | NOTICES | {'robots.txt', 'sitemap.xml'}
    images = {}
    while pending:
        name = pending.pop()
        path = ROOT / name
        if not path.is_file() or path.resolve() != path:
            raise SystemExit(f'Missing or linked site file: {name}')
        if path.suffix in {'.webp', '.png', '.jpg', '.svg'}:
            digest = sha256(path.read_bytes()).digest()
            if digest in images:
                raise SystemExit(f'Duplicate images: {images[digest]} and {name}')
            images[digest] = name
        files.add(name)
        pending.update(set(references(path)) - files)

    available = {p.relative_to(ROOT).as_posix() for p in (ROOT / 'assets').rglob('*')
                 if p.is_file() and not any(part.startswith('.') for part in p.relative_to(ROOT).parts)}
    unused = (available | RUNTIME) - files
    if unused:
        raise SystemExit('Unreferenced public files:\n' + '\n'.join(sorted(unused)))
    return sorted(files)


def stage(check=False):
    files = {name: name for name in public_files()}
    # Reuse the root-relative Programs redirect for the old questionnaire URL.
    files['custom-program/index.html'] = 'programs.html'
    size = sum((ROOT / name).stat().st_size for name in files.values())
    if check:
        print(f'Checked {len(files)} public files ({size:,} bytes)')
        return
    if OUTPUT.exists() or OUTPUT.is_symlink():
        raise SystemExit('Move the old dist/ out of the way before staging a fresh copy.')
    OUTPUT.mkdir()
    for name, source in files.items():
        dest = OUTPUT / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        copyfile(ROOT / source, dest)
    print(f'Staged {len(files)} files ({size:,} bytes) in dist/')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='Check files without writing dist/')
    stage(parser.parse_args().check)
