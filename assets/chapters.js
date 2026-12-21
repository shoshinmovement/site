(() => {
  'use strict';
  const timeline = document.querySelector('.studio-timeline');
  if (!timeline) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const archive = timeline.closest('.studio-history');
  const stage = archive.querySelector('.chapter-stage');
  const tabs = [...timeline.querySelectorAll('a')];
  const panels = tabs.map(link => document.getElementById(link.hash.slice(1)));
  const controls = archive.querySelector('.chapter-controls');
  const previous = controls.querySelector('[data-previous]');
  const next = controls.querySelector('[data-next]');
  function indexFromHash() {
    if (!location.hash) return -1;
    const target = document.getElementById(location.hash.slice(1));
    return target ? panels.indexOf(target.closest('.studio-chapter')) : -1;
  }
  // Prepare the rolling strips once, when their chapter is first visited.
  const prepared = new WeakSet();
  let active = -1;
  let motion = [];

  function settle() {
    motion.forEach(effect => effect.cancel());
    motion = [];
  }

  function showChapter(index, animate) {
    if (!panels[index] || index === active) return;
    settle();
    const panel = panels[index];
    const from = animate && !reduced.matches ? stage.offsetHeight : 0;
    const forward = index > active;
    active = index;
    timeline.style.setProperty('--tab-x', index * 100 + '%');
    tabs.forEach((tab, i) => {
      const selected = i === index;
      tab.tabIndex = selected ? 0 : -1;
      tab.setAttribute('aria-selected', String(selected));
      panels[i].hidden = !selected;
    });
    if (!prepared.has(panel) && panel.querySelector('.studio-gallery')) {
      rollingGallery(panel);
      prepared.add(panel);
    }
    for (const [button, target, direction] of [[previous, tabs[index - 1], 'Previous'], [next, tabs[index + 1], 'Next']]) {
      button.setAttribute('aria-disabled', String(!target));
      const destination = target?.querySelector('.studio-label').textContent;
      button.setAttribute('aria-label', direction + ' chapter' + (destination ? ', ' + destination : ''));
    }
    if (!animate || reduced.matches || !stage.animate) return;
    const style = getComputedStyle(stage);
    const easing = style.getPropertyValue('--ease-out').trim();
    const duration = parseFloat(style.getPropertyValue('--morph-in'));
    const change = (element, frames, delay = 0) => {
      motion.push(element.animate(frames, {duration, delay, easing, fill: 'backwards'}));
    };
    const to = stage.offsetHeight;
    if (from !== to) change(stage, [{height: from + 'px'}, {height: to + 'px'}]);
    change(panel.querySelector('.chapter-heading'), [{opacity: .3}, {opacity: 1}]);
    change(panel.querySelector('.chapter-copy'), [{opacity: .12}, {opacity: 1}], 35);
    // Reveal the chapter's media as one surface, including the Preston film.
    change(panel.querySelector('.studio-gallery, .melbourne-photo'), [
      { opacity: .3, clipPath: forward ? 'inset(0 12% 0 0)' : 'inset(0 0 0 12%)' },
      { opacity: 1, clipPath: 'inset(0)' }
    ]);
  }

  function select(index, focusTab) {
    if (!tabs[index]) return;
    const bar = timeline.getBoundingClientRect();
    // A pinned tab can be far from the start of the visible chapter.
    // Return to the heading before changing the height of the stage.
    if (stage.getBoundingClientRect().top < bar.bottom || bar.top < 0) {
      stage.scrollIntoView({block: 'start', behavior: 'instant'});
    } else if (bar.top > innerHeight * .43) {
      archive.scrollIntoView({block: 'start'});
    }
    if (index !== active) {
      showChapter(index, true);
      history.pushState(null, '', tabs[index].hash);
    }
    if (focusTab) tabs[index].focus({preventScroll:true});
  }

  // Without scripting the timeline is a set of ordinary links to all four articles.
  timeline.setAttribute('role', 'tablist');
  tabs.forEach((tab, index) => {
    const panel = panels[index];
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', panel.id);
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', tab.id);
    panel.tabIndex = 0;
    tab.addEventListener('click', event => {
      if (event.metaKey || event.altKey || event.ctrlKey || event.shiftKey || event.button) return;
      event.preventDefault();
      select(index, true);
    });
    tab.addEventListener('keydown', event => {
      const last = tabs.length - 1;
      const destinations = {Home: 0, End: last, ArrowRight: index === last ? 0 : index + 1, ArrowLeft: index ? index - 1 : last};
      // The compact layout is a two-by-two grid.
      if (tabs[2].offsetTop !== tabs[0].offsetTop) {
        destinations.ArrowDown = destinations.ArrowUp = (index + 2) % tabs.length;
      }
      destinations[' '] = index;
      if (!Object.hasOwn(destinations, event.key) || event.altKey || event.ctrlKey || event.metaKey) return;
      event.preventDefault();
      select(destinations[event.key], true);
    });
  });
  controls.hidden = false;
  previous.addEventListener('click', () => select(active - 1, false));
  next.addEventListener('click', () => select(active + 1, false));
  archive.classList.add('enhanced');
  showChapter(Math.max(0, indexFromHash()), false);
  // Keep the selector visible on direct chapter links and browser history navigation.
  function followChapter() {
    const index = indexFromHash();
    if (index < 0) {
      if (['', '#gallery'].includes(location.hash)) showChapter(0, false);
      return;
    }
    showChapter(index, false);
    const target = document.getElementById(location.hash.slice(1));
    const destination = target.closest('.studio-collection') || archive;
    destination.scrollIntoView({block: 'start', behavior: 'instant'});
  }
  window.addEventListener('hashchange', followChapter);
  // Native fragment alignment runs after load in some browsers. Include the
  // timeline in each panel's scroll margin as its height changes with the type.
  function offsetPanels() {
    const offset = stage.getBoundingClientRect().top - archive.getBoundingClientRect().top;
    stage.style.setProperty('--studio-offset', offset + 'px');
    stage.style.setProperty('--timeline-height', timeline.offsetHeight + 'px');
  }
  offsetPanels();
  if ('ResizeObserver' in window) {
    const layout = new ResizeObserver(offsetPanels);
    layout.observe(timeline);
    layout.observe(archive.querySelector('.history-heading'));
  }
  if (indexFromHash() >= 0) window.addEventListener('load', () => requestAnimationFrame(followChapter), {once: true});
  reduced.addEventListener('change', settle);

  // app.js has already bound the viewer in the curated source order. Move
  // the real figures into five strips without duplicating images or links.
  function rollingGallery(panel) {
    const gallery = panel.querySelector('.studio-gallery');
    const toggle = panel.querySelector('.studio-playback');
    const photos = [...gallery.querySelectorAll('figure')];
    const size = 5;
    if (photos.length < size * (size + 1) || !window.IntersectionObserver ||
        !window.HTMLDialogElement?.prototype.showModal) return;

    const rows = Array.from({length: size}, (_, i) => {
      const strip = document.createElement('div');
      strip.className = 'studio-strip';
      const first = photos.slice(i * size, (i + 1) * size);
      const rest = photos.slice(size * size + i).filter((_, n) => n % size === 0);
      // For right-moving strips the first new photo enters from the tail.
      const items = first.concat(i % 2 ? rest.reverse() : rest);
      strip.append(...items);
      const links = items.map(item => item.querySelector('a'));
      links.forEach((link, n) => { link.tabIndex = n ? -1 : 0; });
      return {strip, items, links, offset: 0, split: 0, speed: [1, -1.14, .94, -1.06, 1.1][i]};
    });
    gallery.replaceChildren(...rows.map(row => row.strip));
    gallery.classList.add('is-rolling');

    // Measure in columns so the loop also survives rotation and resizing.
    function place(row, position) {
      const count = row.items.length;
      row.offset = ((position % count) + count) % count;
      const split = Math.floor(row.offset);
      while (row.split < split) row.items[row.split++].style.transform = 'translateX(' + count * 100 + '%)';
      while (row.split > split) row.items[--row.split].style.transform = '';
      row.strip.style.transform = 'translate3d(' + (-100 * row.offset / size) + '%,0,0)';
    }

    let onscreen = false, hovering = false, paused = false, drag, dragged = false;
    let frame, last;
    function tick(now) {
      const delta = last ? Math.min(now - last, 50) : 0;
      last = now;
      for (const row of rows) place(row, row.offset + row.speed * delta / 6300);
      frame = requestAnimationFrame(tick);
    }
    function schedule() {
      cancelAnimationFrame(frame);
      last = 0;
      if (!onscreen || panel.hidden || paused || reduced.matches || document.hidden ||
          hovering || drag || gallery.querySelector(':focus-visible') || document.querySelector('dialog[open]')) return;
      frame = requestAnimationFrame(tick);
    }
    function playback() {
      toggle.hidden = reduced.matches;
      toggle.firstElementChild.toggleAttribute('hidden', paused);
      toggle.lastElementChild.toggleAttribute('hidden', !paused);
      toggle.setAttribute('aria-label', paused ? 'Play gallery' : 'Pause gallery');
      schedule();
    }
    toggle.addEventListener('click', () => {
      paused = !paused;
      playback();
    });
    reduced.addEventListener('change', () => {
      if (reduced.matches) rows.forEach(row => place(row, 0));
      playback();
    });
    new IntersectionObserver(([entry]) => {
      onscreen = entry.isIntersecting;
      schedule();
    }).observe(gallery);
    new MutationObserver(() => {
      if (panel.hidden) {
        hovering = false;
        rows.forEach(row => place(row, 0));
      }
      schedule();
    }).observe(panel, {attributes: true, attributeFilter: ['hidden']});
    const dialogs = new MutationObserver(schedule);
    document.querySelectorAll('dialog').forEach(dialog => dialogs.observe(dialog, {attributes:true, attributeFilter:['open']}));
    document.addEventListener('visibilitychange', schedule);
    gallery.addEventListener('pointerenter', e => {
      if (e.pointerType === 'mouse') { hovering = true; schedule(); }
    });
    gallery.addEventListener('pointerleave', e => {
      if (e.pointerType === 'mouse') { hovering = false; schedule(); }
    });
    gallery.addEventListener('focusout', () => requestAnimationFrame(schedule));
    for (const row of rows) {
      // Tab visits each row once. Arrow keys traverse the entire strip.
      row.strip.addEventListener('focusin', e => {
        const index = row.links.indexOf(e.target);
        if (index < 0) return;
        schedule();
        row.links.forEach(link => { link.tabIndex = link === e.target ? 0 : -1; });
        const column = (index - row.offset + row.items.length) % row.items.length;
        if (column > size - 1 && e.target.matches(':focus-visible')) {
          place(row, index - (column >= row.items.length - 1 ? 0 : size - 1));
        }
      });
      row.strip.addEventListener('keydown', e => {
        if (e.altKey || e.metaKey || e.ctrlKey) return;
        const i = row.links.indexOf(e.target);
        const count = row.links.length;
        const key = {ArrowLeft: (i+count-1)%count, ArrowRight: (i+1)%count, Home: 0, End: count-1};
        if (!Object.hasOwn(key, e.key)) return;
        e.preventDefault();
        if (e.key === 'Home') place(row, 0);
        if (e.key === 'End') place(row, count - size);
        row.links[key[e.key]].focus({preventScroll:true});
      });
      row.strip.addEventListener('pointerdown', e => {
        if (!e.isPrimary || e.button !== 0) return;
        dragged = false;
        drag = {row, id:e.pointerId, x:e.clientX, y:e.clientY, start:row.offset, step:row.strip.clientWidth/size};
        schedule();
      });
    }
    gallery.addEventListener('dragstart', e => e.preventDefault());
    gallery.addEventListener('pointermove', e => {
      if (drag?.id !== e.pointerId) return;
      const dx = e.clientX - drag.x;
      if (!dragged) {
        if (Math.abs(dx) < 6 || Math.abs(dx) <= Math.abs(e.clientY - drag.y)) return;
        gallery.setPointerCapture(e.pointerId);
        dragged = true;
      }
      place(drag.row, drag.start - dx / drag.step);
    });
    gallery.addEventListener('click', e => {
      if (dragged && e.detail) { e.preventDefault(); e.stopPropagation(); }
    }, true);
    function release(e) {
      if (drag?.id !== e.pointerId) return;
      if (dragged) place(drag.row, Math.round(drag.row.offset));
      drag = null;
      schedule();
    }
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    playback();
  }

  // Make the next chapter focusable before native fragment navigation.
  stage.querySelector('.chapter-next')?.addEventListener('click', event => {
    if (event.metaKey || event.altKey || event.ctrlKey || event.shiftKey || event.button) return;
    const index = tabs.findIndex(tab => tab.hash === event.currentTarget.hash);
    if (index >= 0) showChapter(index, false);
  });
})();
