(() => {
  'use strict';
  const form = document.querySelector('#program-form');
  const submit = form.querySelector('[type="submit"]');
  const status = document.querySelector('.enquiry-status');
  const checkout = document.querySelector('.program-checkout');
  const groups = form.querySelectorAll('fieldset');
  const label = submit.firstChild;
  const idle = label.textContent;

  function announce(message, state) {
    status.dataset.state = state;
    status.textContent = message;
    status.focus();
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled || form.hidden || !form.reportValidity()) return;

    const data = new FormData(form);
    if (data.get('botcheck')) return;
    const payload = Object.fromEntries([...data].map(([key, value]) => [key, value.trim()]));
    if (!payload.access_key) {
      announce('Online enquiries are unavailable. Please reply to Dave directly.', 'error');
      return;
    }
    payload.botcheck = false;
    submit.disabled = true;
    groups.forEach(group => { group.disabled = true; });
    form.setAttribute('aria-busy', 'true');
    label.textContent = 'Sending… ';
    announce('Sending your enquiry…', 'sending');

    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 20000);
    try {
      const response = await fetch(form.action, {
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
      announce('I couldn’t confirm your enquiry was sent. Your answers are still here. Please check your connection and try again, or reply to me directly.', 'error');
      return;
    } finally {
      window.clearTimeout(timeout);
      groups.forEach(group => { group.disabled = false; });
      submit.disabled = false;
      label.textContent = idle;
      form.removeAttribute('aria-busy');
    }

    form.reset();
    form.hidden = true;
    checkout.hidden = false;
    announce('Thanks, your answers have been sent. I’ll review them and be in touch. — Dave', 'success');
  });
  submit.disabled = false;
})();
