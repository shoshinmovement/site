"""Build homepage HTML from its template, image selections and genuine reviews.

Run using .local/photo-grade/venv/Scripts/python.exe scripts/build-home.py.
Image files are read only: rebuilding never exports or recompresses photographs.
"""
from pathlib import Path
from datetime import date
import html, json, re
from urllib.parse import urlsplit
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
read_json = lambda name: json.loads((ROOT / name).read_text(encoding='utf-8'))
areas = read_json('content/training.json')
gallery = {p['src']: p for p in read_json('content/gallery.json')}
images = read_json('content/home-images.json')

def responsive_attrs(image, source_width, default_sizes):
    """Read available full-frame exports while preserving the large original as src."""
    source = Path(image['src'])
    thumbnail = image.get('thumbnail') or gallery.get(image['src'], {}).get('thumbnail')
    stem = source.stem.removesuffix(f'-{source_width}')
    candidates = []
    if thumbnail:
        candidates.append(Path(thumbnail))
    for width in image.get('responsiveWidths', []):
        candidates.append(source.with_name(f'{stem}-{width}.webp'))
    if not candidates:
        return ''
    files = {source_width: html.escape(source.as_posix(), quote=True)}
    for candidate in candidates:
        path = (ROOT / candidate).resolve()
        assert path.is_relative_to(ROOT / 'assets/images')
        with Image.open(path) as im:
            assert im.width not in files, f'Duplicate responsive width for {source}'
            files[im.width] = html.escape(candidate.as_posix(), quote=True)
    srcset = ', '.join(f'{name} {width}w' for width, name in sorted(files.items()))
    sizes = html.escape(image.get('sizes', default_sizes), quote=True)
    return f' srcset="{srcset}" sizes="{sizes}"'

def image_tag(slot):
    image = images[slot]
    if image.get('type') == 'video':
        video = (ROOT / image['src']).resolve()
        poster = (ROOT / image['poster']).resolve()
        assert video.is_relative_to(ROOT / 'assets/videos') and video.is_file()
        assert poster.is_relative_to(ROOT / 'assets/images') and poster.is_file()
        assert image['alt'].strip() and image['width'] > 0 and image['height'] > 0
        esc = html.escape
        return (f'<video data-photo-slot="{slot}" data-venue-video width="{image["width"]}" height="{image["height"]}" '
                f'poster="{esc(image["poster"], quote=True)}" aria-label="{esc(image["alt"], quote=True)}" '
                'muted loop playsinline controls preload="none" loading="lazy">'
                f'<source src="{esc(image["src"], quote=True)}" type="video/mp4">'
                f'<a href="{esc(image["src"], quote=True)}">Watch the venue video</a></video>')
    path = (ROOT / image['src']).resolve()
    assert path.is_relative_to(ROOT / 'assets/images'), 'Use an asset image inside the project'
    assert image['alt'].strip(), 'Each image needs descriptive alt text'
    with Image.open(path) as im:
        width, height = im.size
    attrs = 'fetchpriority="high"' if slot == 'hero' else 'loading="lazy" decoding="async"'
    responsive = responsive_attrs(image, width, '100vw' if slot == 'hero' else 'auto, (max-width:600px) calc(100vw - 40px), 50vw')
    return (f'<img data-photo-slot="{slot}" src="{html.escape(image["src"], quote=True)}" '
            f'width="{width}" height="{height}" alt="{html.escape(image["alt"], quote=True)}" {attrs}{responsive}>')
def site_icon(name):
    assert re.fullmatch(r'[a-z0-9-]+', name), 'Use a named local icon'
    sprite = (ROOT / 'assets/icons.svg').read_text(encoding='utf-8')
    assert f'id="{name}"' in sprite, 'Icon must exist in the shared sprite'
    return (f'<svg class="ui-icon" width="24" height="24" viewBox="0 0 24 24" fill="none" '
            'stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" '
            f'aria-hidden="true" focusable="false"><use href="assets/icons.svg#{name}"></use></svg>')

