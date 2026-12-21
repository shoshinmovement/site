// The closing symbol assembles once, then carries three independent passes
// of light. Only this version projects soft reflections beyond the silhouette.
(() => {
  'use strict';
  const mark = document.querySelector('.contact-signal');
  if (!mark || !window.ShoshinSatin || !CSS.supports('mask-image', 'url("")')) return;
  const section = mark.closest('section');
  const button = section.querySelector('[data-enquiry]');
  const fine = matchMedia('(hover:hover) and (pointer:fine)');
  const clamp = x => Math.max(0, Math.min(x, 1));
  const smooth = x => x*x*(3 - 2*x);
  let lastRotation;
  let lift = 0;
  let accent = 0;
  const updateAccent = () => { accent = Number(button.matches(':hover, :focus-visible')); };
  for (const event of ['pointerenter', 'pointerleave', 'focus', 'blur']) {
    button.addEventListener(event, updateAccent);
  }
  updateAccent();

  const cues = [{ delay: .14 }, { delay: 0 }, { delay: .29 }];

  window.ShoshinSatin(mark, {
    section,
    paint({ time, follow, x, y, arm, lightAt, pointAt }) {
      lift += (accent - lift) * follow;
      if (fine.matches) {
        const rotation = `perspective(1100px) rotateY(${(x*6).toFixed(2)}deg) rotateX(${(-y*5).toFixed(2)}deg)`;
        if (lastRotation !== rotation) {
          mark.style.transform = rotation;
          lastRotation = rotation;
        }
      }

      cues.forEach((cue, i) => {
        const entry = clamp((time + .17 - cue.delay) / 1.85);
        const front = 1.36 * smooth(entry) - .04;
        const light = entry < 1 ? front - .025 : lightAt(i, time - 1.55);
        arm(i, front, light, lift);

        if (!cue.glow) {
          cue.glow = document.createElement('span');
          cue.glow.className = 'reflected-light';
          mark.prepend(cue.glow);
        }
        // The radial light is a square sized to 62% of the 2000-unit mark.
        const point = pointAt(i, light);
        cue.glow.style.transform = `translate(${point.x/1240*100}%, ${point.y/1240*100}%)`;
        cue.glow.style.opacity = smooth(clamp((light+.08)*5)) * smooth(clamp((1.27-light)*4));
      });
    },
    reset() {
      lastRotation = null;
      mark.style.removeProperty('transform');
    }
  });
})();
