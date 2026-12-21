(() => {
  'use strict';
  const stream = document.querySelector('.approach-stream');
  if (!stream) return;
  const gallery = stream.closest('.approach-photos');
  const controls = gallery.querySelector('.approach-controls');
  const toggle = controls.querySelector('[data-playback]');
  const viewer = document.querySelector('.approach-viewer');
  const compact = matchMedia('(max-width: 900px)');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const wrap = (x, period) => ((x % period) + period) % period;
  const links = [...stream.querySelectorAll('.approach-frame')];
  let horizontal, tween, frame, lastTime, gesture;
  let onScreen = false, hovering = false, paused = false, requestedPlay = false;
  const lanes = [...stream.querySelectorAll('.approach-strip')].map((strip, i) => ({
    strip, items: [...strip.children], direction: i ? -1 : 1, offset: 0
  }));

  // A single strip moves as a layer. Only after a frame has completely left
  // the viewport is it translated one full lap ahead. No clones or DOM moves.
  function place(lane, offset) {
    lane.offset = wrap(offset, lane.length);
    const shift = px => horizontal ? 'translate3d(' + px + 'px,0,0)' : 'translate3d(0,' + px + 'px,0)';
    lane.strip.style.transform = shift(-lane.offset);
    for (const tile of lane.tiles) {
      const wrapped = tile.end <= lane.offset;
      if (tile.wrapped !== wrapped) {
        tile.link.style.transform = wrapped ? lane.lap : '';
        tile.wrapped = wrapped;
      }
    }
  }

  function measure() {
    const axisChange = horizontal !== compact.matches;
    horizontal = compact.matches;
    tween = null;
    gesture = null;
    for (const lane of lanes) {
      const size = horizontal ? 'width' : 'height';
      const gap = parseFloat(getComputedStyle(lane.strip).gap);
      const fraction = lane.offset / lane.length;
      lane.extent = lane.strip.parentElement.getBoundingClientRect()[size];
      let cursor = 0;
      lane.tiles = lane.items.map(link => {
        const start = cursor;
        const length = link.getBoundingClientRect()[size];
        cursor += length + gap;
        return { link, start, length, end: cursor };
      });
      lane.length = cursor;
      lane.lap = horizontal ? 'translateX(' + cursor + 'px)' : 'translateY(' + cursor + 'px)';
      lane.speed = lane.direction * (horizontal ? 18 : 26) * (lane.direction === 1 ? 1 : 1.19);
      const start = lane.direction === 1 ? -.018 : (horizontal ? .13 : .055);
      place(lane, axisChange ? lane.extent * start : fraction * cursor);
    }
    if (stream.contains(document.activeElement)) reveal(document.activeElement);
    schedule();
  }

  function reveal(link) {
    const lane = lanes.find(l => l.items.includes(link));
    if (!lane) return;
    tween = null;
    const tile = lane.tiles[lane.items.indexOf(link)];
    const left = tile.start - lane.offset + (tile.wrapped ? lane.length : 0);
    const margin = lane.extent * .07;
    if (left < margin || left + tile.length > lane.extent - margin) {
      place(lane, tile.start - (lane.extent - tile.length) / 2);
    }
  }

  function canRun() {
    return !paused && !reduced.matches && !gesture &&
      (requestedPlay || (!hovering && !gallery.querySelector(':focus-visible')));
  }
  function schedule() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    lastTime = 0;
    if (onScreen && !document.hidden && !document.querySelector('dialog[open]') && (tween || canRun())) {
      frame = requestAnimationFrame(advance);
    }
  }
  function advance(now) {
    const seconds = lastTime ? Math.min(50, now - lastTime) / 1000 : 0;
    lastTime = now;
    if (tween) {
      const t = Math.min(1, (now - tween.start) / 540);
      for (const move of tween.moves) place(move.lane, move.from + move.delta * (1 - (1 - t) ** 4));
      if (t >= 1) { tween = null; schedule(); return; }
    } else {
      for (const lane of lanes) place(lane, lane.offset + seconds * lane.speed);
    }
    frame = requestAnimationFrame(advance);
  }

  // Manual navigation brings the next photograph in each lane to the centre.
  function browse(direction) {
    const moves = lanes.map(lane => {
      const sign = direction * lane.direction;
      const centre = lane.offset + lane.extent / 2;
      const distances = lane.tiles.map(tile => wrap(sign * (tile.start + tile.length / 2 - centre), lane.length));
      const delta = sign * Math.min(...distances.filter(d => d > Math.min(40, lane.extent * .13)));
      return { lane, from: lane.offset, delta };
    });
    if (reduced.matches) {
      for (const move of moves) place(move.lane, move.from + move.delta);
    } else {
      tween = { start: performance.now(), moves };
      schedule();
    }
  }
  function showPlayback() {
    toggle.hidden = reduced.matches;
    toggle.querySelector('[data-pause]').hidden = paused;
    toggle.querySelector('[data-play]').hidden = !paused;
    toggle.title = paused ? 'Play gallery' : 'Pause gallery';
    toggle.setAttribute('aria-label', toggle.title);
  }
  toggle.addEventListener('click', () => {
    paused = !paused;
    // An explicit Play works immediately even while the control has focus.
    requestedPlay = !paused;
    tween = null;
    showPlayback();
    schedule();
  });
  for (const button of controls.querySelectorAll('[data-browse]')) {
    button.addEventListener('click', () => browse(Number(button.dataset.browse)));
  }
  gallery.addEventListener('pointerenter', e => {
    if (e.pointerType === 'mouse') { hovering = true; requestedPlay = false; schedule(); }
  });
  stream.addEventListener('pointerenter', e => {
    if (e.pointerType === 'mouse') { requestedPlay = false; schedule(); }
  });
  gallery.addEventListener('pointerleave', e => {
    if (e.pointerType === 'mouse') { hovering = false; schedule(); }
  });
  gallery.addEventListener('focusin', e => {
    requestedPlay = false;
    if (!viewer.classList.contains('is-closing') && e.target.matches('.approach-frame:focus-visible')) reveal(e.target);
    schedule();
  });
  gallery.addEventListener('focusout', () => requestAnimationFrame(schedule));

  // Only claim horizontal drags in row mode. Native vertical scrolling and
  // pinch-to-zoom are always available. A tap opens the original photograph.
  let suppressClick = false;
  stream.addEventListener('dragstart', e => e.preventDefault());
  stream.addEventListener('pointerdown', e => {
    suppressClick = false;
    requestedPlay = false;
    if (e.button || !e.isPrimary) return;
    const lane = lanes.find(l => l.strip.contains(e.target));
    if (!lane) return;
    tween = null;
    gesture = { lane, id: e.pointerId, x: e.clientX, y: e.clientY, start: lane.offset };
    schedule();
  });
  stream.addEventListener('pointermove', e => {
    if (!horizontal || !gesture || e.pointerId !== gesture.id) return;
    const dx = e.clientX - gesture.x;
    if (!suppressClick) {
      if (Math.abs(dx) < 6 || Math.abs(dx) <= Math.abs(e.clientY - gesture.y)) return;
      stream.setPointerCapture(e.pointerId);
      suppressClick = true;
    }
    place(gesture.lane, gesture.start - dx);
  });
  const release = e => {
    if (!gesture || gesture.id !== e.pointerId) return;
    gesture = null;
    schedule();
  };
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);

  stream.classList.add('is-ready');
  controls.hidden = false;
  showPlayback();
  measure();
  if ('ResizeObserver' in window) new ResizeObserver(measure).observe(stream);
  else window.addEventListener('resize', measure);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      schedule();
    }).observe(stream);
  } else {
    // Manual controls remain available if visibility cannot be observed.
    paused = true;
    onScreen = true;
    toggle.hidden = true;
  }
  document.addEventListener('visibilitychange', schedule);
  const dialogs = new MutationObserver(schedule);
  document.querySelectorAll('dialog').forEach(dialog => dialogs.observe(dialog, {attributeFilter: ['open']}));
  reduced.addEventListener('change', () => {
    tween = null;
    showPlayback();
    schedule();
  });

  if (typeof viewer.showModal !== 'function') return;
  const stage = viewer.querySelector('.approach-stage');
  const count = viewer.querySelector('[aria-live]');
  const close = viewer.querySelector('[data-dismiss]');
  let index, opener, picture, transition, entrance, swipe;
  links.forEach(link => link.setAttribute('aria-haspopup', 'dialog'));

  function fit() {
    const ratio = picture.getAttribute('width') / picture.getAttribute('height');
    const width = Math.min(stage.clientWidth, stage.clientHeight * ratio);
    picture.style.width = width + 'px';
    picture.style.height = width / ratio + 'px';
    picture.sizes = Math.ceil(width) + 'px';
  }

  function expand(link, reverse = false) {
    transition = window.ShoshinPhotos?.morph(link.firstElementChild, picture, {
      bounds: stream.getBoundingClientRect(), reverse
    });
    return transition;
  }

  function showPhoto(to, opening = false) {
    if (viewer.classList.contains('is-closing')) return;
    transition?.cancel();
    index = wrap(to, links.length);
    const link = links[index];
    const thumb = link.firstElementChild;
    picture = new Image();
    picture.width = Number(thumb.getAttribute('width'));
    picture.height = Number(thumb.getAttribute('height'));
    picture.draggable = false;
    picture.alt = thumb.alt;
    picture.src = thumb.currentSrc || thumb.src;
    fit();
    // Use the cached preview immediately. Only the open photo requests a
    // larger source, and a pinch can still request the full original.
    picture.srcset = thumb.srcset;
    picture.addEventListener('touchstart', event => {
      if (event.touches.length > 1) {
        picture.src = link.href;
        picture.removeAttribute('srcset');
      }
    }, { passive: true });
    stage.replaceChildren(picture);
    const description = document.createElement('span');
    description.className = 'photo-description';
    description.textContent = ' — ' + thumb.alt;
    count.replaceChildren((index + 1) + ' / ' + links.length, description);
    if (opening) entrance = expand(link);
    else if (!reduced.matches) {
      transition = picture.animate?.([{opacity: .18}, {opacity: 1}], {duration: 240, easing: 'ease-out'});
    }
  }
  stream.addEventListener('click', e => {
    const link = e.target.closest('.approach-frame');
    if (!link || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (suppressClick && e.detail) return;
    opener = link;
    tween = null;
    viewer.showModal();
    document.body.classList.add('modal-open');
    close.focus({preventScroll: true});
    showPhoto(links.indexOf(link), true);
    schedule();
  });
  function dismiss() {
    if (!viewer.open || viewer.classList.contains('is-closing')) return;
    opener = links[index];
    viewer.classList.add('is-closing');
    // Escape during expansion should retrace only the distance travelled.
    let animation;
    if (entrance && transition === entrance && entrance.playState === 'running') {
      animation = entrance;
      animation.playbackRate = -1.6;
    } else {
      transition?.cancel();
      reveal(opener);
      animation = expand(opener, true);
    }
    if (animation) animation.finished.then(() => viewer.close(), () => viewer.close());
    else viewer.close();
  }
  close.addEventListener('click', dismiss);
  viewer.addEventListener('cancel', e => { e.preventDefault(); dismiss(); });
  viewer.addEventListener('click', e => {
    if (e.target === viewer || e.target === stage) dismiss();
  });
  viewer.addEventListener('close', () => {
    viewer.classList.remove('is-closing');
    document.body.classList.remove('modal-open');
    stage.replaceChildren();
    entrance = transition = picture = null;
    opener.focus({preventScroll: true});
    schedule();
  });
  for (const button of viewer.querySelectorAll('[data-direction]')) {
    button.addEventListener('click', () => showPhoto(index + Number(button.dataset.direction)));
  }
  viewer.addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      showPhoto(index + (e.key === 'ArrowRight' ? 1 : -1));
    }
    if (e.key === 'Tab') {
      const last = viewer.querySelector('[data-direction="1"]');
      if (e.shiftKey ? e.target === close : e.target === last) {
        e.preventDefault();
        (e.shiftKey ? last : close).focus();
      }
    }
  });
  stage.addEventListener('pointerdown', e => {
    swipe = e.isPrimary && e.pointerType === 'touch' ? {x: e.clientX, y: e.clientY} : null;
  });
  stage.addEventListener('pointerup', e => {
    if (!swipe) return;
    const dx = e.clientX - swipe.x;
    if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(e.clientY - swipe.y)) {
      showPhoto(index + (dx < 0 ? 1 : -1));
    }
    swipe = null;
  });
  window.addEventListener('resize', () => {
    if (!viewer.open || !picture) return;
    transition?.cancel();
    fit();
  });
  reduced.addEventListener('change', () => transition?.cancel());
})();