tiles = []
for area in areas:
    esc = html.escape
    responsive = responsive_attrs(area, area['width'], 'auto, (max-width:560px) 92vw, (max-width:960px) 45vw, min(38vw, 600px)')
    tiles.append(f'<article class="discipline-card" id="{esc(area["anchor"], quote=True)}" aria-labelledby="style-{area["id"]}">'
                 f'<div class="discipline-media"><img src="{area["src"]}" width="{area["width"]}" '
                 f'height="{area["height"]}" alt="{esc(area["alt"], quote=True)}" loading="lazy" decoding="async"{responsive}></div>'
                 f'<div class="discipline-copy"><h3 id="style-{area["id"]}">{esc(area["label"])}</h3>'
                 f'<p>{esc(area["copy"])}</p></div>'
                 f'<button class="discipline-open" type="button" data-interest="{esc(area["id"])}" aria-haspopup="dialog" aria-label="Explore {esc(area["label"])}" hidden></button></article>')

reviews = read_json('content/testimonials.json')
topics = {
    'expertise': 'Coaching',
    'strength': 'Strength & fitness',
    'mobility': 'Mobility & flexibility',
    'skills': 'Skills',
    'beginners': 'Beginners',
    'community': 'Community',
}
platforms = {
    'Google': ('www.google.com', 'google-g.svg'),
    'Facebook': ('www.facebook.com', 'facebook.svg'),
}
assert len({r['archiveId'] for r in reviews}) == len(reviews), 'Duplicate review ID'
assert len({r['quote'].strip() for r in reviews}) == len(reviews), 'Duplicate review text'
review_cards = {'all': []}
for index, review in enumerate(reviews):
    tags = review['topics']
    assert tags and set(tags) <= topics.keys() and len(set(tags)) == len(tags), 'Check review categories'
    topic_list = ' '.join(tags)
    assert review.get('origin') == 'Cairns', 'Identify historical reviews as Cairns reviews'
    assert all(isinstance(review.get(k), str) and review[k].strip() for k in ['author', 'sourceURL'])
    assert isinstance(review.get('quote'), str) and review['quote'].strip(), 'Use the reviewer’s actual wording'
    assert not review.get('summary'), 'Editorial summaries are not used for testimonials'
    source = urlsplit(review['sourceURL'])
    platform = review['platform']
    host, icon = platforms[platform]
    assert source.scheme == 'https' and source.netloc == host, 'Link to the original review platform'
    assert review['sourceLabel'] == f'View on {platform}'
    assert review.get('placement') in ['coach', 'progress'], 'Identify the review theme'
    placement = 'all'
    esc = html.escape
    author = review.get('displayName', review['author'])
    card_id = f'review-{placement}-{len(review_cards[placement]) + 1}'
    stamp = ''
    if review.get('date'):
        published = date.fromisoformat(review['date'])
        stamp = f'<time datetime="{published.isoformat()}">{published.strftime("%b %Y")}</time>'
    if review['rating'] == 5:
        rating = '<span class="review-stars" role="img" aria-label="5 out of 5 stars">★★★★★</span>'
    else:
        assert (platform == 'Facebook' and review['rating'] is None and review.get('recommended') is True), \
            'Only five-star reviews or explicit Facebook recommendations without a rating'
        rating = '<span class="review-recommendation">Recommended</span>'
    ending = '…' if review.get('excerpt') and review['quote'][-1] not in '.!?…' else ''
    copy = '<blockquote class="review-copy"><p>' + esc(review['quote']) + ending + '</p></blockquote>'
    badge = f'<img class="review-platform" src="assets/{icon}" width="24" height="24" alt="{platform}">'
    more = ''
    if passage := review.get('passage'):
        assert review['quote'] in passage and passage != review['quote'], 'The longer passage must include the original excerpt'
        more = (f'<details class="review-more"><summary>Read more</summary>'
                f'<p>{esc(passage)}</p></details>')
    spotlight = review.get('spotlight', '')
    assert not spotlight or spotlight in tags or spotlight == 'all'
    review_cards[placement].append(
        f'<article class="review-card" data-topics="{topic_list}" data-index="{index}" data-spotlight="{spotlight}" aria-labelledby="{card_id}">'
        f'<div class="review-card-header">{badge}'
        f'<div class="review-person"><strong id="{card_id}">{esc(author)}</strong>{stamp}</div>'
        f'{rating}</div>{copy}'
        f'<div class="review-card-footer">{more}'
        '<a href="' + esc(review['sourceURL'], quote=True) + '" target="_blank" rel="noopener noreferrer">'
        + esc(review['sourceLabel']) + ' <span aria-hidden="true">↗</span></a></div></article>')

