"""Grade the additional studio photographs using the archival profiles.

The additions use separate stable IDs so the original 243-photo audit and picker
remain intact. Originals and previously delivered files are never overwritten.
"""
import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image

import grade as g
import recover

BATCH = Path(__file__).with_name('studio-additions.json')
WORK = g.WORK / 'studio-additions'


def settings(entry, source, rgb):
    if entry.get('method') == 'neutral':
        config = json.loads(g.CONFIG_PATH.read_text(encoding='utf-8'))
        profile = config['profiles']['C-defined-neutral']
        record = {**entry, 'width': rgb.width, 'height': rgb.height, **g.sample_metrics(rgb)}
        return g.prepare_parameters(record, config, profile, source), profile, g.grade_tile

    config = json.loads(recover.CONFIG.read_text(encoding='utf-8'))
    key = entry['id']
    config['methods'][key] = entry.get('method', 'channel')
    config['neutralization_strength'] = entry['strength']
    config['lab_strength_overrides'][key] = entry['strength']
    config['tonal_targets'].update(entry.get('tones', {}))
    if 'chroma' in entry:
        config['chroma_overrides'][key] = entry['chroma']
    plan = recover.make_plan(entry, config, {key: entry['regions']}, source)
    return plan, config, recover.recover_tile


def main(preview):
    library = json.loads((g.ROOT / 'content/photo-library.json').read_text(encoding='utf-8'))
    report = WORK / 'report.json'
    previous = {}
    if report.exists():
        previous = {r['id']: r for r in json.loads(report.read_text(encoding='utf-8'))}
    results = []
    for entry in json.loads(BATCH.read_text(encoding='utf-8')):
        key = entry['id']
        source = g.SOURCE / entry['path']
        target = g.ROOT / library[key]
        if not target.resolve().is_relative_to((g.ROOT / 'photos').resolve()):
            raise ValueError(f'Invalid photo library destination for {key}')
        # Completed imports can be verified from their saved grade after source retirement.
        if target.exists() and (not preview or not source.exists()):
            saved = previous.get(key, {})
            if saved.get('config') != entry or saved.get('output_sha256') != g.sha256(target):
                raise FileExistsError(target)
            results.append(saved)
            continue
        if g.sha256(source) != entry['sha256']:
            raise ValueError(f'Original changed for {key}. Check reference regions before grading.')
        raw, rgb, _ = g.load_rgb(source)
        entry_rec = dict(entry, orientation=raw.getexif().get(274, 1))
        plan, profile, render = settings(entry, source, rgb)
        if preview:
            rgb.thumbnail((820, 820), Image.Resampling.LANCZOS)
            sample = Image.fromarray(render(np.asarray(rgb, np.float32)/255, plan, profile))
            pair = Image.new('RGB', (2*rgb.width, rgb.height))
            pair.paste(rgb)
            pair.paste(sample, (rgb.width, 0))
            WORK.mkdir(parents=True, exist_ok=True)
            pair.save(WORK / f'{key}-preview.jpg', quality=94)
            continue
        saved = g.save_image(source, target, entry_rec, plan, profile, renderer=render)
        assert g.sha256(source) == entry['sha256']
        results.append(dict(id=key, config=entry, parameters=plan,
                            before=g.sample_metrics(rgb),
                            after=g.sample_metrics(g.load_rgb(target)[1]), **saved))
        previous[key] = results[-1]
        g.write_json(report, list(previous.values()))
        print(f'Graded {key} at {rgb.width} x {rgb.height}', flush=True)
    if not preview:
        g.write_json(report, results)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--preview', action='store_true', help='Create local before/after pairs only')
    main(parser.parse_args().preview)
