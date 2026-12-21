// All shading lives inside the photograph's fixed #balance-space clip.
// Start fully assembled, with the closing symbol’s highlights confined to its face.
(() => {
  'use strict';
  const svg = document.querySelector('.balance-lines');
  if (!svg || !window.ShoshinSatin) return;
  const sweep = svg.querySelector('.balance-sweep');
  let scroll = 0;
  window.ShoshinSatin(svg, {
    wall: true,
    section: svg.closest('.hero-stage'),
    paint({ time, follow, x, y, arm, lightAt }) {
      scroll += (Math.min(1, Math.max(0, scrollY / innerHeight)) - scroll) * follow;
      const shift = (x * 3).toFixed(2) + 'px ' + (y * 1.5 + scroll * 2.5).toFixed(2) + 'px';
      if (sweep.style.translate !== shift) sweep.style.translate = shift;
      for (let i = 0; i < 3; i++) arm(i, 1.32, lightAt(i, time));
    },
    reset() {
      scroll = 0;
      sweep.style.removeProperty('translate');
    }
  });
})();