def review_icon(contents):
    return ('<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" '
            'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'
            + contents + '</svg>')

previous_icon = review_icon('<path d="m14 6-6 6 6 6"/>')
next_icon = review_icon('<path d="m10 6 6 6-6 6"/>')
pause_icon = review_icon('<rect x="7" y="5" width="3" height="14" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="5" width="3" height="14" rx="1" fill="currentColor" stroke="none"/>')
play_icon = review_icon('<path d="m8 5 11 7-11 7Z" fill="currentColor" stroke="none"/>')

def approach_frames():
    """Use existing homepage slots or studio gallery IDs. Never copy or re-encode photos."""
    archive = {item['id']: item for item in gallery.values()}
    lanes = read_json('content/approach-gallery.json')
    assert len(lanes) == 2
    used = set()
    strips = []
    for lane in lanes:
        assert len(lane) >= 6, 'Choose at least six photos in each direction'
        frames = []
        for frame in lane:
            key = frame['photo']
            item = images[key] if key in images else archive[key]
            src = item['src']
            assert src not in used and src in gallery, 'Choose distinct Shoshin gallery photographs'
            used.add(src)
            photo = gallery[src]
            ratio = frame['ratio']
            x, y = frame.get('focus', [50, 50])
            assert .7 <= ratio <= 2 and 0 <= x <= 100 and 0 <= y <= 100
            alt = html.escape(frame.get('alt', item['alt']), quote=True)
            assert alt.strip()
            medium = Path(src).with_name(Path(src).stem + '-1080.webp')
            grid = Path(src).with_name(Path(src).stem + '-grid.webp')
            candidates = [variant for variant in (grid, medium) if (ROOT / variant).is_file()]
            sources = dict(photo, responsiveWidths=[path.stem.split('-')[-1] for path in candidates])
            # A wide photograph filling a narrow frame needs pixels beyond
            # the visible width. Account for cover cropping, especially on rings.
            crop = max(1, photo['width'] / photo['height'] / ratio)
            sizes = 'auto, (max-width: 900px) 230px, min(24vw, 390px)'
            if crop > 1.3:
                row = round(135 * photo['width'] / photo['height'])
                sizes = f'(max-width: 900px) {row}px, min({24 * crop:.1f}vw, {round(390 * crop)}px)'
            attrs = responsive_attrs(sources, photo['width'], sizes)
            slot = key if key.startswith('approach-') else 'approach-' + key
            frames.append(
                f'<a class="approach-frame" href="{html.escape(src, quote=True)}" '
                f'style="--frame-ratio:{ratio};--focus:{x}% {y}%">'
                f'<img data-photo-slot="{slot}" src="{html.escape(photo["thumbnail"], quote=True)}" '
                f'width="{photo["thumbnailWidth"]}" height="{photo["thumbnailHeight"]}" alt="{alt}" '
                f'loading="lazy" decoding="async" draggable="false"{attrs}></a>')
        strips.append('<div class="approach-lane"><div class="approach-strip">\n          '
                      + '\n          '.join(frames) + '\n        </div></div>')
    return '\n        '.join(strips)

