(() => {
  'use strict';
  document.querySelectorAll('[data-review-carousel]').forEach(carousel => {
    const track = carousel.querySelector('.review-track');
    const spotlight = carousel.querySelector('.review-spotlight');
    const all = [...carousel.querySelectorAll('.review-card')].sort((a,b) => a.dataset.index - b.dataset.index);
    let lead = spotlight.querySelector('.review-card');
    const filters = carousel.querySelector('.review-filters');
    if (!filters || all.length < 2) return;
    const topics = [...filters.querySelectorAll('input[name="review-topic"]')];
    const picker = filters.querySelector('select');
    const pickerLabels = Array.from(picker.options, option => option.text);
    let cards;
    const controls = carousel.querySelector('.review-controls');
    const previous = carousel.querySelector('.review-prev');
    const next = carousel.querySelector('.review-next');
    const position = carousel.querySelector('.review-position');
    controls.hidden = false;
    filters.hidden = false;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const rail = controls.querySelector('.review-rail');
    const marker = rail.firstElementChild;
    // Native details work without scripting. Enhance longer passages with a
    // single reading dialog so opening one never moves the surrounding cards.
    const reader = carousel.querySelector('.review-reader');
    if (reader?.showModal) {
      const panel = window.shoshinPanel?.(reader);
      const dismiss = () => panel ? panel.dismiss() : reader.close();
      const body = reader.querySelector('.review-reader-body');
      const close = reader.querySelector('button');
      let opener;
      for (const card of all) {
        const more = card.querySelector('.review-more');
        if (!more) continue;
        const read = document.createElement('button');
        read.type = 'button';
        read.className = 'review-read';
        read.textContent = more.querySelector('summary').textContent;
        const name = card.querySelector('strong').textContent;
        read.setAttribute('aria-label', 'Read more from ' + name);
        read.setAttribute('aria-haspopup', 'dialog');
        read.addEventListener('click', () => {
          opener = read;
          const byline = card.querySelector('.review-card-header').cloneNode(true);
          byline.querySelector('strong').removeAttribute('id');
          const quote = document.createElement('blockquote');
          quote.textContent = '“' + more.querySelector('p').textContent + '”';
          const link = card.querySelector('a').cloneNode(true);
          body.replaceChildren(byline, quote, link);
          reader.showModal();
          document.body.classList.add('modal-open');
          reader.scrollTop = 0;
          panel?.expand(card);
          close.focus({preventScroll:true});
        });
        more.before(read);
        more.hidden = true;
      }
      close.addEventListener('click', dismiss);
      reader.addEventListener('click', event => {
        if (event.target !== reader) return;
        const box = reader.getBoundingClientRect();
        if (event.clientX < box.left || event.clientX > box.right ||
            event.clientY < box.top || event.clientY > box.bottom) dismiss();
      });
      reader.addEventListener('keydown', event => {
        if (event.key !== 'Tab') return;
        event.preventDefault();
        (event.target === close ? body.querySelector('a') : close).focus();
      });
      reader.addEventListener('close', () => {
        if (reader.open) return;
        document.body.classList.remove('modal-open');
        body.replaceChildren();
        opener?.focus({preventScroll:true});
      });
    }
    // Measure once per layout change. A single scroll position drives the
    // marker and accessible range, including during native swipes.
    // Keep the controls within reach without tabbing through every source.
    // The region itself supports arrows, Home and End to reach every review.
    const actions = new Map(all.map(card => [card, card.querySelectorAll('a,button')]));
    function tabStops(card, available) {
      for (const action of actions.get(card)) action.tabIndex = available ? 0 : -1;
    }
    let visibleCards = [];
    let step, max, count, frame, size;
    let first = -1;
    const indexAt = left => Math.max(0, Math.min(cards.length - count, Math.round(left / step)));
    const update = () => {
      frame = null;
      const left = Math.min(max, Math.max(0, track.scrollLeft));
      const fraction = max ? left / max : 0;
      marker.style.transform = 'scaleX(' + (fraction * (1 - size) + size) + ')';
      const index = indexAt(left);
      if (first === index) return;
      first = index;
      const current = cards.slice(first, first + count);
      for (const card of visibleCards) if (!current.includes(card) && card !== lead) tabStops(card, false);
      for (const card of current) tabStops(card, true);
      visibleCards = current;
      // Avoid losing keyboard focus when the active control reaches its limit.
      if ((first === 0 && previous.matches(':focus-visible')) ||
          (first + count === cards.length && next.matches(':focus-visible'))) {
        track.focus({preventScroll: true});
      }
      previous.disabled = first === 0;
      next.disabled = first + count === cards.length;
      const start = first + 1;
      const end = first + count;
      const message = 'Featured review by ' + lead.querySelector('strong').textContent + '. Reviews ' + (start === end ? String(start) : start + '–' + end) + ' of ' + cards.length;
      if (position.textContent !== message) position.textContent = message;
    };
    const measure = () => {
      const card = cards[0].getBoundingClientRect();
      step = cards.length > 1 ? cards[1].getBoundingClientRect().left - card.left : card.width;
      max = Math.max(0, track.scrollWidth - track.clientWidth);
      count = Math.min(cards.length, Math.max(1, Math.round((track.clientWidth + step - card.width) / step)));
      rail.hidden = max < 1;
      autoplay.hidden = max < 1 || reduceMotion.matches || !('IntersectionObserver' in window);
      size = Math.max(.07, count / cards.length);
      first = -1;
      update();
    };
    const autoplay = carousel.querySelector('.review-autoplay');
    const interval = 12000;
    let timer;
    let inView = false;
    let hovering = false;
    let touching = false;
    let userPaused = false;
    let resumedByKeyboard = false;
    const canPlay = () => !userPaused && !reduceMotion.matches && inView &&
      max > 0 && !document.hidden && !touching && !hovering && !track.matches(':focus-visible') &&
      !spotlight.querySelector(':focus') && !filters.querySelector(':focus-visible') && (resumedByKeyboard || !controls.querySelector(':focus-visible')) &&
      !track.querySelector(':focus') && !document.querySelector('dialog[open]');
    const queue = () => {
      window.clearTimeout(timer);
      const playing = canPlay();
      const live = playing ? 'off' : 'polite';
      if (position.getAttribute('aria-live') !== live) position.setAttribute('aria-live', live);
      if (!playing) return;
      timer = window.setTimeout(() => {
        if (!canPlay()) { queue(); return; }
        if (track.scrollLeft >= max - 1) track.scrollTo({ left: 0, behavior: 'instant' });
        else move(1);
        queue();
      }, interval);
    };
    const goTo = index => track.scrollTo({
      left: Math.min(max, index * step), behavior: reduceMotion.matches ? 'instant' : 'smooth'
    });
    const move = direction => goTo(first + direction);
    previous.addEventListener('click', () => { move(-1); queue(); });
    next.addEventListener('click', () => { move(1); queue(); });
    track.addEventListener('scroll', () => {
      if (!frame) frame = requestAnimationFrame(update);
      queue();
    }, { passive: true });
    track.addEventListener('wheel', queue, { passive: true });
    track.addEventListener('keydown', event => {
      if (event.target.closest('a,button,summary') || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        move(event.key === 'ArrowLeft' ? -1 : 1);
      } else if (event.key === 'Home' || event.key === 'End') {
        event.preventDefault();
        goTo(event.key === 'Home' ? 0 : cards.length - count);
      }
      queue();
    });
    // Keep the desktop radios and compact native picker in sync across resizes.
    const transitions = [];
    function endTransition() {
      for (const animation of transitions.splice(0)) animation.cancel();
    }
    function filter(input, animate) {
      const key = input.value;
      const matches = key === 'all' ? all : all.filter(card => card.dataset.topics.split(' ').includes(key));
      if (matches.length < 2) return;
      picker.value = key;
      for (const option of picker.options) {
        const label = pickerLabels[option.index];
        option.text = option.selected ? label + ' (' + matches.length + ')' : label;
      }
      topics.find(topic => topic.value === key).checked = true;
      endTransition();
      const head = carousel.querySelector('.review-lead');
      const from = head.offsetHeight;
      // Move the original article, including its link and reading control.
      // No duplicated testimonial appears below its featured version.
      const selected = matches.find(card => card.dataset.spotlight === key);
      if (selected !== lead) {
        const after = all[Number(lead.dataset.index) + 1];
        track.insertBefore(lead, after || null);
        spotlight.append(selected);
        lead = selected;
      }
      cards = matches.filter(card => card !== lead);
      const visible = new Set(cards);
      for (const card of all) {
        card.toggleAttribute('inert', card !== lead && !visible.has(card));
        tabStops(card, card === lead);
        card.classList.toggle('review-first', card === cards[0]);
      }
      if (frame) cancelAnimationFrame(frame);
      track.scrollTo({left: 0, behavior: 'instant'});
      measure();
      queue();
      if (animate && !reduceMotion.matches && track.animate) {
        const to = head.offsetHeight;
        const easing = 'cubic-bezier(.22,.8,.24,1)';
        if (from !== to) {
          transitions.push(head.animate([{height: from+'px'}, {height: to+'px'}], {duration:230,easing}));
        }
        transitions.push(
          lead.animate([{opacity:.15,transform:'translateY(7px)'},{opacity:1,transform:'none'}], {duration:320,easing}),
          track.animate([{opacity:.5,transform:'translateY(4px)'},{opacity:1,transform:'none'}], {duration:230,easing}),
          spotlight.querySelector('.review-mark').animate([{transform:'translateY(-5px)'},{transform:'none'}], {duration:420,easing})
        );
      }
    }
    filters.addEventListener('change', event => filter(event.target, true));
    for (const area of [spotlight, track, filters, controls]) {
      area.addEventListener('pointerenter', event => {
        if (event.pointerType === 'mouse') { hovering = true; queue(); }
      });
      area.addEventListener('pointerleave', () => { hovering = false; queue(); });
      area.addEventListener('focusin', queue);
      area.addEventListener('focusout', () => requestAnimationFrame(queue));
    }

    // Leave touch scrolling, trackpad inertia and source links native.
    let drag;
    carousel.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0) return;
      touching = true;
      queue();
      if (event.pointerType === 'mouse' && track.contains(event.target) && !event.target.closest('a,button,summary')) {
        drag = { id: event.pointerId, x: event.clientX, left: track.scrollLeft, active: false };
      }
    }, { passive: true });
    track.addEventListener('pointermove', event => {
      if (!drag || drag.id !== event.pointerId) return;
      const distance = drag.x - event.clientX;
      if (!drag.active) {
        if (Math.abs(distance) < 5) return;
        track.setPointerCapture(drag.id);
        track.classList.add('dragging');
        drag.active = true;
      }
      track.scrollLeft = drag.left + distance;
    });
    const release = event => {
      if (!touching || (drag && event.pointerId != null && drag.id !== event.pointerId)) return;
      if (drag?.active) {
        const target = indexAt(track.scrollLeft);
        track.classList.remove('dragging');
        goTo(target);
      }
      drag = null;
      touching = false;
      queue();
    };
    window.addEventListener('pointerup', release, { passive: true });
    window.addEventListener('pointercancel', release, { passive: true });
    track.addEventListener('lostpointercapture', release);
    window.addEventListener('blur', release);
    autoplay.addEventListener('blur', () => { resumedByKeyboard = false; });
    autoplay.addEventListener('click', event => {
      userPaused = !userPaused;
      resumedByKeyboard = !userPaused && event.detail === 0;
      autoplay.setAttribute('aria-label', userPaused ? 'Resume automatic reviews' : 'Pause automatic reviews');
      autoplay.setAttribute('title', userPaused ? 'Resume automatic reviews' : 'Pause automatic reviews');
      autoplay.querySelector('[data-review-pause]').hidden = userPaused;
      autoplay.querySelector('[data-review-play]').hidden = !userPaused;
      queue();
    });
    const motionChange = () => { endTransition(); measure(); queue(); };
    reduceMotion.addEventListener('change', motionChange);
    document.addEventListener('visibilitychange', queue);
    const dialogs = new MutationObserver(queue);
    document.querySelectorAll('dialog').forEach(dialog => dialogs.observe(dialog, { attributeFilter: ['open'] }));
    if ('IntersectionObserver' in window) {
      const reviewObserver = new IntersectionObserver(entries => {
        inView = entries[0].isIntersecting && entries[0].intersectionRatio >= .5;
        queue();
      }, { threshold: [.5] });
      reviewObserver.observe(track);
    }
    if ('ResizeObserver' in window) new ResizeObserver(() => { measure(); queue(); }).observe(track);
    else window.addEventListener('resize', measure, { passive: true });
    // Respect a browser-restored selection on return from a source link.
    filter(picker.getClientRects().length ? picker : topics.find(topic => topic.checked) || topics[0], false);
  });
})();
