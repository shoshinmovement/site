"""Build the shared enquiry dialog on the homepage and About page."""
from pathlib import Path
import html, json, re

ROOT = Path(__file__).resolve().parents[1]
read_json = lambda name: json.loads((ROOT / name).read_text(encoding='utf-8'))
settings = read_json('content/contact.json')
disciplines = read_json('content/training.json')
interests = [item for item in disciplines + settings['additionalInterests']
             if item['id'] not in settings.get('excludedInterestIds', [])]
first_interest = settings.get('firstInterestId')
if first_interest:
    assert any(item['id'] == first_interest for item in interests), 'First interest must exist'
    interests.sort(key=lambda item: item['id'] != first_interest)
assert len({item['id'] for item in interests}) == len(interests), 'Interest IDs must be unique'
# Match each enquiry goal to its training photo, including the general strength alias.
photos = {settings.get('disciplineAliases', {}).get(item['id'], item['id']): item for item in disciplines}
gallery = {item['src']: item for item in read_json('content/gallery.json')}
tiles, extras = [], []
for item in interests:
    assert re.fullmatch(r'[a-z0-9-]+', item['id'])
    label = html.escape(item['label'], quote=True)
    control = f'<input type="checkbox" name="interests" data-interest-id="{item["id"]}" value="{label}">'
    if item['id'] == 'return-after-injury':
        control = control.replace('<input ', '<input aria-describedby="injury-guidance" ')
    photo = photos.get(item['id'])
    if photo:
        asset = gallery.get(photo['src'], photo)
        src = asset.get('thumbnail', photo['src'])
        w, h = asset.get('thumbnailWidth', photo['width']), asset.get('thumbnailHeight', photo['height'])
        image = f'<img src="{src}" width="{w}" height="{h}" loading="lazy" decoding="async" alt="">'
        control = control.replace('data-interest-id=', f'data-discipline="{photo["id"]}" data-interest-id=')
        tiles.append(f'<label class="journey-choice">{control}<span>{image}<i aria-hidden="true"></i><strong>{label}</strong></span></label>')
    else:
        extras.append(f'<label class="journey-choice">{control}<span><i aria-hidden="true"></i>{label}</span></label>')
assert len(tiles) == len(disciplines), 'Each discipline needs a selectable goal'
dialog = (ROOT / 'content/enquiry-dialog.html').read_text(encoding='utf-8')
for token, value in [('ACCESS_KEY', settings['accessKey']), ('SUBJECT', settings['subject']), ('FROM_NAME', settings['fromName'])]:
    dialog = dialog.replace('{{' + token + '}}', html.escape(value, quote=True))
dialog = dialog.replace('{{TILES}}', '\n              '.join(tiles))
dialog = dialog.replace('{{EXTRAS}}', '\n              '.join(extras))
# Reuse the same coach/client diagrams on both pages without duplicate icon sources.
home = (ROOT / 'content/home-main.html').read_text(encoding='utf-8')
symbol = re.search(r'<g id="balance-trace">(.*?)</g>', home, re.S)
assert symbol, 'Missing Shoshin linework'
dialog = dialog.replace('{{SYMBOL}}', symbol.group(1).strip())
for key, service in [('SEMI_MAP', 'semi-private'), ('PRIVATE_MAP', 'private'),
                     ('SOLO_MAP', 'independent-programming')]:
    article = home.split(f'id="{service}"', 1)[1].split('</article>', 1)[0]
    diagram = re.search(r'<svg[^>]+class="ratio-map"[^>]*>.*?</svg>', article, re.S)
    assert diagram, f'Missing coaching diagram for {service}'
    # Keep gradient references local to the copied diagram when both appear on the homepage.
    markup = diagram.group().replace('solo-trail', 'enquiry-solo-trail')
    dialog = dialog.replace('{{' + key + '}}', markup)
assert '{{' not in dialog, 'Unresolved enquiry template token'
for name in ('index.html', 'about.html'):
    page = ROOT / name
    source = page.read_bytes().decode('utf-8')
    newline = '\r\n' if '\r\n' in source else '\n'
    markup = dialog.strip().replace('\n', newline)
    source, count = re.subn(r'<dialog class="enquiry-dialog"[\s\S]*?</dialog>', lambda _: markup, source)
    assert count == 1, f'Expected one enquiry dialog in {name}'
    page.write_bytes(source.encode('utf-8'))
# The standalone questionnaire shares the delivery settings but has its own subject.
page = ROOT / 'custom-program/index.html'
source = page.read_bytes().decode('utf-8')
for field, value in [('access_key', settings['accessKey']), ('from_name', settings['fromName'])]:
    tag = f'<input type="hidden" name="{field}" value="'
    source, count = re.subn(re.escape(tag) + '[^"]*', lambda _: tag + html.escape(value, quote=True), source)
    assert count == 1, f'Expected one {field} field in {page}'
page.write_bytes(source.encode('utf-8'))
print(f'Built enquiry dialogs and updated program delivery settings. Access key {"configured" if settings["accessKey"].strip() else "still required"}.')
