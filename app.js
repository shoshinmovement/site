(() => {
  'use strict';

  // Shared compact header and reading progress on both pages.
  const header = document.querySelector('.site-header');
  const progress = document.querySelector('.reading-progress');
  if (header) {
    let scheduled = false;
    const updateScroll = () => {
      const y = Math.max(0, window.scrollY);
      const length = document.documentElement.scrollHeight - window.innerHeight;
      // A small dead zone stops the header flickering on scroll bounce.
      const compact = y > (header.classList.contains('compact') ? 42 : 84);
      header.classList.toggle('compact', compact);
      if (progress) progress.style.transform = 'scaleX(' + (length > 0 ? Math.min(y / length, 1) : 0) + ')';
      scheduled = false;
    };
    const scheduleUpdate = () => {
      if (scheduled) return;
      scheduled = true;
      window.requestAnimationFrame(updateScroll);
    };
    window.addEventListener('scroll', scheduleUpdate, { passive: true });
    window.addEventListener('resize', scheduleUpdate, { passive: true });
    if ('ResizeObserver' in window) new ResizeObserver(scheduleUpdate).observe(document.body);
    updateScroll();
  }

  const menu = document.querySelector('.menu-toggle');
  const navigation = document.querySelector('#main-navigation');
  const mobile = window.matchMedia('(max-width: 1050px)');
  navigation.inert = mobile.matches;
  menu.hidden = false;
  const closeMenu = (returnFocus = false) => {
    navigation.classList.remove('is-open');
    navigation.inert = mobile.matches;
    menu.setAttribute('aria-expanded', 'false');
    menu.setAttribute('aria-label', 'Open navigation');
    if (returnFocus) menu.focus();
  };
  menu.addEventListener('click', () => {
    if (menu.getAttribute('aria-expanded') === 'true') { closeMenu(true); return; }
    menu.setAttribute('aria-expanded', 'true');
    menu.setAttribute('aria-label', 'Close navigation');
    navigation.inert = false;
    navigation.classList.add('is-open');
    // The links precede the toggle in DOM order. Tab must reach them after
    // opening with a pointer as well as after pressing Enter or Space.
    navigation.scrollTop = 0;
    navigation.querySelector('a')?.focus({ preventScroll: true });
  });
  const followSection = event => {
    const link = event.target.closest('a');
    if (!link || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (mobile.matches) closeMenu();
    // Keep keyboard focus in the destination after closing the mobile menu.
    if (mobile.matches && link.getAttribute('href')?.startsWith('#')) {
      const section = document.querySelector(link.hash);
      const heading = section?.querySelector('h2');
      if (heading) {
        heading.setAttribute('tabindex', '-1');
        window.requestAnimationFrame(() => heading.focus({ preventScroll: true }));
      }
    }
  };
  navigation.addEventListener('click', followSection);
  document.addEventListener('click', event => {
    if (menu.getAttribute('aria-expanded') === 'true' && !event.target.closest('.main-nav, .menu-toggle')) closeMenu();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') closeMenu(true);
  });
  mobile.addEventListener('change', () => {
    const hadFocus = navigation.contains(document.activeElement);
    closeMenu(mobile.matches && hadFocus);
  });
  document.addEventListener('focusin', event => {
    if (menu.getAttribute('aria-expanded') === 'true' && !event.target.closest('.site-header')) closeMenu();
  });
  document.querySelector('#copyright-year').textContent = String(new Date().getFullYear());

  // Calendar-year experience updates on every visit; the Cairns history stays fixed.
  const currentYear = new Date().getFullYear();
  document.querySelectorAll('[data-coaching-since]').forEach(element => {
    const startYear = Number(element.dataset.coachingSince);
    if (Number.isInteger(startYear) && startYear >= 1900 && startYear <= currentYear) {
      element.textContent = String(currentYear - startYear);
    }
  });

  // The coaching card and FAQ share the same session walkthrough.
  const session = document.querySelector('#semi-private-sessions');
  if (session?.showModal) {
    const panel = window.shoshinPanel?.(session);
    const dismiss = () => panel ? panel.dismiss() : session.close();
    const links = document.querySelectorAll('a[href="#semi-private-sessions"]');
    let opener;
    function openSession(link) {
      if (session.open) return;
      opener = link;
      session.showModal();
      session.scrollTop = 0;
      document.body.classList.add('modal-open');
      panel?.expand(link);
    }
    links.forEach(link => link.addEventListener('click', event => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      openSession(link);
    }));
    session.querySelector('button').addEventListener('click', dismiss);
    session.addEventListener('click', event => {
      if (event.target !== session) return;
      const rect = session.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right ||
          event.clientY < rect.top || event.clientY > rect.bottom) dismiss();
    });
    session.addEventListener('close', () => {
      if (session.open) return;
      document.body.classList.remove('modal-open');
      opener.focus({ preventScroll: true });
    });
    // Preserve existing bookmarks to the former inline section.
    function followSessionLink() {
      if (location.hash !== '#semi-private-sessions') return;
      links[0].scrollIntoView({ block: 'center', behavior: 'instant' });
      openSession(links[0]);
    }
    window.addEventListener('hashchange', followSessionLink);
    followSessionLink();
  }

  // The venue tour uses native controls; automatic playback is silent and in view only.
  document.querySelectorAll('[data-venue-video]').forEach(video => {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const saveData = navigator.connection?.saveData;
    const chapter = video.closest('.studio-chapter');
    let inView = false;
    let automaticPause = false;
    let userPaused = false;
    video.muted = true;
    const pause = () => {
      if (video.paused) return;
      automaticPause = true;
      video.pause();
    };
    const syncPlayback = () => {
      if (chapter?.hidden || !inView || document.hidden || document.querySelector('dialog[open]')) { pause(); return; }
      if (!reduceMotion.matches && !saveData && !userPaused) video.play().catch(() => {});
    };
    video.addEventListener('pause', () => {
      if (!automaticPause && inView && !document.hidden) userPaused = true;
      automaticPause = false;
    });
    video.addEventListener('play', () => { userPaused = false; });
    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(entries => {
        inView = entries[0].isIntersecting && entries[0].intersectionRatio >= .25;
        syncPlayback();
      }, { threshold: [0, .25] });
      observer.observe(video);
    }
    document.addEventListener('visibilitychange', syncPlayback);
    const playbackObserver = new MutationObserver(syncPlayback);
    if (chapter) playbackObserver.observe(chapter, { attributeFilter: ['hidden'] });
    document.querySelectorAll('dialog').forEach(dialog =>
      playbackObserver.observe(dialog, { attributeFilter: ['open'] }));
    reduceMotion.addEventListener('change', () => {
      if (reduceMotion.matches) pause();
      else syncPlayback();
    });
  });

  // Each stat keeps its actual value in the accessibility tree. The three
  // preceding values are decorative and move together, without a timer.
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  function rollNumber(stat) {
    const label = stat.textContent.trim();
    const number = parseInt(label, 10);
    if (!Number.isFinite(number) || number < 3) return;
    const frame = document.createElement('span');
    const track = document.createElement('span');
    const history = document.createElement('span');
    frame.className = 'stat-window';
    track.className = 'stat-track';
    history.setAttribute('aria-hidden', 'true');
    history.textContent = [3, 2, 1].map(n => label.replace(String(number), String(number - n))).join('\n');
    track.append(history, ...stat.childNodes);
    frame.append(track);
    stat.append(frame);
    const finish = () => stat.replaceChildren(...Array.from(track.childNodes).slice(1));
    if (getComputedStyle(track).animationName === 'none') { finish(); return; }
    track.addEventListener('animationend', finish, { once: true });
    track.addEventListener('animationcancel', finish, { once: true });
  }

  if ('IntersectionObserver' in window) {
    // Keep the activation point below the sticky bar even in landscape, and
    // near the start of each destination on tall screens.
    const links = [...document.querySelectorAll('.main-nav a[href^="#"]')];
    if (links.length) {
      const sections = new Map(links.map(link => [document.querySelector(link.hash), link.hash]));
      let current;
      function watchSections() {
        current?.disconnect();
        const line = Math.min(window.innerHeight - 1, Math.max(header.offsetHeight + 40, Math.min(240, Math.round(window.innerHeight * .32))));
        const visible = new Set();
        current = new IntersectionObserver(entries => {
          entries.forEach(entry => {
            if (entry.isIntersecting) visible.add(entry.target);
            else visible.delete(entry.target);
          });
          // The one-pixel band can briefly intersect two adjacent sections.
          let active;
          for (const section of visible) active = sections.get(section);
          for (const link of links) {
            if (link.hash === active) link.setAttribute('aria-current', 'location');
            else link.removeAttribute('aria-current');
          }
        }, { rootMargin: '-' + line + 'px 0px -' + (window.innerHeight - line - 1) + 'px 0px' });
        for (const section of sections.keys()) if (section) current.observe(section);
      }
      watchSections();
      window.addEventListener('resize', watchSections, { passive: true });
    }

    const arrivals = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const target = entry.target;
        arrivals.unobserve(target);
        if (reduced.matches) continue;
        target.classList.add('entered');
        if (target.id === 'experience') target.querySelectorAll('strong:not(.experience-word)').forEach(rollNumber);
      }
    }, { rootMargin: '0px 0px -20px', threshold: .08 });
    document.querySelectorAll('#experience, .discipline-media, .coaching-ratio, .training-offers, .app-preview, .coaching-steps, .coach-feature figure, .venue-video-frame, .profile-image, .brand-conversion')
      .forEach(element => arrivals.observe(element));
  }

  // Fade the new photograph only when it has loaded. Rapid navigation
  // cancels the previous fade without delaying controls or alt text.
  document.querySelectorAll('#lightbox-image').forEach(image => {
    const viewer = image.closest('dialog');
    // A pinch is an explicit request for detail. Keep the full original as src.
    image.addEventListener('touchstart', event => {
      if (event.touches.length > 1) image.removeAttribute('srcset');
    }, { passive: true });
    let fade;
    const reset = () => fade?.cancel();
    image.addEventListener('load', () => {
      reset();
      if (!viewer.open || reduced.matches || viewer.matches('.photo-opening, .photo-closing')) return;
      fade = image.animate?.([{ opacity: .3 }, { opacity: 1 }], {
        duration: 260, easing: 'ease-out'
      });
    });
    viewer.addEventListener('close', reset);
    reduced.addEventListener('change', reset);
  });

  const collections = document.querySelectorAll('.studio-collection');
  const dialog = document.querySelector('.lightbox');
  if (!collections.length || !dialog || typeof dialog.showModal !== 'function') return;
  const largeImage = document.querySelector('#lightbox-image');
  const title = document.querySelector('#lightbox-title');
  const count = document.querySelector('#lightbox-count');
  const previous = document.querySelector('.lightbox-prev');
  const next = document.querySelector('.lightbox-next');
  const close = dialog.querySelector('.lightbox-close');
  const strip = document.createElement('div');
  strip.className = 'lightbox-strip';
  strip.setAttribute('role', 'group');
  strip.setAttribute('aria-label', 'Choose a photograph');
  previous.after(strip);
  largeImage.draggable = false;
  let active = [];
  let current = 0;
  let opener = null;
  const motion = window.ShoshinPhotos?.bindPanel(dialog, largeImage, () => active[current].querySelector('img'));
  function dismiss() {
    if (!motion?.close()) dialog.close();
  }

  // Build just the open studio's filmstrip. Keep one thumbnail in the tab
  // order and navigate the entire set with arrow keys, Home and End.
  function thumbnail(link, index) {
    const source = link.querySelector('img');
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-label', `Photograph ${index + 1}: ${source.alt}`);
    button.tabIndex = -1;
    const image = document.createElement('img');
    image.alt = '';
    image.loading = 'lazy';
    image.decoding = 'async';
    image.fetchPriority = 'low';
    image.src = source.srcset?.split(',')[0].trim().split(' ')[0] || source.src;
    button.append(image);
    button.addEventListener('click', () => selectPhoto(index));
    return button;
  }

  function centerThumbnail(instant) {
    const selected = strip.children[current];
    strip.scrollTo({
      left: selected.offsetLeft + (selected.offsetWidth - strip.clientWidth) / 2,
      behavior: instant || reduced.matches ? 'instant' : 'smooth'
    });
  }
  window.addEventListener('resize', () => {
    if (dialog.open) centerThumbnail(true);
  });

  function updateLightbox(opening = false) {
    const link = active[current];
    const img = link.querySelector('img');
    // The 1080w export covers phone displays at 2–3× until a pinch requests the original.
    largeImage.sizes = '(max-width:600px) min(calc(96vw - 36px), 360px), min(calc(96vw - 52px), 1148px)';
    const full = Number(link.dataset.fullWidth);
    const preview = Number(img.getAttribute('width'));
    const candidates = [];
    if (preview < full) candidates.push(img.getAttribute('src') + ' ' + preview + 'w');
    if (link.dataset.medium) candidates.push(link.dataset.medium + ' 1080w');
    candidates.push(link.getAttribute('href') + ' ' + full + 'w');
    largeImage.srcset = candidates.join(', ');
    largeImage.src = link.getAttribute('href');
    largeImage.alt = img.alt;
    // Avoid stale portrait/landscape dimensions when switching photographs.
    largeImage.removeAttribute('width');
    largeImage.removeAttribute('height');
    count.textContent = `${current + 1} of ${active.length}`;
    previous.disabled = current === 0;
    next.disabled = current === active.length - 1;
    const selected = strip.children[current];
    selected.tabIndex = 0;
    selected.setAttribute('aria-current', 'true');
    centerThumbnail(opening);
  }

  for (const collection of collections) {
    const links = [...collection.querySelectorAll('.studio-gallery a')];
    if (!links.length) continue;
    const more = collection.querySelector('.collection-more');
    function openGallery(index, trigger) {
      active = links;
      current = index;
      opener = trigger;
      title.textContent = collection.dataset.title;
      strip.replaceChildren(...active.map(thumbnail));
      dialog.showModal();
      document.body.classList.add('modal-open');
      dialog.scrollTop = 0;
      updateLightbox(true);
      close.focus({preventScroll: true});
      motion?.open();
    }
    if (more) {
      collection.querySelector('.collection-count').textContent = `${links.length} photos`;
      more.setAttribute('aria-label', `View full gallery, ${links.length} photos from ${collection.dataset.title}`);
      more.addEventListener('click', () => openGallery(0, more));
      more.setAttribute('aria-haspopup', 'dialog');
      more.hidden = false;
    }
    links.forEach((link, index) => {
      link.setAttribute('aria-haspopup', 'dialog');
      link.addEventListener('click', event => {
        // Preserve browser gestures for opening an actual image in another tab.
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button > 0) return;
        event.preventDefault();
        openGallery(index, link);
      });
    });
  }

  function selectPhoto(index) {
    if (index < 0 || index >= active.length || dialog.classList.contains('photo-closing')) return;
    const focus = document.activeElement;
    if (index === current) return;
    motion?.reset();
    strip.children[current].tabIndex = -1;
    strip.children[current].removeAttribute('aria-current');
    current = index;
    updateLightbox();
    if (strip.contains(focus) || (focus === previous && previous.disabled) || (focus === next && next.disabled)) {
      strip.children[current].focus({ preventScroll: true });
    }
  }
  function step(delta) {
    selectPhoto(current + delta);
  }
  // Leave vertical scrolling, pinch zoom and taps to the browser.
  let swipeStart;
  largeImage.addEventListener('touchstart', event => {
    swipeStart = event.touches.length === 1 ? event.touches[0] : null;
  }, { passive: true });
  largeImage.addEventListener('touchcancel', () => { swipeStart = null; });
  largeImage.addEventListener('touchend', event => {
    const start = swipeStart;
    swipeStart = null;
    if (!start || event.touches.length || window.visualViewport?.scale > 1) return;
    const end = event.changedTouches[0];
    swipe(start, end);
  }, { passive: true });
  function swipe(start, end) {
    const dx = end.clientX - start.clientX;
    const dy = end.clientY - start.clientY;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
  }
  let drag;
  largeImage.addEventListener('pointerdown', event => {
    if (event.pointerType === 'touch' || !event.isPrimary || event.button !== 0) return;
    drag = event;
    largeImage.setPointerCapture(event.pointerId);
  });
  largeImage.addEventListener('pointerup', event => {
    if (drag?.pointerId === event.pointerId) swipe(drag, event);
  });
  largeImage.addEventListener('lostpointercapture', () => { drag = null; });
  previous.addEventListener('click', () => step(-1));
  next.addEventListener('click', () => step(1));
  close.addEventListener('click', dismiss);
  dialog.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Tab') {
      const last = next.disabled ? strip.children[current] : next;
      if (event.target === (event.shiftKey ? close : last)) {
        event.preventDefault();
        (event.shiftKey ? last : close).focus();
      }
      return;
    }
    if (event.key === 'Home') selectPhoto(0);
    else if (event.key === 'End') selectPhoto(active.length - 1);
    else if (event.key === 'ArrowLeft') step(-1);
    else if (event.key === 'ArrowRight') step(1);
    else return;
    event.preventDefault();
  });
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dismiss();
  });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    document.body.classList.remove('modal-open');
    strip.replaceChildren();
    active = [];
    drag = null;
    largeImage.removeAttribute('src');
    largeImage.removeAttribute('srcset');
    opener?.focus({ preventScroll: true });
  });
})();