def review_filters(track_id):
    choices = []
    options = []
    for key, label in {'all': 'All reviews', **topics}.items():
        count = sum(key == 'all' or key in review['topics'] for review in reviews)
        if count:
            checked = ' checked' if key == 'all' else ''
            options.append(f'<option value="{key}">{html.escape(label)}</option>')
            choices.append(
                f'<label><input type="radio" name="review-topic" value="{key}" aria-controls="{track_id}"{checked}>'
                f'<span>{html.escape(label)} <small aria-hidden="true">{count}</small></span></label>')
    sliders = review_icon('<path d="M3 7h3m5 0h10M3 17h10m5 0h3"/><circle cx="8.5" cy="7" r="2.5"/><circle cx="15.5" cy="17" r="2.5"/>')
    chevron = review_icon('<path d="m6 9 6 6 6-6"/>')
    return ('<fieldset class="review-filters" hidden aria-label="Filter reviews">'
            '<div class="review-options">' + ''.join(choices) + '</div>'
            f'<div class="review-picker">{sliders}'
            f'<select aria-label="Filter reviews by topic" aria-controls="{track_id}">'
            + ''.join(options) + f'</select>{chevron}</div></fieldset>')

def platform_pair():
    return ('<span class="review-platforms" aria-hidden="true">'
            '<img src="assets/google-g.svg" width="24" height="24" alt="">'
            '<img src="assets/facebook.svg" width="24" height="24" alt=""></span>')

def testimonial_section(placement):
    cards = review_cards[placement]
    if not cards:
        return '<section id="testimonials" hidden></section>'
    for key in ('all', *topics):
        assert sum(r.get('spotlight') == key for r in reviews) == 1, f'Choose one featured review for {key}'
    feature = next(i for i, r in enumerate(reviews) if r.get('spotlight') == 'all')
    others = ''.join(card for i, card in enumerate(cards) if i != feature)
    return f'''<section class="section testimonials-section review-carousel review-band" data-review-carousel id="testimonials" aria-labelledby="testimonials-title">
    <div class="wrap">
      <div class="review-lead">
        <header class="review-heading">
          <p class="eyebrow">{site_icon('client-reviews')}Client reviews</p>
          <h2 id="testimonials-title">Real people. <span>Real progress.</span></h2>
          <p class="review-context type-small"><span class="review-context-full">Experiences shared by members of Shoshin Movement's former Cairns studios.</span><span class="review-context-compact">Reviews from our former Cairns studios.</span></p>
        </header>
        <div class="review-spotlight" id="featured-review" role="region" aria-label="Featured review">
          <svg class="review-mark" width="56" height="40" viewBox="0 0 56 40" fill="currentColor" aria-hidden="true" focusable="false"><path d="M0 40V23L13 0h12l-9 20h7v20Z"/><path d="M30 40V23L43 0h12l-9 20h7v20Z"/></svg>
          {cards[feature]}
        </div>
      </div>
      {review_filters('featured-review testimonials-track')}
      <div class="review-track" id="testimonials-track" role="region" aria-label="More client reviews" aria-roledescription="carousel" tabindex="0">{others}</div>
      <div class="review-controls" hidden>
        <div class="review-rail" aria-hidden="true"><span></span></div>
        <span class="review-position" aria-live="polite" aria-atomic="true"></span>
        <button type="button" class="review-prev" aria-label="Previous reviews" aria-controls="testimonials-track">{previous_icon}</button>
        <button type="button" class="review-next" aria-label="Next reviews" aria-controls="testimonials-track">{next_icon}</button>
        <button type="button" class="review-autoplay" aria-label="Pause automatic reviews" title="Pause automatic reviews" aria-controls="testimonials-track"><span data-review-pause>{pause_icon}</span><span data-review-play hidden>{play_icon}</span></button>
      </div>
    </div>
    <dialog class="review-reader" aria-labelledby="review-reader-title">
      <div class="review-reader-header"><h3 id="review-reader-title">Client review</h3>
        <button type="button" aria-label="Close review" autofocus>{review_icon('<path d="m6 6 12 12M18 6 6 18"/>')}</button>
      </div>
      <div class="review-reader-body"></div>
    </dialog>
  </section>'''

