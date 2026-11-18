(() => {
  const config = window.AUTH_PAGE;
  const form = document.querySelector('[data-form="login"]');
  const message = document.querySelector('[data-auth-message]');
  const submitButton = form.querySelector('.auth-submit');
  const submitLabel = form.querySelector('[data-submit-label]');

  function showMessage(text, isError = false) {
    message.textContent = text;
    message.classList.toggle('error', isError);
    message.classList.toggle('success', !isError);
    message.hidden = false;
  }

  form.querySelectorAll('[data-toggle-password]').forEach((button) => {
    button.addEventListener('click', () => {
      const input = button.closest('.password-control').querySelector('input');
      const showing = input.type === 'text';
      input.type = showing ? 'password' : 'text';
      button.textContent = showing ? 'Show' : 'Hide';
      button.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
    });
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    submitButton.disabled = true;
    message.hidden = true;
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: form.elements.email.value.trim(),
          password: form.elements.password.value
        })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Unable to sign in. Please try again.');
      window.location.assign(result.redirect || '/');
    } catch (error) {
      showMessage(error.message, true);
    } finally {
      submitButton.disabled = !config.configured;
      submitLabel.textContent = 'Sign in';
    }
  });

  if (new URLSearchParams(window.location.search).has('invite')) {
    showMessage('This platform is invitation-only. Ask your administrator to invite your email address.');
  }
  if (config.configured) form.elements.email.focus({ preventScroll: true });
})();
