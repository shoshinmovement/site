(() => {
  const buttons = [...document.querySelectorAll('.discipline-open')];
  if (!buttons.length || !window.HTMLDialogElement?.prototype.showModal) return;

  const dialog = document.createElement('dialog');
  dialog.className = 'training-explorer';
  const icon = path => `<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
  dialog.innerHTML = `
    <div class="explorer-stage">
      <img class="explorer-image" alt="" sizes="(max-width:560px) calc(100vw - 36px), min(94vw, 960px)">
      <button type="button" class="explorer-control explorer-close" autofocus aria-label="Close training styles">${icon('M5 5l14 14M19 5 5 19')}</button>
    </div>
    <div class="explorer-info">
      <div class="explorer-captions" aria-live="polite" aria-atomic="true"></div>
      <div class="explorer-actions">
        <div class="explorer-controls">
          <button type="button" class="explorer-control" aria-label="Previous training style">${icon('M4 12h16M11 5l-7 7 7 7')}</button>
          <span class="explorer-position type-label"></span>
          <button type="button" class="explorer-control" aria-label="Next training style">${icon('M4 12h16M13 5l7 7-7 7')}</button>
        </div>
        <button type="button" class="button" data-enquiry aria-haspopup="dialog">Enquire with Dave <span aria-hidden="true">↗</span></button>
      </div>
    </div>`;
  document.body.append(dialog);

  const image = dialog.querySelector('img');
  const captions = dialog.querySelector('.explorer-captions');
  // Stacking the captions reserves space for the tallest one at any text size.
  const slides = buttons.map((button, i) => {
    const tile = button.closest('.discipline-card');
    const caption = document.createElement('div');
    const title = document.createElement('h2');
    const description = document.createElement('p');
    title.className = 'type-h3';
    title.id = 'explorer-title-' + i;
    title.textContent = tile.querySelector('h3').textContent;
    description.id = 'explorer-description-' + i;
    description.textContent = tile.querySelector('p').textContent;
    caption.append(title, description);
    caption.setAttribute('aria-hidden', 'true');
    captions.append(caption);
    return { photo: tile.querySelector('img'), caption, title, description };
  });
  const position = dialog.querySelector('.explorer-position');
  const enquiry = dialog.querySelector('[data-enquiry]');
  const [close, previous, next] = dialog.querySelectorAll('.explorer-control');
  let index = 0;
  let opener;
  const motion = window.ShoshinPhotos?.bindPanel(dialog, image, () => slides[index].photo);
  function dismiss() {
    if (!motion?.close()) dialog.close();
  }

  function show(i) {
    if (dialog.classList.contains('photo-closing')) return;
    motion?.reset();
    slides[index].caption.setAttribute('aria-hidden', 'true');
    index = (i + slides.length) % slides.length;
    const { photo, caption, title, description } = slides[index];
    enquiry.dataset.interest = buttons[index].dataset.interest;
    caption.removeAttribute('aria-hidden');
    dialog.setAttribute('aria-labelledby', title.id);
    dialog.setAttribute('aria-describedby', description.id);
    image.alt = photo.alt;
    image.srcset = photo.srcset;
    image.src = photo.src;
    position.textContent = (index + 1) + ' / ' + slides.length;
  }

  buttons.forEach((button, i) => {
    button.hidden = false;
    button.addEventListener('click', () => {
      opener = button;
      show(i);
      dialog.showModal();
      document.body.classList.add('modal-open');
      dialog.scrollTop = 0;
      motion?.open();
    });
  });

  previous.addEventListener('click', () => show(index - 1));
  next.addEventListener('click', () => show(index + 1));
  dialog.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'ArrowLeft') show(index - 1);
    if (event.key === 'ArrowRight') show(index + 1);
  });
  let touch;
  image.addEventListener('touchstart', event => {
    touch = event.touches.length === 1 ? event.touches[0] : null;
  }, { passive: true });
  image.addEventListener('touchend', event => {
    if (!touch || event.touches.length || window.visualViewport?.scale > 1) { touch = null; return; }
    const dx = event.changedTouches[0].clientX - touch.clientX;
    const dy = event.changedTouches[0].clientY - touch.clientY;
    if (Math.abs(dx) > Math.max(45, Math.abs(dy) * 1.5)) show(index - Math.sign(dx));
    touch = null;
  }, { passive: true });

  image.addEventListener('touchcancel', () => { touch = null; });
  close.addEventListener('click', dismiss);
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dismiss();
  });
  // Return focus before the shared enquiry handler records its opener. The
  // selected discipline follows the slide, but focus returns to the launch tile.
  enquiry.addEventListener('click', () => {
    motion?.reset();
    dialog.close();
    opener.focus({ preventScroll: true });
  }, { capture: true });
  dialog.addEventListener('close', () => {
    if (document.querySelector('dialog[open]')) return;
    document.body.classList.remove('modal-open');
    opener.focus({preventScroll: true});
  });
})();
