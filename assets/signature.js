(() => {
  'use strict';
  // Land at a cross-page fragment immediately. Smooth scrolling is for
  // subsequent actions on this page, once the initial position is settled.
  window.addEventListener('pageshow', () => requestAnimationFrame(() => {
    document.documentElement.classList.add('page-ready');
  }), { once: true });

  // One moving indicator follows the links. The native aria-current
  // tracking in app.js remains the source of truth when the pointer leaves.
  const nav = document.querySelector('.main-nav');
  const desktop = matchMedia('(min-width:1051px)');
  if (nav && 'ResizeObserver' in window) {
    let hovered;
    const align = () => {
      if (!desktop.matches) { hovered = null; return; }
      const link = hovered || nav.querySelector('a:focus-visible') || nav.querySelector('a[aria-current]');
      // The phone-only Story link is hidden on desktop.
      const width = link?.offsetWidth;
      if (!width) { nav.style.setProperty('--ink-on', '0'); return; }
      nav.style.setProperty('--ink-x', link.offsetLeft + 'px');
      nav.style.setProperty('--ink-w', width + 'px');
      nav.style.setProperty('--ink-on', '1');
    };
    nav.classList.add('with-ink');
    nav.querySelectorAll('a').forEach(link => {
      link.addEventListener('pointerenter', event => {
        if (event.pointerType === 'touch' || !desktop.matches) return;
        hovered = link; align();
      });
      link.addEventListener('pointerleave', () => { hovered = null; align(); });
    });
    nav.addEventListener('focusin', align);
    nav.addEventListener('focusout', () => requestAnimationFrame(align));
    new MutationObserver(align).observe(nav, { subtree: true, attributeFilter: ['aria-current'] });
    new ResizeObserver(align).observe(nav);
    align();
  }

  // Pointer lighting for coaching options and movement for action arrows.
  const precise = matchMedia('(hover:hover) and (pointer:fine) and (prefers-reduced-motion:no-preference)');
  if (navigator.connection?.saveData) return;
  // Keep the button anchored, allowing only its arrow to follow the pointer.
  const targets = '.training-offer, :is(.primary-actions,.conversion-action) a.button';
  for (const surface of document.querySelectorAll(targets)) {
    const action = surface.matches('a.button');
    let frame;
    let x, y;
    const paint = () => {
      frame = null;
      const bounds = surface.getBoundingClientRect();
      const u = (x - bounds.left) / bounds.width;
      const v = (y - bounds.top) / bounds.height;
      if (action) {
        surface.style.setProperty('--pull-x', ((u - .5) * 7).toFixed(1) + 'px');
        surface.style.setProperty('--pull-y', ((v - .5) * 5).toFixed(1) + 'px');
      } else {
        surface.style.setProperty('--light-x', (u * 100) + '%');
        surface.style.setProperty('--light-y', (v * 100) + '%');
      }
    };
    const reset = () => {
      cancelAnimationFrame(frame);
      frame = null;
      for (const property of ['--light-x','--light-y','--pull-x','--pull-y']) surface.style.removeProperty(property);
    };
    surface.addEventListener('pointermove', event => {
      if (!precise.matches || event.pointerType === 'touch') return;
      x = event.clientX;
      y = event.clientY;
      frame ??= requestAnimationFrame(paint);
    }, { passive: true });
    surface.addEventListener('pointerleave', reset);
    surface.addEventListener('pointercancel', reset);
    precise.addEventListener('change', reset);
  }
})();
