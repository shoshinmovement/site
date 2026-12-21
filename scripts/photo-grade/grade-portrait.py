"""Grade the supplied Dave portrait using the approved collection aesthetic.

Never writes to the source. The full-resolution master is lossless PNG; web
copies are encoded directly from the rendered pixels, never from another JPEG.
"""
from pathlib import Path
import json
import numpy as np
from PIL import Image, ImageOps
import grade as g

ROOT = Path(__file__).resolve().parents[2]
settings = json.loads(Path(__file__).with_name('portrait-config.json').read_text(encoding='utf-8'))
config = json.loads(g.CONFIG_PATH.read_text(encoding='utf-8'))
profile = config['profiles'][settings['profile']]
assert config['approval']['selected_profile'] == settings['profile']
source = ROOT / settings['source']
source_hash = g.sha256(source)
original, rgb, icc_status = g.load_rgb(source)
record = {'path': settings['source'], 'sha256': source_hash,
          'width': rgb.width, 'height': rgb.height, **g.sample_metrics(rgb)}
parameters = g.prepare_parameters(record, config, profile, source_path=source)
result = Image.fromarray(g.grade_tile(np.asarray(rgb, dtype=np.float32) / 255, parameters, profile))
assert result.size == original.size
master = ROOT / settings['master']
assert master.resolve() != source.resolve()
assert not master.exists(), 'Refusing to overwrite an existing edited portrait master'
master.parent.mkdir(parents=True, exist_ok=True)
metadata = {key: original.info[key] for key in ('exif', 'xmp', 'dpi') if original.info.get(key)}
result.save(master, format='PNG', icc_profile=g.SRGB, compress_level=6, **metadata)
web = ImageOps.exif_transpose(result)
outputs = []
for key in ('web', 'thumbnail'):
    image = web.copy()
    if key == 'thumbnail':
        width = min(settings['thumbnail_width'], image.width)
        image.thumbnail((width, round(width * web.height / web.width)), Image.Resampling.LANCZOS)
    destination = ROOT / settings[key]
    assert destination.resolve() != source.resolve()
    destination.parent.mkdir(parents=True, exist_ok=True)
    image.info.clear()
    image.save(destination, format='WEBP', quality=settings['web_quality'], method=6, icc_profile=g.SRGB)
    with Image.open(destination) as check:
        assert check.size == image.size and check.info.get('icc_profile') == g.SRGB
        assert not check.getexif()
    outputs.append({'src': settings[key], 'width': image.width, 'height': image.height,
                    'bytes': destination.stat().st_size, 'sha256': g.sha256(destination)})
with Image.open(master) as check:
    assert check.size == original.size and check.info.get('icc_profile') == g.SRGB
    assert np.array_equal(np.asarray(check), np.asarray(result)), 'Lossless master verification failed'
assert g.sha256(source) == source_hash, 'Source changed'
report = {'source': settings['source'], 'source_sha256': source_hash,
          'icc_status': icc_status, 'dimensions': original.size,
          'profile': settings['profile'], 'parameters': parameters,
          'metrics_before': g.sample_metrics(rgb), 'metrics_after': g.sample_metrics(result),
          'master': settings['master'], 'master_sha256': g.sha256(master),
          'outputs': outputs, 'source_unchanged': True, 'geometry_unchanged': True,
          'note': 'sRGB assumed for the untagged source. No cropping, upscaling, skin smoothing or generative edits.'}
g.write_json(ROOT / '.local/portrait-grade/report.json', report)
print(json.dumps({'source_unchanged': True, 'dimensions': original.size,
                  'master': settings['master'], 'outputs': outputs}, indent=2))
