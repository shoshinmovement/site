"""Build the About banner from every graded frame, including alternate captures."""
from pathlib import Path
import json
import random

import numpy as np
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
LIBRARY = json.loads((ROOT / 'content/photo-library.json').read_text(encoding='utf8'))
ARCHIVE = ROOT / 'assets/images/archive'
WIDTH, ROWS, GAP = 5120, 22, 3
LANCZOS = Image.Resampling.LANCZOS


def arrange():
    # Balance the row widths before shuffling. Vary tile widths to retain the
    # original framing of portraits, handstands and very wide class shots.
    frames = []
    # Keep the original tile order. Two gallery IDs can share one master.
    for ident, source in LIBRARY.items():
        with Image.open(ROOT / source) as image:
            w, h = image.size
            if image.getexif().get(274, 1) in (5, 6, 7, 8):
                w, h = h, w
        frames.append((ident, w / h))
    rows = [[] for _ in range(ROWS)]
    for frame in sorted(frames, key=lambda f: -f[1]):
        min(rows, key=lambda row: sum(r for _, r in row)).append(frame)
    rng = random.Random(2014)
    rng.shuffle(rows)
    layout = []
    y = 0
    for row in rows:
        rng.shuffle(row)
        available = WIDTH - (len(row) - 1) * GAP
        scale = available / sum(r for _, r in row)
        h = round(scale)
        x = 0
        for ident, aspect in row:
            left, right = round(x), round(x + scale * aspect)
            assert abs(right - left - aspect * h) < 1 + aspect
            layout.append((ident, left, y, right - left, h))
            x += scale * aspect + GAP
        assert right == WIDTH
        y += h + GAP
    assert len(set(t[0] for t in layout)) == len(frames)
    return layout, y - GAP


def build():
    layout, height = arrange()
    wall = Image.new('RGB', (WIDTH, height), '#929699')
    for ident, x, y, w, h in layout:
        assert 0 <= x < x+w <= WIDTH and 0 <= y < y+h <= height
        with Image.open(ROOT / LIBRARY[ident]) as image:
            image.draft('RGB', (2*w, 2*h))
            frame = ImageOps.exif_transpose(image).convert('RGB')
            wall.paste(frame.resize((w, h), LANCZOS), (x, y))
    # Transmit detail through the mark. The same photo spans both sides of
    # each edge, with no opaque overlay, edge mask or cut-out.
    mark = Image.open(ROOT / 'content/source-images/sm-logo.png').getchannel('A')
    mark = mark.crop(mark.getbbox())
    mh = round(.64 * height)
    mw = round(mh * mark.width / mark.height)
    mask = Image.new('L', wall.size)
    mask.paste(mark.resize((mw, mh), LANCZOS), ((WIDTH-mw)//2, (height-mh)//2))
    for y in range(0, height, 96):
        box = (0, y, WIDTH, min(y+96, height))
        rgb = np.array(wall.crop(box), dtype=np.float32)
        lum = (rgb @ np.float32([.213, .715, .072]))[:, :, None]
        coverage = np.asarray(mask.crop(box), dtype=np.float32)[:, :, None] / 255
        t = np.clip((np.arange(y, box[-1], dtype=np.float32) - (height-mh)/2) / mh, 0, 1)[:, None, None]
        tint = (1-t)*np.float32([167, 211, 236]) + t*np.float32([31, 145, 217])
        back = .52 * rgb + .20 * lum + np.float32([5, 9, 12])
        lit = tint * .74 + (.12*rgb + .88*lum) * (1 - tint*.74/255)
        blend = back + (lit-back) * coverage
        wall.paste(Image.fromarray(np.clip(blend, 0, 255).astype('uint8')), (0, y))
    audit = ROOT / '.local/shoshin-mosaic/about-layout.json'
    audit.parent.mkdir(exist_ok=True, parents=True)
    audit.write_text(json.dumps({p: [x,y,w,h]
                                 for p,x,y,w,h in layout}, indent=2), encoding='utf8')
    for size in (768, 1280, 1800, 2560, WIDTH):
        output = wall.resize((size, round(height*size/WIDTH)), LANCZOS)
        output.save(ARCHIVE / f'blue-light-wall-{size}.webp', quality=88 if size == WIDTH else 83)
        print(len(layout), 'photos', output.size, flush=True)


if __name__ == '__main__':
    build()
