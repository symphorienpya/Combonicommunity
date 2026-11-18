(() => {
  const config = window.AUTH_PAGE;
  const page = document.querySelector('[data-auth-page]');
  const form = page.querySelector('[data-form]');
  const message = page.querySelector('[data-auth-message]');
  const signInAfterRegister = page.querySelector('[data-signin-after-register]');
  const emailField = form.querySelector('[data-email-field]');
  const confirmField = form.querySelector('[data-confirm-field]');
  const passwordInput = form.elements.password;
  const submitButton = form.querySelector('.auth-submit');
  const title = page.querySelector('[data-auth-title]');
  const description = page.querySelector('[data-auth-description]');
  const eyebrow = page.querySelector('[data-auth-eyebrow]');
  const switcher = page.querySelector('[data-auth-switch]');
  const submitLabel = page.querySelector('[data-submit-label]');
  let mode = page.dataset.authPage;

  function showMessage(text, isError = false) {
    message.textContent = text;
    message.classList.toggle('error', isError);
    message.classList.toggle('success', !isError);
    message.hidden = false;
  }

  function setMode(nextMode) {
    mode = nextMode;
    const changingPassword = nextMode === 'change-password';
    emailField.hidden = changingPassword;
    confirmField.hidden = !changingPassword;
    emailField.querySelector('input').required = !changingPassword;
    confirmField.querySelector('input').required = changingPassword;
    passwordInput.autocomplete = changingPassword || nextMode === 'register' ? 'new-password' : 'current-password';
    passwordInput.value = '';
    confirmField.querySelector('input').value = '';
    message.hidden = true;
    submitButton.disabled = !config.configured;

    if (changingPassword) {
      eyebrow.textContent = 'ONE LAST STEP';
      title.textContent = 'Set a new password.';
      description.textContent = 'Your temporary password was accepted. Choose a new password to continue.';
      form.querySelector('[data-password-label]').textContent = 'New password';
      submitLabel.textContent = 'Update password';
      switcher.hidden = true;
      page.classList.add('auth-changing-password');
      passwordInput.focus();
      return;
    }

    page.classList.remove('auth-changing-password');
    if (nextMode === 'register') {
      submitLabel.textContent = 'Create my account';
    } else {
      form.querySelector('[data-password-label]').textContent = 'Password';
      submitLabel.textContent = 'Sign in';
      switcher.hidden = false;
    }
  }

  async function api(url, body) {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || 'Something went wrong. Please try again.');
    return result;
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
    const values = Object.fromEntries(new FormData(form).entries());
    if ((mode === 'register' || mode === 'change-password') && values.password.length < 8) {
      showMessage('Choose a password with at least 8 characters.', true);
      return;
    }
    if ((mode === 'register' || mode === 'change-password') && values.password !== values.confirmPassword) {
      showMessage('Those passwords do not match.', true);
      return;
    }

    submitButton.disabled = true;
    message.hidden = true;
    try {
      if (mode === 'register') {
        const result = await api('/api/auth/signup', {
          email: values.email.trim(),
          password: values.password,
          fullName: values.fullName.trim(),
          country: values.country
        });
        form.reset();
        showMessage(result.message);
        if (signInAfterRegister) signInAfterRegister.hidden = false;
        return;
      }

      if (mode === 'change-password') {
        const result = await api('/api/auth/change-password', { password: values.password });
        window.location.assign(result.redirect || '/dashboard');
        return;
      }

      const result = await api('/api/auth/login', {
        email: values.email.trim(),
        password: values.password
      });
      if (result.user.must_change_password) {
        setMode('change-password');
        showMessage('Your temporary password was accepted. Set a new password to continue.');
        return;
      }
      window.location.assign(result.redirect || '/dashboard');
    } catch (error) {
      showMessage(error.message, true);
    } finally {
      submitButton.disabled = !config.configured;
    }
  });

  if (config.forcePasswordChange) setMode('change-password');
  else if (mode === 'login') form.elements.email.focus({ preventScroll: true });
})();