page = (ROOT / 'index.html').read_text(encoding='utf-8')
main = (ROOT / 'content/home-main.html').read_text(encoding='utf-8').replace('<!-- disciplines -->', '\n'.join(tiles))
hero_reviews = (f'<a class="hero-reviews" href="#testimonials">{platform_pair()}'
                '<span>Featured reviews</span> <span aria-hidden="true">↓</span></a>') if reviews else ''
main = main.replace('<!-- review-link -->', hero_reviews)
main = main.replace('<!-- approach-frames -->', approach_frames())
for action, icon in [('previous', previous_icon), ('next', next_icon), ('pause', pause_icon), ('play', play_icon)]:
    main = main.replace(f'<!-- {action} -->', icon)
for placement in review_cards:
    main = main.replace(f'<!-- testimonials:{placement} -->', testimonial_section(placement))
main = re.sub(r'<!-- icon:([a-z0-9-]+) -->', lambda match: site_icon(match[1]), main)
main = re.sub(r'<!-- image:([a-z-]+) -->', lambda match: image_tag(match[1]), main)
main = re.sub(r'(<(?:span|strong) data-coaching-since="2010">)\d+(</(?:span|strong)>)', lambda match: f'{match[1]}{date.today().year - 2010}{match[2]}', main)
main = re.sub(r'\s*<br>', ' <br>', main)
page = re.sub(r'<main id="main">[\s\S]*?</main>', lambda _: main.strip(), page)

def dimensions(match):
    tag = match[0]
    src = re.search(r'\bsrc="([^"]+)"', tag)
    if src and Path(src[1]).suffix.lower() != '.svg':
        with Image.open(ROOT / src[1]) as im:
            tag = re.sub(r'\bwidth="\d+"', f'width="{im.width}"', tag)
            tag = re.sub(r'\bheight="\d+"', f'height="{im.height}"', tag)
    return tag

page = re.sub(r'<img\b[^>]+>', dimensions, page)
# Keep the About invitation linked to the homepage enquiry fallback.
invitation = re.search(r'<section\b[^>]* id="contact"[^>]*>.*?</section>', main, re.S)
assert invitation and 'class="contact-signal"' in invitation[0], 'Missing shared closing section'
closing = invitation[0].replace('href="#contact" data-enquiry', 'href="index.html#contact" data-enquiry')
about_file = ROOT / 'about.html'
about = about_file.read_bytes().decode('utf-8')
# Keep the Melbourne chapter in sync with the homepage venue media and logo.
tour = re.search(r'<figure>(<div class="venue-video-frame">.*?)</figure>', main, re.S)
assert tour, 'Missing homepage venue tour'
about, tour_count = re.subn(r'<figure class="melbourne-photo">.*?</figure>',
                             lambda _: f'<figure class="melbourne-photo">{tour[1]}</figure>', about, flags=re.S)
assert tour_count == 1, 'Expected one Melbourne chapter figure'
newline = '\r\n' if '\r\n' in about else '\n'
start, end = '<!-- shared:invitation -->', '<!-- /shared:invitation -->'
assert about.count(start) == about.count(end) == 1, 'Missing About invitation markers'
left = about.index(start) + len(start)
right = about.index(end, left)
about = about[:left] + newline + '  ' + closing.replace('\n', newline) + newline + '  ' + about[right:]

(ROOT / 'index.html').write_text(page, encoding='utf-8')
about_file.write_bytes(about.encode('utf-8'))
print(f'Built {len(areas)} discipline tiles, {len(images)} photo positions and one testimonial section ({len(reviews)} genuine reviews). No image files modified.')
