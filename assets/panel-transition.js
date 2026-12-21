// A moving aperture connects a native dialog to its trigger. Only the aperture
// changes shape. The contents keep their final dimensions throughout.
(() => {
  'use strict';
  const still = matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)');
  function bounds(source) {
    const { left, top, width, height } = source.getBoundingClientRect();
    if (!width || !height || left >= innerWidth || top >= innerHeight ||
        left + width <= 0 || top + height <= 0) return null;
    const style = getComputedStyle(source);
    return {
      x: left + width / 2, y: top + height / 2, width, height,
      radius: parseFloat(style.borderTopLeftRadius) || 10,
      colour: style.backgroundColor
    };
  }

  // Capture first, before the training explorer closes or the dock retracts.
  let launch;
  document.addEventListener('click', event => {
    const link = event.target.closest('[data-enquiry]');
    launch = link && !still.matches ? bounds(link) : null;
  }, true);

  window.shoshinPanel = dialog => {
    let source, origin, opening, closing = false;
    const effects = [];
    const reader = dialog.classList.contains('review-reader');

    function reset() {
      for (const effect of effects.splice(0)) {
        effect.onfinish = null;
        effect.cancel();
      }
      opening = null;
    }
    function motion(rect, returning) {
      if (!rect || !dialog.animate || still.matches || dialog.classList.contains('keyboard-open')) return;
      const panel = dialog.getBoundingClientRect();
      const style = getComputedStyle(dialog);
      const dx = rect.x - (panel.left + panel.width / 2);
      const dy = rect.y - (panel.top + panel.height / 2);
      const side = Math.max(0, (panel.width - rect.width) / 2);
      const edge = Math.max(0, (panel.height - rect.height) / 2);
      const duration = parseFloat(style.getPropertyValue(returning ? '--morph-out' : '--morph-in')) || (returning ? 260 : 420);
      const easing = style.getPropertyValue(returning ? '--ease-glide' : '--ease-out').trim() || 'ease-out';
      function animate(element, frames) {
        const effect = element.animate(frames, {
          duration, easing, fill: 'both', direction: returning ? 'reverse' : 'normal'
        });
        effects.push(effect);
        return effect;
      }

      if (reader) {
        // Keep the platform mark, byline and rating visually registered
        // with their counterparts as the excerpt expands to full text.
        let rowOffset = 0;
        if (!dialog.scrollTop) {
          rowOffset = source.querySelector('.review-card-header').getBoundingClientRect().top -
            dialog.querySelector('.review-card-header').getBoundingClientRect().top - dy;
          for (const selector of ['.review-platform', '.review-person', '.review-stars, .review-recommendation']) {
            const start = source.querySelector(selector).getBoundingClientRect();
            if (!start.width) continue;
            const target = dialog.querySelector(selector);
            const end = target.getBoundingClientRect();
            const x = start.left - end.left - dx, y = start.top - end.top - dy;
            animate(target, [{ transform: 'translate(' + x + 'px,' + y + 'px)' }, { transform: 'none' }]);
          }
        }
        for (const node of dialog.querySelectorAll('.review-reader-header, blockquote, .review-reader-body a')) {
          // Spotlight attribution starts below the quote. Carry the quote
          // with it while it fades in so the two never pass through each other.
          animate(node, [
            { transform: 'translateY(' + rowOffset + 'px)', opacity: 0 },
            { opacity: 0, offset: .36 },
            { transform: 'none', opacity: 1 }
          ]);
        }
      } else {
        animate(dialog.firstElementChild, [{opacity: 0}, {opacity: 0, offset: .16}, {opacity: 1}]);
      }
      const tint = reader ? '#232a30' : (rect.colour === 'rgba(0, 0, 0, 0)' ? '#196da3' : rect.colour);
      return animate(dialog, [{
        transform: 'translate(' + dx + 'px,' + dy + 'px)',
        clipPath: 'inset(' + edge + 'px ' + side + 'px round ' + rect.radius + 'px)',
        backgroundColor: tint
      }, {
        transform: 'none', clipPath: 'inset(0px 0px round ' + style.borderTopLeftRadius + ')',
        backgroundColor: style.backgroundColor
      }]);
    }
    function finish() {
      reset();
      if (dialog.open) dialog.close();
      closing = false;
      dialog.classList.remove('panel-return');
    }
    function dismiss() {
      if (!dialog.open) return;
      if (closing) { finish(); return; }
      closing = true;
      dialog.classList.add('panel-return');
      if (opening && !still.matches && opening.playState === 'running') {
        for (const effect of effects) effect.reverse();
        opening.onfinish = finish;
        return;
      }
      reset();
      const effect = motion(bounds(source) || origin, true);
      if (effect) effect.onfinish = finish;
      else finish();
    }
    function expand(trigger) {
      reset();
      source = trigger;
      origin = reader ? bounds(source) : launch || bounds(source);
      opening = motion(origin, false);
      if (opening) opening.onfinish = reset;
    }
    // Resizing or changing the motion preference must not leave a clipped
    // surface, especially when the software keyboard changes viewport size.
    function interrupt() {
      if (closing) finish();
      else reset();
    }
    dialog.addEventListener('cancel', event => { event.preventDefault(); dismiss(); });
    dialog.addEventListener('close', () => { if (!dialog.open) interrupt(); });
    window.addEventListener('resize', interrupt, { passive: true });
    still.addEventListener('change', interrupt);
    return { expand, dismiss };
  };
})();
