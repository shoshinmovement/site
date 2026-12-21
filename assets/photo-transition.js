// Keep one photograph aligned from its responsive thumbnail to its open frame.
// The same projection works for a cropped tile, a letterboxed studio thumbnail
// and a partially visible frame in the moving gallery.
(() => {
  'use strict';
  const reduced = matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)');

  function fitted(img, aspect, cover) {
    const box = img.getBoundingClientRect();
    const height = (cover ? Math.max : Math.min)(box.width / aspect, box.height);
    const width = height * aspect;
    const [x, y] = getComputedStyle(img).objectPosition.split(' ').map(v => parseFloat(v) / 100);
    return { width, height, left: box.left + (box.width - width) * x, top: box.top + (box.height - height) * y };
  }

  // Scale uniformly, even if the viewer has controls or letterboxing around
  // the photo. A separate animated inset reveals the rest of the panel.
  function projection(thumb, image, panel, bounds) {
    const frame = thumb.parentElement;
    const tile = frame.getBoundingClientRect();
    const aspect = thumb.naturalWidth / thumb.naturalHeight || thumb.width / thumb.height;
    if (!tile.width || !tile.height || !Number.isFinite(aspect) || !aspect) return;
    const crop = fitted(thumb, aspect, getComputedStyle(thumb).objectFit === 'cover');
    const full = fitted(image, aspect, false);
    if (!full.width) return;
    const area = panel.getBoundingClientRect();
    const scale = crop.width / full.width;
    const left = crop.left - (full.left - area.left) * scale;
    const top = crop.top - (full.top - area.top) * scale;
    const x0 = Math.max(tile.left, crop.left, bounds?.left ?? 0);
    const y0 = Math.max(tile.top, crop.top, bounds?.top ?? 0);
    const x1 = Math.min(tile.right, crop.left + crop.width, bounds?.right ?? innerWidth);
    const y1 = Math.min(tile.bottom, crop.top + crop.height, bounds?.bottom ?? innerHeight);
    // A different slide may have no visible tile, for instance behind a
    // "Show more" control. In that case retire the viewer in place.
    if (x1 <= x0 || y1 <= y0) return;
    const inset = [(y0 - top) / scale, area.width - (x1 - left) / scale,
      area.height - (y1 - top) / scale, (x0 - left) / scale];
    const radius = parseFloat(getComputedStyle(frame).borderTopLeftRadius) / scale;
    return {
      transform: 'translate(' + (left - area.left) + 'px,' + (top - area.top) + 'px) scale(' + scale + ')',
      clipPath: 'inset(' + inset.map(v => Math.max(0, v) + 'px').join(' ') + ' round ' + radius + 'px)'
    };
  }

  function morph(thumb, image, { panel = image, bounds, reverse = false } = {}) {
    if (reduced.matches || !panel.animate) return;
    const crop = projection(thumb, image, panel, bounds);
    const style = getComputedStyle(panel);
    const radius = style.borderTopLeftRadius;
    const duration = parseFloat(style.getPropertyValue(reverse ? '--morph-out' : '--morph-in')) || (reverse ? 260 : 420);
    const easing = style.getPropertyValue('--ease-out').trim() || 'ease-out';
    const frames = crop ? [
      { ...crop, transformOrigin: '0 0' },
      { transform: 'none', clipPath: 'inset(0px round ' + radius + ')', transformOrigin: '0 0' }
    ] : [{ opacity: 0, transform: 'scale(.97)' }, { opacity: 1, transform: 'none' }];
    return panel.animate(reverse ? frames.reverse() : frames, {
      duration: crop ? duration : 180, easing, fill: 'both'
    });
  }

  function bindPanel(dialog, image, source) {
    let motion;
    function reset() {
      motion?.cancel();
      motion = null;
      dialog.classList.remove('photo-opening', 'photo-closing');
    }
    function finish() {
      if (dialog.classList.contains('photo-closing')) dialog.close();
      reset();
    }
    function open() {
      reset();
      const thumb = source();
      // Retain the decoded preview until the selected high-resolution export
      // arrives, without delaying the native dialog or moving its focus.
      if (!image.complete && thumb.currentSrc) {
        image.style.background = 'center / contain no-repeat url("' + thumb.currentSrc + '")';
      }
      motion = morph(thumb, image, { panel: dialog });
      if (!motion) return;
      dialog.classList.add('photo-opening');
      motion.onfinish = reset;
    }
    function close() {
      if (dialog.classList.contains('photo-closing')) return true;
      if (motion && motion.playState === 'running') {
        // Reverse a fast dismissal from the frame already on screen.
        motion.playbackRate = -1.6;
      } else {
        reset();
        motion = morph(source(), image, { panel: dialog, reverse: true });
      }
      if (!motion) return false;
      dialog.classList.remove('photo-opening');
      dialog.classList.add('photo-closing');
      motion.onfinish = finish;
      return true;
    }
    function clearPreview() { image.style.removeProperty('background'); }
    image.addEventListener('load', clearPreview);
    dialog.addEventListener('cancel', event => { if (close()) event.preventDefault(); });
    dialog.addEventListener('close', () => {
      if (!dialog.open) { reset(); clearPreview(); }
    });
    // Resizing invalidates both rectangles. Collapse to the intended end
    // state, including if reduced motion is enabled during the transition.
    const settle = () => { if (motion) finish(); };
    reduced.addEventListener('change', settle);
    window.addEventListener('resize', settle);
    return { open, close, reset };
  }

  window.ShoshinPhotos = { morph, bindPanel };
})();
