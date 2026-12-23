"""Copy the public static site to a new dist/ without touching existing builds."""
from pathlib import Path
from shutil import copyfile

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'dist'
ENTRIES = ('index.html', 'about.html', 'programs/index.html', 'custom-program/index.html', 'app.js', 'experience.js', 'styles.css',
           'home.css', 'robots.txt', 'sitemap.xml')
TYPES = {'.css', '.js', '.svg', '.png', '.webp', '.jpg', '.mp4', '.otf', '.woff2'}
NOTICES = {'assets/licenses/tabler-icons.txt', 'assets/fonts/DM-Sans-OFL.txt'}


def stage():
    files = [ROOT / name for name in ENTRIES]
    for path in sorted((ROOT / 'assets').rglob('*')):
        if not path.is_file():
            continue
        name = path.relative_to(ROOT).as_posix()
        if any(part.startswith('.') for part in path.relative_to(ROOT).parts):
            continue
        if path.suffix not in TYPES and name not in NOTICES:
            raise SystemExit(f'Review unexpected public asset before staging: {name}')
        files.append(path)
    for path in files:
        if not path.is_file() or path.resolve() != path:
            raise SystemExit(f'Missing or linked site file: {path}')
    if OUTPUT.exists() or OUTPUT.is_symlink():
        raise SystemExit('Move the old dist/ out of the way before staging a fresh copy.')
    OUTPUT.mkdir()
    for path in files:
        dest = OUTPUT / path.relative_to(ROOT)
        dest.parent.mkdir(parents=True, exist_ok=True)
        copyfile(path, dest)
    print(f'Staged {len(files)} files ({sum(p.stat().st_size for p in files):,} bytes) in dist/')


if __name__ == '__main__':
    stage()
