// Dependency-free checks. This exercises DOM behaviour in a small test harness,
// not a rendered browser, and must not be described as visual verification.
import { readFile, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../', import.meta.url));
const pages = new Map(await Promise.all(['index.html', 'about/index.html'].map(async name => [name, await readFile(path.join(root, name), 'utf8')])));
const html = pages.get('index.html');
const sitemap = await readFile(path.join(root, 'sitemap.xml'), 'utf8');
const program = await readFile(path.join(root, 'programs/index.html'), 'utf8');
const privacy = await readFile(path.join(root, 'privacy/index.html'), 'utf8');
const missing = await readFile(path.join(root, '404.html'), 'utf8');
const published = new Map([...pages, ['programs/index.html', program], ['privacy/index.html', privacy], ['404.html', missing]]);
assert.match(missing, /<meta name="robots" content="noindex">/);
assert.match(missing, /href="\/">Back to home/);
const listedURLs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
assert.deepEqual(listedURLs.sort(), ['https://www.shmv.com.au/', 'https://www.shmv.com.au/about/', 'https://www.shmv.com.au/privacy/'],
  'List only the www canonical URLs of the public pages in the sitemap');
assert.match(privacy, /id="privacy-form"/);
assert(privacy.includes('name="topic" value="Privacy request"'));
assert.doesNotMatch(privacy, /name="(?:phone|interests|format)"|buy\.stripe\.com/);
assert.match(program, /<meta name="robots" content="noindex">/);
for (const source of [...pages.values(), privacy, missing, sitemap]) {
  assert.doesNotMatch(source, /(?:\/|href=")(?:custom-program|programs)[/?#"<]/i, 'Keep the questionnaire unlisted');
}
const legacyProgram = await readFile(path.join(root, 'programs.html'), 'utf8');
assert.match(legacyProgram, /<meta name="robots" content="noindex">/);
assert(legacyProgram.includes("location.replace('/programs/' + location.search + location.hash)"));
const robots = await readFile(path.join(root, 'robots.txt'), 'utf8');
assert(robots.includes('Sitemap: https://www.shmv.com.au/sitemap.xml'));
for (const source of [...published.values(), legacyProgram, sitemap, robots]) {
  assert.doesNotMatch(source, /https?:\/\/shmv\.com\.au\b/i, 'Use the www hostname for site URLs');
}
const programURL = 'https://www.shmv.com.au/programs/';
assert(program.includes('rel="canonical" href="' + programURL + '"'));
assert(program.includes('property="og:url" content="' + programURL + '"'));
assert(program.includes('name="source" value="' + programURL + '"'));
const service = JSON.parse(program.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
assert.equal(service.url, programURL);
assert.equal(service.name, 'Custom Training Program');
assert.equal(service.offers.priceCurrency, 'AUD');
assert.equal(Number(service.offers.price), 179);
assert.match(program, /Eight weeks of Everfit app access/);
assert.match(program, /\$179<\/strong> AUD \/ 8 weeks/);
assert.match(program, /No subscription or automatic renewal/);
assert.match(program, /save each workout as a PDF/i);
assert.doesNotMatch(program + html, /\b(?:six|6)[ -]weeks?\b|\$149\b/i);
const checkout = program.match(/<div class="program-checkout" hidden>([\s\S]*?)<\/div>/)?.[1];
assert.match(checkout, /\$179 AUD once/);
assert(checkout?.includes('href="https://buy.stripe.com/8x2cN52MD2tT1XH2dg6J201"'), 'Offer Stripe after the enquiry');
assert.equal((program.match(/buy\.stripe\.com/g) || []).length, 1);
const stylesheets = await Promise.all(['styles.css', 'assets/spacing.css', 'home.css', 'assets/motion.css', 'assets/approach.css', 'assets/chapters.css', 'assets/archive-viewer.css', 'assets/reviews.css', 'assets/signature.css', 'assets/enquiry.css', 'assets/typography.css', 'assets/site-info.css'].map(async name => ({ name, source: await readFile(path.join(root, name), 'utf8') })));
const css = stylesheets.map(sheet => sheet.source).join('\n');
const script = await readFile(path.join(root, 'app.js'), 'utf8');
const manifest = JSON.parse(await readFile(path.join(root, 'content/gallery.json'), 'utf8'));
new vm.Script(script);
for (const asset of ['form-submit', 'signature', 'satin-surface', 'wall-light', 'contact-light', 'chapters', 'reviews', 'approach', 'photo-transition', 'panel-transition']) {
  const file = 'assets/' + asset + '.js';
  new vm.Script(await readFile(path.join(root, file), 'utf8'), {filename: file});
}
const trainingCards = html.match(/<article class="discipline-card"[^>]*>[\s\S]*?<\/article>/g) || [];
assert.equal(trainingCards.length, 6);
for (const card of trainingCards) {
  assert.match(card, /<div class="discipline-media"><img [^>]*alt="[^"]+"/);
  assert.doesNotMatch(card, /<(?:a|button)\b|aria-haspopup|tabindex|onclick/, 'Training cards are informational');
}
assert(html.includes('href="assets/reviews.css"'));
assert(pages.get('about/index.html').includes('src="../assets/chapters.js"'));
const pageIDs = new Map([...pages].map(([name, source]) => [name, [...source.matchAll(/\bid="([^"]+)"/g)].map(match => match[1])]));
// Resolve page links and responsive images from each published directory.
for (const [name, source] of published) {
  const isMissing = name === '404.html';
  const base = new URL(isMissing ? 'missing/nested/link' : name.replace(/index\.html$/, ''), 'https://www.shmv.com.au/');
  if (!isMissing) {
    assert(source.includes('rel="canonical" href="' + base.href + '"'));
    assert(source.includes('property="og:url" content="' + base.href + '"'));
    if (name !== 'programs/index.html') assert(sitemap.includes('<loc>' + base.href + '</loc>'));
  }
  assert.match(source, /<footer\b[\s\S]*?href="\/privacy\/">Privacy policy<\/a>/);
  assert.equal((source.match(/<h1\b/g) || []).length, 1);
  if (name === 'privacy/index.html' || name === 'programs/index.html') assert(source.includes('assets/form-submit.js'));
  const targets = [...source.matchAll(/(?:href|src|data-medium)="([^"]+)"/g)].map(match => match[1]);
  for (const [, srcset] of source.matchAll(/\bsrcset="([^"]+)"/g)) {
    targets.push(...srcset.split(',').map(item => item.trim().split(/\s+/)[0]));
  }
  for (const target of targets) {
    const url = new URL(target, base);
    if (url.origin !== base.origin) continue;
    assert(!url.pathname.endsWith('.html'), name + ': use a clean URL for ' + target);
    const destination = isMissing && target.startsWith('#') ? name :
      url.pathname.slice(1) + (url.pathname.endsWith('/') ? 'index.html' : '');
    await access(path.join(root, destination));
    if (!url.hash) continue;
    const fragment = url.hash.slice(1);
    if (destination.endsWith('.svg')) {
      const sprite = await readFile(path.join(root, destination), 'utf8');
      assert(sprite.includes('id="' + fragment + '"'), name + ': missing SVG symbol ' + target);
    } else {
      const page = published.get(destination);
      assert(page?.includes('id="' + fragment + '"'), name + ': missing destination ' + target);
    }
  }
}
for (const [redirect, target] of [[await readFile(path.join(root, 'about.html'), 'utf8'), 'about/'], [legacyProgram, '/programs/']]) {
  assert(redirect.includes('url=' + target));
  assert(redirect.includes('location.search + location.hash'));
}
for (const [name, source] of pages) {
  const prefix = name === 'index.html' ? '' : '../';
  const ids = pageIDs.get(name);
  assert(source.includes('src="' + prefix + 'assets/signature.js"') && source.includes('href="' + prefix + 'assets/signature.css"'));
  assert(source.includes('href="' + prefix + 'assets/motion.css"'), name + ': shared motion system');
  const header = source.split('</header>')[0];
  const nav = header.match(/<nav class="main-nav"[^>]*>([\s\S]*?)<\/nav>/)?.[1] || '';
  assert.equal((header.match(/<nav\b/g) || []).length, 1, name + ': single navigation in header');
  const menuLinks = [...nav.matchAll(/<a [^>]*href="([^"]+)"[^>]*><svg [^>]*aria-hidden="true"[^>]*><use href="(?:\.\.\/)?assets\/icons\.svg#([^"]+)"><\/use><\/svg>([^<]+)<\/a>/g)];
  assert.deepEqual(menuLinks.map(link => link.slice(1)), [
    [prefix + '#disciplines', 'training-styles', 'The Training'],
    [prefix + '#training', 'coaching-options', 'How It Works'],
    [prefix + '#coach', 'person-one', 'Meet Dave'],
    [prefix + '#testimonials', 'client-reviews', 'Reviews'],
    [prefix + '#location', 'pin', 'Location'],
    [prefix + 'about/', 'open-book', 'About']
  ], name + ': section links and navigation icons');
  assert(header.includes('<div class="header-actions">' + menuLinks.at(-1)[0]),
    name + ': About uses the same open-book icon in the header and phone menu');
  assert.equal((header.match(/\bdata-enquiry\b/g) || []).length, 1, name + ': one shared header enquiry');
  for (const helper of ['panel-transition', 'photo-transition']) {
    const src = 'src="' + prefix + 'assets/' + helper + '.js" defer';
    assert(header.includes(src) && header.indexOf(src) < header.indexOf('src="' + prefix + 'app.js"'), name + ': ' + helper + ' loads before the viewers');
  }
  assert.equal(ids.length, new Set(ids).size, name + ': duplicate IDs');
  assert.equal((source.match(/<h1\b/g) || []).length, 1, name + ': exactly one h1');
  assert.match(source, /lang="en-AU"/);
  for (const match of source.matchAll(/aria-(?:controls|labelledby)="([^"]+)"/g)) {
    for (const id of match[1].split(' ')) assert(ids.includes(id), name + ': missing ARIA target ' + id);
  }
  for (const match of source.matchAll(/<img\b[^>]+>/g)) {
    assert.match(match[0], /\balt=/);
    if (!match[0].includes('lightbox-image')) {
      assert.match(match[0], /\bwidth="\d+"/);
      assert.match(match[0], /\bheight="\d+"/);
    }
  }
  const socialImage = source.match(/property="og:image" content="https:\/\/www\.shmv\.com\.au\/([^"]+)"/)?.[1];
  assert(socialImage && source.includes('property="og:image:alt"'));
  await access(path.join(root, socialImage));
  const canonical = source.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
  assert(canonical && sitemap.includes('<loc>' + canonical + '</loc>'), name + ': canonical URL missing from sitemap');
  const graph = JSON.parse(source.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph'];
  const page = graph.find(node => node.url === canonical && ['WebPage', 'AboutPage'].includes(node['@type']));
  assert(page, name + ': structured page URL must match canonical');
  for (const ref of page.mainEntity) assert(graph.some(node => node['@id'] === ref['@id']), name + ': missing main entity');
  const services = graph.filter(node => node['@type'] === 'Service');
  assert.equal(services.length, name === 'index.html' ? 3 : 0, name + ': coaching formats belong on the homepage');
  if (services.length) {
    assert.deepEqual(services.map(s => s.name), ['Semi-Private Training', 'Private Training', 'Custom Training Program']);
    assert.deepEqual(page.mainEntity.map(s => s['@id']), services.map(s => s['@id']));
  }
  assert.doesNotMatch(source, /two ways(?:<br>| )to train|both coaching formats|both options include|everfit|membership|pricing|training cost|current rates|payment structures/i);
  for (const service of services) {
    const fragment = new URL(service.url).hash.slice(1);
    const article = source.match(/<article\b[^>]*>[\s\S]*?<\/article>/g).find(item => item.includes('id="' + fragment + '"'));
    assert.equal(service.url, canonical + '#' + fragment);
    const programs = fragment === 'independent-programming';
    const heading = programs ? 'Training Programs' : service.name;
    const ratio = { private: '1:1', 'semi-private': '2:1' }[fragment];
    const title = programs ? '<h3 id="independent-title">' + heading + '</h3>'
      : '<h4 id="' + fragment + '-title">' + heading + ' <span>' + ratio + '</span></h4>';
    assert(article?.includes(title), name + ': service must match card at #' + fragment);
    assert(source.includes('name="format" value="' + heading + '"'), 'Missing enquiry option for ' + service.name);
    assert.equal((article.match(/data-enquiry/g) || []).length, 1, 'One enquiry action per category');
    if (programs) {
      assert.match(article, /Available anywhere/);
      assert.match(article, /data-enquiry data-format="Training Programs"/);
      assert.equal((article.match(/<li>/g) || []).length, 4);
    } else {
      assert.match(article, /id="personal-training"[\s\S]*Preston, Melbourne/);
      assert.match(article, /data-enquiry data-personal-training/);
      assert.doesNotMatch(article, /data-format=/);
    }
    assert.equal(service.provider['@id'], page.publisher['@id']);
    if (service.name === 'Custom Training Program') {
      assert(!service.availableChannel?.serviceLocation, 'Independent programs are not venue-only');
      continue;
    }
    const venue = graph.find(node => node['@id'] === service.availableChannel.serviceLocation['@id']);
    assert(venue?.address && source.includes(venue.address.streetAddress + ', ' + venue.address.addressLocality), name + ': venue address must match visible copy');
  }
  assert(!source.includes('theyogaschool.com.au'));
  assert(!source.includes('82 Grafton') && !source.includes('Cairns QLD 4870'));
  for (const form of source.matchAll(/<form\b[^>]+>/g)) {
    assert.match(form[0], /action="https:\/\/api\.web3forms\.com\/submit"/);
    assert.match(form[0], /method="POST"/);
  }
  assert(!source.includes('davdam@') && !source.includes('0432 326'), 'Resume contact details are not public website copy');
  assert(!/\bgroups?\b/i.test(source), name + ': obsolete service wording, including alt text and metadata');
  assert.match(source, /semi-private training/i, name + ': semi-private offer must be present');
  assert.match(source, /Semi-Private Training<\/strong>Two clients\. One coach\./, name + ': semi-private capacity must be explicit');
}
for (const sheet of stylesheets) {
  for (const match of sheet.source.matchAll(/url\('([^']+)'\)/g)) await access(path.resolve(root, path.dirname(sheet.name), match[1]));
  if (sheet.name !== 'assets/typography.css') assert(!/(?:[;{])\s*(?:font(?:-[a-z-]+)?|line-height|letter-spacing|text-wrap|text-transform)\s*:/i.test(sheet.source), 'Type styling belongs in assets/typography.css');
  if (sheet.name !== 'assets/spacing.css') {
    assert(!/--(?:eyebrow-gap|paragraph-gap|heading-gap|subheading-gap|card-heading-gap|section-space|panel-gap)\s*:/.test(sheet.source), sheet.name + ': set shared spacing in assets/spacing.css');
  }
}
for (const [name, source] of pages) {
  const prefix = name === 'index.html' ? '' : '../';
  for (const file of ['spacing', 'typography']) {
    assert.equal(source.split('href="' + prefix + 'assets/' + file + '.css"').length, 2, name + ': load the shared ' + file + ' stylesheet once');
  }
}
assert.match(css, /prefers-reduced-motion/);
assert(!/Lora|Georgia|serif|italic|cursive/i.test(css.replaceAll('sans-serif', 'sans').replaceAll('Sans-serif', 'sans')), 'Sans-serif styling only');
assert(!html.includes('id="history"') && !html.includes('id="gallery"'), 'Full story and archive belong on About');
assert(pages.get('about/index.html').includes('id="gallery"'));
assert(!pages.get('about/index.html').includes('about-section-nav'));
for (const phrase of ['Strength &amp; Fitness', 'Gymnastics &amp; Calisthenics', 'Handbalancing', 'Mobility &amp; Flexibility', 'Movement &amp; Coordination', 'Joint Strength &amp; Prehab']) assert(html.includes(phrase), 'Missing training area: ' + phrase);
assert.match(html, /twelve years/i);
assert.match(html, /"foundingDate":\s*"2014"/);
assert(html.includes('data-coaching-since="2010"'));
for (const source of pages.values()) {
  const footer = source.match(/<footer\b[\s\S]*?<\/footer>/)?.[0];
  assert(footer?.includes('id="copyright-year"') && footer.includes('href="#top"'));
  assert.doesNotMatch(footer, /Established 2014|Coaching since 2010|href="[^"]*#contact"/i);
}
const categories = html.split('class="training-offers"')[1].split('<dialog')[0];
assert.equal((categories.match(/<article\b/g) || []).length, 2, 'Two coaching categories');
assert.match(categories, /id="personal-training"[\s\S]*id="private"[\s\S]*id="semi-private"[\s\S]*<\/article>\s*<article [^>]*id="independent-programming"/);
assert.match(html, /<dialog class="session-format" id="semi-private-sessions"[^>]*>[\s\S]*?class="session-flow"[\s\S]*?<\/dialog>/);
for (const id of ['experience', 'approach', 'training', 'disciplines', 'coach', 'testimonials', 'location', 'questions', 'contact']) assert(pageIDs.get('index.html').includes(id));
assert(!html.includes('class="focus-item"'), 'All disciplines must be visible without expanding accordions');
assert.match(html.replace(/<[^>]*>/g, ''), /Personal Training in Preston\s*I run my private and semi-private sessions at Awake Gym \+ Wellness/);
assert(html.includes('<address>458–462 High Street, Preston, VIC 3072</address>'));
const escape = value => value.replaceAll('&', '&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#x27;');
const testimonials = JSON.parse(await readFile(path.join(root, 'content/testimonials.json'), 'utf8'));
if (!testimonials.length) assert.match(html, /id="testimonials"[^>]* hidden/);
else {
  assert(html.includes('src="assets/reviews.js" defer'));
  assert(html.includes('assets/icons.svg#client-reviews') && html.includes('</svg>Client reviews</p>'));
  assert.doesNotMatch(html, /featured reviews from Shoshin/);
  assert.match(html, /id="testimonials-title">Real people\. <span>Real progress\.<\/span><\/h2>\s*<\/header>/);
  assert.match(html, /<div class="review-controls" hidden>[\s\S]*?<\/button>\s*<\/div>\s*<p class="review-context type-small"><span class="review-context-full">Experiences shared by members of Shoshin Movement's former Cairns studios\.<\/span><span class="review-context-compact">Reviews from our former Cairns studios\.<\/span><\/p>/);
  assert.doesNotMatch(html, /featured-review|review-spotlight|review-autoplay|data-spotlight/);
  assert(html.includes('aria-controls="testimonials-track"'));
  assert.doesNotMatch(html, /featured client reviews|review-progress-label/);
  const chips = [...html.matchAll(/name="review-topic" value="([^"]+)"[^>]*><span>([^<]+) <small aria-hidden="true">(\d+)<\/small>/g)];
  const labels = {
    "all": "All reviews",
    "expertise": "Coaching",
    "strength": "Strength & fitness",
    "mobility": "Mobility & flexibility",
    "skills": "Skills",
    "beginners": "Beginners",
    "community": "Community"
  };
  assert.deepEqual(chips.map(([,key]) => key), Object.keys(labels));
  const picker = html.match(/<select aria-label="Filter reviews by topic"[^>]*>(.*?)<\/select>/)?.[1];
  assert.equal(picker, chips.map(([,key,label]) => '<option value="' + key + '">' + label + '</option>').join(''));
  for (const [,key,label,count] of chips) {
    assert.equal(label, escape(labels[key]));
    const eligible = testimonials.filter(review => key === 'all' || review.topics.includes(key));
    assert.equal(+count, eligible.length);
    assert(eligible.length > 0);
  }
  const cards = html.match(/<article class="review-card"[\s\S]*?<\/article>/g) || [];
  assert.equal(cards.length, testimonials.length);
  cards.forEach((card,i) => {
    const item = testimonials[i];
    assert.equal(card.includes('<details class="review-more"'), Boolean(item.passage));
    if (item.passage) assert(item.passage.includes(item.quote) && card.replaceAll('\r\n', '\n').includes(escape(item.passage)));
    assert(card.includes('data-topics="' + item.topics.join(' ') + '"'));
    assert(card.includes(escape(item.displayName ?? item.author)) && card.includes(escape(item.quote)));
    assert(card.includes('alt="' + item.platform + '"') && card.includes('href="' + escape(item.sourceURL) + '"'));
    if (item.date) assert(card.includes('datetime="' + item.date + '"'));
    const recommendation = item.platform === 'Facebook' && item.rating === null && item.recommended === true;
    assert(item.rating === 5 || recommendation);
    assert.equal((card.match(/★/g) || []).length, 5);
    assert.equal(card.includes('aria-label="5 out of 5 stars"'), item.rating === 5);
    assert.equal(card.includes('aria-label="Facebook recommendation"'), recommendation);
    assert(!card.includes('review-recommendation') && !card.includes('<sup>'));
  });
}

const approach = html.match(/<section [^>]*id="approach"[^>]*>[\s\S]*?<\/section>/)?.[0];
assert(approach?.includes('id="approach-title"'), 'Introduction needs a heading');
assert(html.includes('href="#approach">Explore training'), 'Hero leads to the introduction');
const geometry = html.match(/<g id="balance-trace">([\s\S]*?)<\/g>/)?.[1];
assert.equal((geometry?.match(/<path pathLength="1"/g) || []).length, 3, 'Three shared Shoshin paths');
const satin = html.indexOf('src="assets/satin-surface.js" defer');
assert(satin >= 0 && ['wall-light', 'contact-light'].every(script =>
  html.indexOf('src="assets/' + script + '.js" defer') > satin), 'Load the shared surface before both lighting controllers');
assert(html.includes('preserveAspectRatio="xMidYMid slice"'));
assert.match(html, /<g mask="url\(#balance-face\)"[^>]*>\s*<g class="wall-still">[\s\S]+?<\/g>\s*<foreignObject class="wall-surface"/, 'The still and moving wall artwork use the same logo mask');
assert.match(html, /<g clip-path="url\(#balance-space\)">\s*<g class="balance-sweep">/, 'Keep all hero lighting inside the stationary silhouette');
const approachPhotos = [...approach.matchAll(/<img data-photo-slot="approach-[^"]+"[^>]*>/g)].map(match => match[0]);
const lanes = approach.split('class="approach-strip"').slice(1);
assert.equal(lanes.length, 2);
for (const lane of lanes) {
  const count = (lane.match(/class="approach-frame"/g) || []).length;
  assert(count >= 6, 'At least six photographs per lane');
}
const frames = [...approach.matchAll(/class="approach-frame" href="([^"]+)"/g)].map(match => match[1]);
assert.equal(new Set(frames).size, approachPhotos.length);
assert(approach.includes('id="story"') && !html.includes('class="section origin-feature'), 'Old story links reach the combined introduction');
assert(approach.includes('href="about/">Discover the Shoshin story'));
assert(approach.includes('former Cairns studios') && approach.includes('Preston, Melbourne'));
assert(frames[0].endsWith('/smv-092.webp') && frames.includes('assets/images/archive/grafton-st/smv-158.webp'), 'Holly opens the introduction and the juggling photograph is included');
assert(frames.every(src => manifest.some(photo => photo.src === src)));
assert(approach.includes('data-playback') && approach.includes('<dialog class="approach-viewer"'));
assert(html.includes('src="assets/approach.js"') && html.includes('href="assets/approach.css"'));
for (const photo of approachPhotos) {
  assert(photo.includes('loading="lazy"') && photo.includes('srcset=') && / alt="[^"]+"/.test(photo), 'Introduction image needs responsive sources and alt text');
}

const faq = html.match(/<section\b[^>]*id="questions"[^>]*>[\s\S]*?<\/section>/)?.[0] || '';
const faqLists = faq.split(/<div\b[^>]*class="[^"]*\bpractical-faq-list\b[^"]*"[^>]*>/).slice(1);
assert.deepEqual(faqLists.map(list => (list.match(/<details\b/g) || []).length), [5, 4], 'Five introductory questions and four practical questions');
const faqQuestions = [...faq.matchAll(/<details\b[^>]*>\s*<summary\b[^>]*>(.*?)<\/summary>/gs)]
  .map(([, text]) => text.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim());
assert.equal(faqQuestions.length, 9, 'Each FAQ needs a native summary');
assert.equal(faqQuestions[0], 'Do I need any training experience?');
assert.equal(new Set(faqQuestions).size, faqQuestions.length, 'FAQ questions must be unique');
const faqLinks = [...faq.matchAll(/<a\b([^>]*\bdata-enquiry\b[^>]*)>(.*?)<\/a>/gs)];
const experienceFAQ = faqLists[0].split('</details>')[0];
assert(experienceFAQ.includes('returning to training after an injury') && !experienceFAQ.includes('<a '), 'Keep the injury reference in plain text');
assert(faqLinks.some(([, , text]) => text.includes('Ask me directly')), 'Preserve the direct FAQ enquiry');

for (const question of ['How does Semi-Private Training work?', 'Will we both follow the same program?',
  'Do I need an initial assessment?', 'How often should I train?', 'Will I receive my own training program?',
  'Can I train independently between coached sessions?', 'Do I need to join Awake Gym?', 'What happens after I enquire?']) {
  assert(faqQuestions.includes(question), 'Missing FAQ: ' + question);
}
assert.match(faq, /Both Private Training and Semi-Private Training begin with an individual assessment/);
assert.match(faq, /don’t need to join the gym/);
const onboarding = html.match(/<section class="coaching-start"[\s\S]*?<\/section>/)?.[0] || '';
assert.match(onboarding, /individual assessment[\s\S]*questionnaire/i);
assert.match(onboarding, /href="#contact" data-enquiry/);
assert.doesNotMatch(onboarding, /data-format=/, 'Getting started must leave the coaching format open');
assert.match(html, /Your personalised training program, wherever you train\.[\s\S]*?Included with all coaching options\./);
assert.deepEqual(trainingCards.map(card => card.match(/<h3 id="style-([^"]+)"/)[1]),
  ['strength', 'mobility', 'gymnastics', 'handstands', 'movement', 'prehab']);
for (const [sequence, stages] of [['session-flow', ['Prepare','Learn','Strengthen','Mobilise']],
                                ['coaching-steps', ['Connect','Assess','Personalise','Progress']]]) {
  const list = html.split('class="' + sequence + '"')[1].split('</ol>')[0];
  const headings = [...list.matchAll(/<h4><span>(\d+)<\/span> (.*?)<\/h4>/g)];
  assert.deepEqual(headings.map(([, number, title]) => [Number(number), title]), stages.map((title, i) => [i + 1, title]));
}
assert.deepEqual(testimonials.slice(0, 5).map(review => review.author),
  ['Jo Sanderson','Joe Napoli','Annina Strengell','Annika Klein','Elise Turtles']);
const flow = ['experience', 'approach', 'disciplines', 'starting-title', 'training', 'semi-private-sessions', 'getting-started', 'coach', 'testimonials', 'location', 'questions', 'contact'];
for (let i = 1; i < flow.length; i++) assert(html.indexOf('id="' + flow[i - 1] + '"') < html.indexOf('id="' + flow[i] + '"'), 'Homepage reading order: ' + flow[i]);
for (const source of pages.values()) {
  assert.match(source, /data-coaching-since="2010"/);
  assert.match(source, /one-arm handstand/);
  if (source === html) {
    assert.match(approach, /Founded in Cairns in 2014/);
    const bio = source.match(/<section [^>]*id="coach"[^>]*>([\s\S]*?)<\/section>/)?.[1] || "";
    assert.equal((bio.match(/<p>/g) || []).length, 3, 'Three body paragraphs in the homepage bio');
    assert.match(bio, /helping people progress at their own level/);
    assert.match(bio, /Founder of Shoshin Movement · <span data-coaching-since="2010">\d+<\/span>\+ years of coaching/);
    assert.match(approach, /twelve years\b[^.<]*\bthree studios/i);
  } else {
    assert.match(source, /I founded Shoshin Movement in 2014/);
    assert.match(source, /<span>Twelve years<\/span>\s*<span>Three studios<\/span>/);
  }
  assert(!/info@shmv\.com\.au|mailto:|Launching(?: in)? 2027/i.test(source));
}
const homeImages = JSON.parse(await readFile(path.join(root, 'content/home-images.json'), 'utf8'));
for (const [slot, image] of Object.entries(homeImages)) {
  await access(path.join(root, image.src));
  assert(html.includes('data-photo-slot="' + slot + '"'), 'Editable homepage photograph: ' + slot);
}
// The hero uses a separate wide export. Dave’s portrait is shared directly between the two pages.
const galleryAssets = new Set(manifest.flatMap(photo => [photo.src, photo.thumbnail]));
assert(manifest.some(photo => photo.id === homeImages.hero.galleryId), 'Hero missing from studio galleries');
galleryAssets.add(homeImages.hero.src);
const { programsPortrait } = JSON.parse(await readFile(path.join(root, 'content/sources.json'), 'utf8'));
// The shared enquiry dialog uses the Programs portrait.
galleryAssets.add('assets/' + programsPortrait.thumbnail);
const profile = pages.get('about/index.html').match(/<section [^>]*id="dave"[^>]*>([\s\S]*?)<\/section>/)[1];
assert.equal((profile.match(/<img\b/g) || []).length, 3);
const bioPhotos = [...profile.matchAll(/<p><a href="([^"]+)" data-photo="([^"]+)"[^>]*>\s*<img src="\1"[^>]*>\s*<\/a>\s*([^.,<]+)/g)];
assert.deepEqual(bioPhotos.map(([, , id, intro]) => [id, intro]), [
  ['dave-squat', 'I loved Olympic weightlifting'],
  ['dave-handstand', 'I still consider myself a student']
]);
assert(!profile.includes('profile-photo') && !profile.includes('gallery'));
const portrait = profile.match(/<figure class="profile-image"><img [^>]+><\/figure>/)[0];
assert(portrait.includes('src="../' + homeImages.coach.src + '"'), 'Home and About portraits must match');
for (const [variant] of portrait.matchAll(/assets\/images\/coaching\/[\w.-]+/g)) galleryAssets.add(variant);
for (const [, src] of html.matchAll(/<img\b[^>]*\bsrc="(assets\/images\/(?:archive|coaching)\/[^"]+)"/g)) {
  assert(galleryAssets.has(src), 'Homepage photo missing from About galleries: ' + src);
}

assert(!html.includes('data-booking='), 'Only the enquiry flow should be present');
const semiPrivate = categories.match(/<section [^>]*id="semi-private"[^>]*>([\s\S]*?)<\/section>/)[1];
assert.match(semiPrivate, /sessions for two/);
assert.match(semiPrivate, /href="#semi-private-sessions" aria-haspopup="dialog">How it works/);
const semiDiagram = semiPrivate.match(/<svg[^>]*class="ratio-map"[^>]*>[\s\S]*?<\/svg>/)[0];
assert.equal((semiDiagram.match(/<circle cx=/g) || []).length, 2);
assert.equal((semiDiagram.match(/<circle class="coach-dot"/g) || []).length, 1);
for (const [name, source] of pages) {
  const enquiryDiagram = source.match(/value="Semi-Private Training">\s*<span>(<svg[\s\S]*?<\/svg>)/)?.[1];
  assert.equal(enquiryDiagram?.replace(/\r/g, ''), semiDiagram.replace(/\r/g, ''), name + ': match the enquiry diagram to the coaching card');
  assert.doesNotMatch(source, /up to (?:three|3) (?:people|clients)/i);
}
for (const area of JSON.parse(await readFile(path.join(root, 'content/training.json'), 'utf8'))) {
  await access(path.join(root, area.src));
  assert(html.includes('data-discipline="' + area.id + '"'), 'Enquiry choice for ' + area.id);
  assert(pageIDs.get('index.html').includes(area.anchor), 'Missing discipline destination: ' + area.anchor);
  assert(html.includes('id="style-' + area.id + '"'), 'Each informational training card has a labelled heading');
}
assert(!html.includes('data-goal=') && !html.includes('Choose this style') && !html.includes('training-style-label'), 'Training styles are informational');
for (const phrase of ['Certificate III &amp; IV in Fitness', 'ASCA', 'AWF', 'Powerlifting Australia', 'Functional Movement Screen']) assert(pages.get('about/index.html').includes(phrase));
assert(Array.isArray(manifest));
for (const photo of manifest) {
  assert(typeof photo.id === 'string' && photo.id.trim() && typeof photo.alt === 'string' && photo.alt.trim(), 'Photo IDs and alt text must be nonempty strings');
  assert(Number.isInteger(photo.width) && photo.width > 0 && Number.isInteger(photo.height) && photo.height > 0, 'Photo dimensions must be positive integers');
  assert(/^assets\/images\/[a-zA-Z0-9_./-]+\.(?:jpe?g|png|webp|avif)$/i.test(photo.src) && !photo.src.includes('..'), 'Use a local image path');
  assert(!photo.caption || typeof photo.caption === 'string', 'Captions must be text');
  assert(!photo.album || typeof photo.album === 'string', 'Albums must be text');
  await access(path.join(root, photo.src));
  if (photo.thumbnail) await access(path.join(root, photo.thumbnail));
}
const sprite = await readFile(path.join(root, 'assets/icons.svg'), 'utf8');
for (const page of pages.values()) {
  for (const [, icon] of page.matchAll(/assets\/icons\.svg#([\w-]+)/g)) {
    assert(sprite.includes('id="' + icon + '"'), 'Missing interface icon: ' + icon);
  }
}
assert.equal(manifest.length, new Set(manifest.map(photo => photo.id)).size, 'Duplicate photo IDs');

class Element {
  constructor(tag = 'div') {
    this.tagName = tag;
    this.children = [];
    this.attributes = new Map();
    this.events = new Map();
    this.hidden = false;
    this.textContent = '';
    this.style = {};
    const classes = new Set();
    this.classList = {
      add: value => classes.add(value), remove: value => classes.delete(value), contains: value => classes.has(value),
      toggle: (value, force) => force === true ? classes.add(value) : force === false ? classes.delete(value) : classes.has(value) ? classes.delete(value) : classes.add(value)
    };
  }
  setAttribute(name, value) { this.attributes.set(name, value); }
  getAttribute(name) { return this.attributes.get(name); }
  get href() { return this.getAttribute('href'); }
  after(node) { this.nextElementSibling = node; }
  contains(node) { return this.children.includes(node); }
  setPointerCapture() {}
  scrollTo() {}
  removeAttribute(name) { this.attributes.delete(name); if (name === 'src') delete this.src; }
  addEventListener(name, callback) { if (!this.events.has(name)) this.events.set(name, []); this.events.get(name).push(callback); }
  fire(name, detail = {}) { for (const callback of this.events.get(name) || []) callback({ target: this, preventDefault() {}, ...detail }); }
  append(...elements) { for (const element of elements) { if (element.tagName === 'fragment') this.children.push(...element.children); else this.children.push(element); } }
  replaceChildren(...elements) { this.children = []; this.append(...elements); }
  querySelectorAll(selector) { return this.children.flatMap(child => [...(child.tagName === selector ? [child] : []), ...child.querySelectorAll(selector)]); }
  querySelector(selector) { return this.selectors?.[selector] || this.querySelectorAll(selector)[0]; }
  focus() { this.focused = true; }
  showModal() { this.open = true; }
  close() { this.open = false; this.fire('close'); }
  getBoundingClientRect() { return { left: 10, right: 100, top: 10, bottom: 100 }; }
  closest() { return null; }
}

async function boot(sizes = [], nativeDialog = true, year = new Date().getFullYear()) {
  const keys = ['.site-header', '.reading-progress', '.menu-toggle', '#main-navigation', '#copyright-year', '.lightbox', '#lightbox-title', '#lightbox-image', '#lightbox-count', '.lightbox-prev', '.lightbox-next', '.lightbox-close'];
  const nodes = Object.fromEntries(keys.map(key => [key, new Element()]));
  nodes['.menu-toggle'].setAttribute('aria-expanded', 'false');
  nodes['.lightbox'].selectors = { '.lightbox-close': nodes['.lightbox-close'] };
  if (!nativeDialog) nodes['.lightbox'].showModal = undefined;
  const collections = sizes.map((size, album) => {
    const collection = new Element();
    collection.dataset = { title: 'Studio ' + album };
    const more = new Element('button');
    more.hidden = true;
    const status = new Element();
    const figures = Array.from({ length: size }, (_, i) => {
      const figure = new Element('figure'), link = new Element('a'), img = new Element('img');
      link.setAttribute('href', `assets/images/studio-${album}-${i}.webp`);
      img.src = `assets/images/studio-${album}-${i}-thumb.webp`;
      img.setAttribute('src', img.src);
      img.setAttribute('width', '640');
      link.dataset = { fullWidth: '1080' };
      img.alt = `Studio ${album} photograph ${i}`;
      link.append(img); figure.append(link);
      return figure;
    });
    collection.selectors = { '.collection-more': more, '.collection-count': status };
    collection.querySelectorAll = selector => selector === 'a[data-photo]' ? figures.map(figure => figure.querySelector('a')) : [];
    collection.figures = figures;
    return collection;
  });
  const document = new Element('document');
  document.createElement = tag => new Element(tag);
  document.body = new Element('body');
  document.documentElement = { scrollHeight: 2200 };
  const experience = new Element('span');
  experience.dataset = { coachingSince: '2010' };
  document.querySelector = key => nodes[key];
  document.querySelectorAll = selector => selector === '.studio-collection, .founder-training' ? collections : selector === '[data-coaching-since]' ? [experience] : [];
  class TestDate extends Date { getFullYear() { return year; } }
  let scroll;
  const context = vm.createContext({ document, window: {
    scrollY: 600, innerHeight: 1000,
    addEventListener(type, listener) { if (type === 'scroll') scroll = listener; },
    requestAnimationFrame: callback => callback(), matchMedia: () => ({ matches: true, addEventListener() {} })
  }, Date: TestDate, Set });
  new vm.Script(script).runInContext(context);
  assert(nodes['.site-header'].classList.contains('compact'), 'Shared header compacts after scrolling');
  assert.equal(nodes['.reading-progress'].style.transform, 'scaleX(0.5)');
  for (const [y, compact] of [[60, true], [0, false], [60, false], [600, true]]) {
    context.window.scrollY = y;
    scroll();
    assert.equal(nodes['.site-header'].classList.contains('compact'), compact, 'Header stays stable near its switch point');
  }
  return { nodes, document, collections, experience };
}

for (const year of [2026, 2027, 2035]) {
  const result = await boot([], true, year);
  assert.equal(result.experience.textContent, String(year - 2010), 'Coaching experience advances with the calendar year');
  assert.equal(result.nodes['#copyright-year'].textContent, String(year));
}

let { nodes, document } = await boot();
assert.equal(nodes['.menu-toggle'].hidden, false, 'Home navigation works without gallery DOM');
nodes['.menu-toggle'].fire('click');
assert.equal(nodes['.menu-toggle'].getAttribute('aria-expanded'), 'true');
assert(nodes['#main-navigation'].classList.contains('is-open'));
document.fire('keydown', { key: 'Escape' });
assert.equal(nodes['.menu-toggle'].getAttribute('aria-expanded'), 'false');
assert(nodes['.menu-toggle'].focused);

const { albums } = JSON.parse(await readFile(path.join(root, 'content/studio-selection.json'), 'utf8'));
assert.deepEqual(albums.map(album => album.key), ['fusion', 'mcleod', 'grafton']);
const studioSizes = albums.map(album => album.photos.length);
const [fusion, mcleod, grafton] = studioSizes;
const result = await boot(studioSizes);
({ nodes, document } = result);
const [first, second, third] = result.collections;
for (const collection of [first, second, third]) {
  assert(!collection.querySelector('.collection-more').hidden);
  assert.equal(collection.querySelector('.collection-count').textContent, `${collection.figures.length} photos`);
  assert.equal(collection.querySelector('.collection-more').getAttribute('aria-label'),
    `View full gallery, ${collection.figures.length} photos from ${collection.dataset.title}`);
  for (const tile of collection.querySelectorAll('a[data-photo]')) {
    assert.equal(tile.getAttribute('aria-haspopup'), 'dialog');
  }
}
const firstTile = first.figures[0].querySelector('a');
const opener = first.querySelector('.collection-more');
opener.fire('click');
assert(nodes['.lightbox'].open);
assert(document.body.classList.contains('modal-open'));
const strip = nodes['.lightbox-prev'].nextElementSibling;
assert.equal(strip.children.length, fusion);
assert.equal(strip.children[0].querySelector('img').src, firstTile.querySelector('img').src);
assert.equal(nodes['#lightbox-image'].src, firstTile.href);
assert.equal(nodes['#lightbox-image'].srcset, firstTile.querySelector('img').src + ' 640w, ' + firstTile.href + ' 1080w');
assert.equal(nodes['#lightbox-title'].textContent, 'Studio 0');
assert.equal(nodes['#lightbox-count'].textContent, `1 of ${fusion}`);
assert(nodes['.lightbox-prev'].disabled);
const swipe = (dx, dy) => {
  const image = nodes['#lightbox-image'];
  image.fire('touchstart', { touches: [{ clientX: 140, clientY: 120 }] });
  image.fire('touchend', { touches: [], changedTouches: [{ clientX: 140 + dx, clientY: 120 + dy }] });
};
swipe(-75, 110);
assert.equal(nodes['#lightbox-count'].textContent, `1 of ${fusion}`, 'Vertical scrolling must not change images');
swipe(-90, 10);
assert.equal(nodes['#lightbox-count'].textContent, `2 of ${fusion}`);
swipe(95, -10);
assert.equal(nodes['#lightbox-count'].textContent, `1 of ${fusion}`);
nodes['.lightbox-next'].fire('click');
assert.equal(nodes['#lightbox-image'].alt, 'Studio 0 photograph 1');
nodes['.lightbox'].fire('keydown', { key: 'ArrowLeft' });
assert.equal(nodes['#lightbox-image'].alt, 'Studio 0 photograph 0');
nodes['#lightbox-image'].fire('pointerdown', { button: 0, pointerType: 'mouse', pointerId: 1, isPrimary: true, clientX: 160, clientY: 30 });
nodes['#lightbox-image'].fire('pointerup', { pointerId: 1, clientX: 60, clientY: 31 });
assert.equal(nodes['#lightbox-image'].alt, 'Studio 0 photograph 1');
strip.children[8].fire('click');
assert.equal(nodes['#lightbox-image'].alt, 'Studio 0 photograph 8');
assert.equal(strip.children[8].getAttribute('aria-current'), 'true');
assert.deepEqual(strip.children.filter(node => node.tabIndex === 0), [strip.children[8]]);
nodes['.lightbox'].fire('keydown', { key: 'End' });
assert.equal(nodes['#lightbox-count'].textContent, `${fusion} of ${fusion}`);
assert.equal(nodes['#lightbox-image'].src, first.figures.at(-1).querySelector('a').href);
assert.equal(strip.children.at(-1).getAttribute('aria-current'), 'true');
assert(nodes['.lightbox-next'].disabled);
nodes['.lightbox'].fire('keydown', { key: 'Home' });
assert.equal(nodes['#lightbox-count'].textContent, `1 of ${fusion}`);
nodes['.lightbox-close'].fire('click');
assert(!nodes['.lightbox'].open);
assert.equal(strip.children.length, 0);
assert(!document.body.classList.contains('modal-open'));
assert.equal(nodes['#lightbox-image'].src, undefined);
assert(opener.focused);
firstTile.fire('click', { ctrlKey: true, preventDefault: () => assert.fail('Modified click was intercepted') });
assert(!nodes['.lightbox'].open, 'Modified image clicks retain native browser behaviour');
const preview = second.figures[2].querySelector('a');
preview.fire('click');
assert.equal(nodes['#lightbox-count'].textContent, `3 of ${mcleod}`, 'Lightbox scope changes with studio');
assert.equal(nodes['#lightbox-image'].src, preview.href);
for (let i = 0; i <= mcleod; i++) nodes['.lightbox-next'].fire('click');
assert.equal(nodes['#lightbox-count'].textContent, `${mcleod} of ${mcleod}`);
assert(nodes['.lightbox-next'].disabled);
assert.equal(nodes['#lightbox-image'].src, second.figures.at(-1).querySelector('a').href);
nodes['.lightbox'].close();
assert(preview.focused);
const thirdOpener = third.figures[0].querySelector('a');
thirdOpener.fire('click');
assert.equal(nodes['#lightbox-image'].src, thirdOpener.href);
assert.equal(nodes['#lightbox-count'].textContent, `1 of ${grafton}`);
nodes['.lightbox'].close();
assert(thirdOpener.focused);
const fallback = await boot([fusion], false);
for (const link of fallback.collections[0].querySelectorAll('a[data-photo]')) {
  assert(!link.getAttribute('aria-haspopup'));
  link.fire('click', { preventDefault: () => assert.fail('No dialog support must leave native links available') });
}
assert(fallback.collections[0].querySelector('.collection-more').hidden);

// The readable, linked archive must exist before JavaScript runs.
const about = pages.get('about/index.html');
const venueMedia = html.match(/<figure>(<div class="venue-photo-frame">[\s\S]*?)<\/figure>/)?.[1];
assert(venueMedia?.includes('venue-logo-link') && venueMedia.includes('src="' + homeImages.location.src + '"'));
assert(venueMedia.includes('<img data-photo-slot="location"'));
assert(!/<video\b|\.mp4\b/.test(html + about), 'The venue tour is on hold');
const aboutVenue = venueMedia.replaceAll(/(?<=[" ])assets\//g, '../assets/');
assert(about.includes(`<figure class="melbourne-photo">${aboutVenue}</figure>`), 'Reuse the homepage venue media in the Melbourne chapter');
assert.equal((about.match(/data-photo="smv-/g) || []).length, manifest.length);
assert.deepEqual(manifest.map(({ album, id, alt }) => [album, id, alt]),
  albums.flatMap(({ key, photos }) => photos.map(([id, alt]) => [key, 'smv-' + id, alt])),
  'The archive must match the selected studios, photograph order and descriptions');
const galleries = [...about.matchAll(/<section\b[^>]*data-album="([^"]+)"[^>]*>([\s\S]*?)<\/section>/g)];
assert.deepEqual(galleries.map(match => match[1]), albums.map(album => album.key));
for (const [, album, collection] of galleries) {
  const photos = manifest.filter(photo => photo.album === album);
  assert(collection.includes(`<span class="collection-count">${photos.length} photos</span>`), 'Incorrect photo count for ' + album);
  const grid = collection.match(/<div class="studio-gallery">([\s\S]*?)<\/div>/)?.[1];
  assert(grid, 'Missing photo grid for ' + album);
  const { highlights } = albums.find(item => item.key === album);
  const leads = [...collection.matchAll(/<figure class="studio-highlight">([\s\S]*?)<\/figure>/g)];
  assert.equal(leads.length, highlights.length, 'Member achievements for ' + album);
  const featured = highlights.flatMap(highlight => highlight.ids);
  assert.equal(new Set(featured).size, featured.length);
  assert.deepEqual(photos.slice(0, featured.length).map(p => p.id), featured.map(id => 'smv-' + id));
  highlights.forEach(({ ids, name, achievement }, index) => {
    const lead = leads[index][1];
    assert.deepEqual([...lead.matchAll(/data-photo="smv-(\d+)"/g)].map(m => m[1]), ids);
    assert(lead.includes('<figcaption><strong>' + escape(name) + '</strong> ' + escape(achievement) + '</figcaption>'));
  });
  const tiles = [...collection.matchAll(/(<a [^>]*data-photo="[^"]+"[^>]*>[\s\S]*?<\/a>)/g)];
  assert.equal((grid.match(/<figure>/g) || []).length, photos.length - featured.length);
  assert.equal(tiles.length, photos.length, 'Every photograph gets one tile in ' + album);
  photos.forEach((photo, index) => {
    const tile = tiles[index][1];
    const folder = album === 'fusion' ? album : album + '-st';
    assert.equal(photo.src, 'assets/images/archive/' + folder + '/' + photo.id + '.webp');
    assert(tile.includes('data-full-width="' + photo.width + '"'));
    const medium = tile.match(/data-medium="([^"]+)"/)?.[1];
    assert.equal(medium, photo.width > 1280 ? '../' + photo.src.replace(/\.webp$/, '-1080.webp') : undefined);
    assert(tile.includes(`href="../${photo.src}" data-photo="${photo.id}"`));
    assert(tile.includes(`src="../${photo.thumbnail}"`));
    assert(tile.includes(`alt="${escape(photo.alt)}"`), 'Incorrect alt text for ' + photo.id);
  });
}
for (const id of ['beginnings', 'first-studio', 'grafton', 'next-chapter', 'dave']) assert(pageIDs.get('about/index.html').includes(id));
assert(about.indexOf('id="beginnings"') < about.indexOf('id="first-studio"'));
assert(about.indexOf('id="first-studio"') < about.indexOf('id="grafton"'));
assert(about.indexOf('id="grafton"') < about.indexOf('id="next-chapter"'));
const storyOrder = ['top','dave','philosophy-title','history-title','grafton','next-chapter','contact'];
for (const [index,id] of storyOrder.entries()) {
  assert(about.includes('id="' + id + '"'));
  if (index) assert(about.indexOf('id="' + storyOrder[index-1] + '"') < about.indexOf('id="' + id + '"'));
}
const biography = about.match(/<div class="founder-copy">([\s\S]*?)<\/div>/)[1];
assert(biography.includes('Growing up in Melbourne') && biography.includes('2010'), 'Show the opening story through the beginning of Dave’s coaching career');
assert.match(about, /<details class="about-disclosure founder-story">\s*<summary>.*Read more.*<\/summary>\s*<div class="founder-training" data-title="[^"]+">/);
const extendedBio = profile.match(/<details class="about-disclosure founder-story">([\s\S]*?)<\/details>/)[1];
const credentials = extendedBio.match(/<dl class="credential-list"[^>]*>([\s\S]*?)<\/dl>/)[1];
assert.equal((credentials.match(/<dt>/g) || []).length, 4);
assert.equal((credentials.match(/<dd>/g) || []).length, 7);
assert.match(extendedBio, /<\/dl>\s*<div class="continuing">\s*<h3>Continuing education<\/h3>\s*<p>/);
assert.doesNotMatch(about, /class="credentials"|credentials-photo|id="credentials-title"/);
assert.equal((about.match(/class="credential-list"/g) || []).length, 1);
const storyHero = about.match(/<section class="about-hero[^>]*>[\s\S]*?<\/section>/)?.[0];
assert(storyHero?.includes('class="archive-mosaic"') && !storyHero.includes('<a '), 'Static About mosaic');
assert.equal((about.match(/class="studio-highlights"/g) || []).length, albums.length);
assert.equal((about.match(/class="studio-timeline"/g) || []).length, 1);
const journey = about.match(/<nav class="studio-timeline"[^>]*>([\s\S]+?)<\/nav>/)[1];
const chapters = [...about.matchAll(/<article class="studio-chapter" id="([^"]+)"[^>]*>([\s\S]*?)<\/article>/g)];
assert.deepEqual(chapters.map(c => c[1]), ['beginnings', 'first-studio', 'grafton', 'next-chapter']);
assert.deepEqual([...journey.matchAll(/href="#([^"]+)"/g)].map(m => m[1]), chapters.map(c => c[1]));
assert.deepEqual([...journey.matchAll(/class="studio-year">([^<]+)</g)].map(m => m[1]),
  ['2014–2017', '2018–2019', '2019–2026', '2027 onwards']);
assert(chapters.slice(0,3).every(c => c[2].includes('class="studio-gallery"')));
assert.match(chapters[3][2], /independent private and semi-private coaching[\s\S]*?one-on-one coaching, training alongside another person or following a program independently[\s\S]*?individual assessment for coached sessions/);
assert.match(chapters[3][2], /<a [^>]*href="\.\.\/#contact"[^>]*data-enquiry[^>]*>Enquire now/);
assert(chapters[3][2].includes(aboutVenue) && !chapters[3][2].includes('studio-gallery'));
const graftonCopy = chapters[2][2].match(/<div class="chapter-copy">([\s\S]*?)<\/div>/)[1];
assert(graftonCopy.includes('In 2019, we moved'));
assert(graftonCopy.includes('The heart of Shoshin') && graftonCopy.includes('14 February 2026'));
assert(graftonCopy.includes('You made Shoshin what it is today.') && !about.includes('community-story'));
assert(about.includes('<h2 id="history-title">Explore our journey</h2>'));
assert(about.includes('class="chapter-progress"'));
const chapterControls = about.slice(about.indexOf('class="chapter-controls"'), about.indexOf('</section>', about.indexOf('id="next-chapter"')));
assert(about.indexOf('class="chapter-controls"') > about.indexOf(chapters[3][0]));
assert.match(chapterControls, /data-previous>[\s\S]*Previous chapter[\s\S]*data-next>\s*Next chapter/);
assert.equal((about.match(/data-photo-slot="location"/g) || []).length, 1);
assert(!about.includes('class="studio-frames"'));
assert(about.includes('class="contact-signal"') && about.includes('src="../assets/contact-light.js"'));

new vm.Script(await readFile(path.join(root, 'experience.js'), 'utf8'));
for (const [name, source] of pages) {
  const prefix = name === 'index.html' ? '' : '../';
  assert(source.includes('src="' + prefix + 'experience.js"') && source.includes('id="enquiry-form"') && source.includes('id="enquiry-title"'), name + ': missing enquiry dialog');
  const closing = source.match(/<section[^>]*id="contact"[^>]*>[\s\S]*?<\/section>/)?.[0];
  assert(closing?.includes('data-enquiry'), name + ': closing action must open the enquiry form');
}
assert(!html.includes('Prepare my email') && !html.includes('Copy enquiry text') && !html.includes('We’ll prepare an email'));
assert.match(html, /id="enquiry-name"[^>]*required/);
assert.match(html, /id="enquiry-email"[^>]*type="email"[^>]*required/);
assert(html.includes('name="botcheck"') && html.includes('name="access_key"'));
const contactConfig = JSON.parse(await readFile(path.join(root, 'content/contact.json'), 'utf8'));
assert(contactConfig.accessKey.trim() && contactConfig.programAccessKey.trim(), 'Both Web3Forms keys are required');
assert.notEqual(contactConfig.programAccessKey, contactConfig.accessKey, 'Keep program questionnaires separate from general enquiries');
assert(privacy.includes('name="subject" value="' + contactConfig.subject + '"'));
for (const [name, source] of [...pages, ['programs/index.html', program], ['privacy/index.html', privacy]]) {
  if (name !== 'privacy/index.html') assert.match(source, /<form\b[\s\S]*?href="\/privacy\/" target="_blank" rel="noopener"/);
  const key = name === 'programs/index.html' ? contactConfig.programAccessKey : contactConfig.accessKey;
  const keys = [...source.matchAll(/name="access_key" value="([^"]*)"/g)].map(match => match[1]);
  assert.deepEqual(keys, [key], name + ': unexpected Web3Forms routing');
}
const interests = JSON.parse(await readFile(path.join(root, 'content/training.json'), 'utf8')).concat(contactConfig.additionalInterests)
  .filter(item => !(contactConfig.excludedInterestIds || []).includes(item.id));
assert.equal((html.match(/data-interest-id="/g) || []).length, interests.length);
for (const interest of interests) assert(html.includes('data-interest-id="' + interest.id + '"'));
console.log(`PASS: public pages, privacy, 404, questionnaire, links, assets, ARIA, metadata, shared spacing and typography, timeline order, ${manifest.length} static gallery links and credentials.`);
console.log('PASS: mobile menu, grid and gallery entry, filmstrip, keyboard, swipe, drag, studio boundaries, focus return and native-link fallback.');
