(() => {
  'use strict';
  const dialog = document.querySelector('.enquiry-dialog');
  const form = document.querySelector('#enquiry-form');
  if (!dialog || !form || typeof dialog.showModal !== 'function') return;
  const panel = window.shoshinPanel?.(dialog);
  const dismiss = () => panel ? panel.dismiss() : dialog.close();
  const title = document.querySelector('#enquiry-title');
  const done = dialog.querySelector('[data-done]');
  const complete = dialog.querySelector('.enquiry-complete');
  const scroller = form.querySelector('.enquiry-scroll');
  const status = document.querySelector('.enquiry-status');
  const guidance = document.querySelector('#injury-guidance');
  const count = form.querySelector('[data-count]');
  const unsure = form.querySelector('[data-unsure]');
  const goals = [...form.elements].filter(input => input.name === 'interests');
  const formats = [...form.elements].filter(input => input.name === 'format');
  const steps = [...form.querySelectorAll('[data-enquiry-step]')];
  const stepper = form.querySelector('.enquiry-progress');
  const indicators = [...stepper.querySelectorAll('[data-step-indicator]')];
  const editButtons = [...form.querySelectorAll('[data-edit]')];
  const stepActions = form.querySelector('[data-step-actions]');
  const back = form.querySelector('[data-step-back]');
  const next = form.querySelector('[data-step-next]');
  const submitActions = form.querySelector('.enquiry-submit');
  const submit = form.querySelector('[type="submit"]');
  const idleMarkup = submit.innerHTML;
  const closeButton = dialog.querySelector('.enquiry-close');
  let currentStep = 0;
  let editing = false;
  let opener = null;
  let sending = false;
  let unreadOutcome = false;

  // On phones the visual viewport can shrink and pan independently of the page.
  // Move only the inner scroll area to keep the active field above the action bar.
  const viewport = window.visualViewport;
  function updateViewport() {
    if (!viewport || !dialog.open) return;
    const zoomed = viewport.scale > 1.05;
    const height = Math.floor(zoomed ? window.innerHeight : viewport.height);
    dialog.style.setProperty('--enquiry-height', height + 'px');
    dialog.style.setProperty('--enquiry-top', (zoomed ? 0 : Math.floor(viewport.offsetTop)) + 'px');
    dialog.classList.toggle('keyboard-open', !zoomed && height < window.innerHeight * .8);
    const field = document.activeElement;
    if (zoomed || !field?.matches('.contact-field input, .contact-field textarea')) return;
    const box = field.getBoundingClientRect();
    const area = scroller.getBoundingClientRect();
    if (box.bottom > area.bottom - 10) scroller.scrollTop += box.bottom - area.bottom + 10;
    else if (box.top < area.top + 10) scroller.scrollTop += box.top - area.top - 10;
  }
  viewport?.addEventListener('resize', updateViewport, { passive: true });
  viewport?.addEventListener('scroll', updateViewport, { passive: true });
  form.addEventListener('focusin', () => window.requestAnimationFrame(updateViewport));

  function showStatus(message, state) {
    const sent = state === 'success';
    form.hidden = sent;
    complete.hidden = !sent;
    status.textContent = message;
    status.dataset.state = state;
  }

  function updateChoices() {
    const selected = goals.filter(field => field.checked);
    guidance.hidden = !selected.some(field => field.dataset.interestId === 'return-after-injury');
    count.textContent = selected.length ? selected.length + ' selected' : '';
    const format = formats.find(field => field.checked)?.value;
    const summary = [
      selected.map(field => field.value).join(' · ') || 'I’d like some guidance',
      format && format !== 'Not sure yet' ? format : 'I’m not sure yet'
    ];
    editButtons.forEach((button, index) => {
      button.querySelector('strong').textContent = summary[index];
    });
  }

  function setStep(index, focus = true, edit = false) {
    editing = edit;
    form.dataset.direction = index < currentStep ? 'back' : 'forward';
    currentStep = Math.max(0, Math.min(index, steps.length - 1));
    form.dataset.step = String(currentStep);
    dialog.dataset.scene = String(currentStep);
    steps.forEach((step, i) => { step.hidden = i !== currentStep; });
    indicators.forEach((indicator, i) => {
      if (i === currentStep) indicator.setAttribute('aria-current', 'step');
      else indicator.removeAttribute('aria-current');
    });
    unsure.parentElement.hidden = currentStep !== 0;
    back.hidden = currentStep === 0;
    next.hidden = currentStep === steps.length - 1;
    next.firstChild.textContent = edit ? 'Done ' : 'Continue ';
    submitActions.hidden = currentStep !== steps.length - 1;
    scroller.scrollTop = 0;
    if (status.dataset.state === 'error') showStatus('', 'idle');
    updateChoices();
    if (focus) steps[currentStep].querySelector('legend').focus({ preventScroll: true });
  }

  form.noValidate = true;
  stepper.hidden = false;
  stepActions.hidden = false;
  const advance = () => setStep(editing ? steps.length - 1 : currentStep + 1);
  back.addEventListener('click', () => { if (!sending) setStep(currentStep - 1); });
  next.addEventListener('click', () => { if (!sending) advance(); });
  editButtons.forEach(button => button.addEventListener('click', () => {
    if (!sending) setStep(Number(button.dataset.edit), true, true);
  }));
  form.addEventListener('change', event => {
    // A contact-field blur must not replace the text under an Edit click.
    if (event.target !== unsure && !['interests', 'format'].includes(event.target.name)) return;
    if (event.target === unsure && unsure.checked) goals.forEach(goal => { goal.checked = false; });
    if (event.target.name === 'interests' && event.target.checked) unsure.checked = false;
    updateChoices();
  });
  setStep(0, false);

  document.querySelectorAll('[data-enquiry]').forEach(trigger => {
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.addEventListener('click', event => {
      event.preventDefault();
      opener = trigger;
      const resume = sending || unreadOutcome;
      unreadOutcome = false;
      if (!resume) {
        showStatus('', 'idle');
        const { interest, format } = trigger.dataset;
        if (interest) {
          const selected = goals.find(field => [field.dataset.discipline, field.dataset.interestId].includes(interest));
          if (selected) {
            selected.checked = true;
            unsure.checked = false;
          }
        }
        // Keep either in-person choice, but don't carry an online program into a personal training enquiry.
        const switchingToPersonal = trigger.dataset.personalTraining !== undefined &&
          formats.some(field => field.checked && field.value === 'Custom Program Design');
        const preset = switchingToPersonal ? 'Not sure yet' : format;
        if (preset) formats.forEach(field => { field.checked = field.value === preset; });
        setStep(0, false);
      }
      dialog.showModal();
      document.body.classList.add('modal-open');
      updateViewport();
      panel?.expand(opener);
      // The dialog keeps its name while focus announces each visible stage.
      if (resume) (form.hidden ? title : status).focus();
      else steps[0].querySelector('legend').focus({ preventScroll: true });
    });
  });
  closeButton.addEventListener('click', dismiss);
  done.addEventListener('click', dismiss);
  // showModal makes the page inert. Also wrap Tab at the two boundaries
  // so that focus stays in the enquiry rather than moving to browser chrome.
  dialog.addEventListener('keydown', event => {
    if (event.key !== 'Tab' || event.ctrlKey || event.metaKey || event.altKey) return;
    const last = form.hidden ? done : next.hidden ? submit : next;
    if (sending || (!event.shiftKey && event.target === last)) {
      event.preventDefault();
      closeButton.focus();
    } else if (event.shiftKey && event.target === closeButton) {
      event.preventDefault();
      last.focus();
    }
  });
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dismiss();
  });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    document.body.classList.remove('modal-open');
    opener?.focus({ preventScroll: true });
  });

  // Keep the browser's validity rules, with inline messages that remain
  // available after focus moves. Leave unknown fields to native validation.
  const fieldErrors = new Map();
  const clearFieldError = field => {
    const error = fieldErrors.get(field);
    if (!error) return;
    error.remove();
    fieldErrors.delete(field);
    field.removeAttribute('aria-invalid');
    field.removeAttribute('aria-describedby');
  };
  form.addEventListener('invalid', event => {
    const field = event.target;
    if (!field.matches('.contact-field input')) return;
    event.preventDefault();
    let error = fieldErrors.get(field);
    if (!error) {
      error = document.createElement('span');
      error.className = 'field-error';
      error.id = field.id + '-error';
      field.after(error);
      fieldErrors.set(field, error);
    }
    const messages = {
      name: 'Enter your name.',
      email: 'Enter an email address like name@example.com.',
      phone: 'Enter your phone number.'
    };
    error.textContent = messages[field.name] || field.validationMessage;
    field.setAttribute('aria-invalid', 'true');
    field.setAttribute('aria-describedby', error.id);
  }, true);
  form.addEventListener('input', event => {
    if (fieldErrors.has(event.target) && event.target.validity.valid) clearFieldError(event.target);
    if (status.dataset.state === 'error' || status.dataset.state === 'success') showStatus('', 'idle');
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (sending) return;
    if (currentStep < steps.length - 1) { advance(); return; }
    const data = new FormData(form);
    if (data.get('botcheck')) return;
    const accessKey = String(data.get('access_key') || '').trim();
    if (!accessKey) {
      showStatus('Online enquiries aren’t available yet. Please check back soon.', 'error');
      status.focus();
      return;
    }
    const nameInput = form.querySelector('[name="name"]');
    const emailInput = form.querySelector('[name="email"]');
    const phoneInput = form.querySelector('[name="phone"]');
    nameInput.value = nameInput.value.trim();
    emailInput.value = emailInput.value.trim();
    phoneInput.value = phoneInput.value.trim();
    fieldErrors.forEach((error, field) => {
      if (field.validity.valid) clearFieldError(field);
    });
    if (!form.reportValidity()) {
      form.querySelector('[aria-invalid="true"]')?.focus();
      return;
    }
    const format = data.get('format') || 'Not sure yet';
    const interests = data.getAll('interests');
    const payload = {
      access_key: accessKey,
      subject: data.get('subject'),
      from_name: data.get('from_name'),
      name: nameInput.value,
      email: emailInput.value,
      phone: phoneInput.value,
      availability: String(data.get('availability') || '').trim(),
      training_format: format,
      interests: interests.length ? interests.join(', ') : 'I’d like some guidance',
      session_size: format === 'Semi-Private Training' ? 'Two clients' : format === 'Private Training' ? 'One client' :
        format === 'Custom Program Design' ? 'Independent training' : 'To be discussed',
      message: String(data.get('message') || '').trim(),
      botcheck: false
    };
    const controls = [...form.elements].filter(field => !['hidden', 'submit', 'fieldset'].includes(field.type));
    const disabledStates = controls.map(field => field.disabled);
    sending = true;
    controls.forEach(field => { field.disabled = true; });
    submit.disabled = true;
    submit.textContent = 'Sending…';
    // Keep the live region outside the busy subtree so it can announce progress.
    submitActions.setAttribute('aria-busy', 'true');
    showStatus('Sending your enquiry…', 'sending');
    status.focus();
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 20000);
    try {
      const response = await fetch('https://api.web3forms.com/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        credentials: 'omit',
        referrerPolicy: 'strict-origin-when-cross-origin',
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      const result = await response.json();
      if (!response.ok || result?.success !== true) throw new Error('Submission not confirmed');
    } catch {
      showStatus('Your enquiry may not have gone through. Your details are still here. Please try again.', 'error');
      unreadOutcome = !dialog.open;
      if (dialog.open) status.focus();
      return;
    } finally {
      window.clearTimeout(timeout);
      controls.forEach((field, index) => { field.disabled = disabledStates[index]; });
      sending = false;
      submit.disabled = false;
      submit.innerHTML = idleMarkup;
      submitActions.removeAttribute('aria-busy');
    }
    // Only reset a confirmed enquiry. UI updates are separate from network failures.
    fieldErrors.forEach((error, field) => clearFieldError(field));
    form.reset();
    updateChoices();
    showStatus('', 'success');
    unreadOutcome = !dialog.open;
    if (dialog.open) title.focus();
  });
})();
