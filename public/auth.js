(() => {
  const config = window.AUTH_PAGE;
  const form = document.querySelector('[data-form="login"]');
  const message = document.querySelector('[data-auth-message]');
  const submitButton = form.querySelector('.auth-submit');
  const submitLabel = form.querySelector('[data-submit-label]');
  const title = document.querySelector('[data-auth-title]');
  const description = document.querySelector('[data-auth-description]');
  const eyebrow = document.querySelector('[data-auth-eyebrow]');
  const emailField = form.querySelector('[data-email-field]');
  const confirmPasswordField = form.querySelector('[data-confirm-password-field]');
  const passwordLabel = form.querySelector('[data-password-label]');
  const hash = new URLSearchParams(window.location.hash.slice(1));
  let invitation = hash.get('type') === 'invite' && hash.get('access_token') && hash.get('refresh_token');
  let passwordChange = Boolean(config.forcePasswordChange);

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
    if ((invitation || passwordChange) && form.elements.password.value !== form.elements.confirm_password.value) {
      showMessage('Passwords do not match. Please enter the same password twice.', true);
      return;
    }
    submitButton.disabled = true;
    message.hidden = true;
    try {
      const endpoint = invitation
        ? '/api/auth/accept-invitation'
        : passwordChange ? '/api/auth/change-password' : '/api/auth/login';
      const payload = invitation
        ? {
            access_token: hash.get('access_token'),
            refresh_token: hash.get('refresh_token'),
            password: form.elements.password.value
          }
        : passwordChange
          ? {
              password: form.elements.password.value,
              confirm_password: form.elements.confirm_password.value
            }
        : {
            email: form.elements.email.value.trim(),
            password: form.elements.password.value
          };
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Unable to sign in. Please try again.');
      if (invitation) {
        window.history.replaceState({}, document.title, '/login?invitation=accepted');
        invitation = false;
        showMessage(result.message || 'Password created. Please sign in.', false);
        form.reset();
        form.elements.email.value = result.email || '';
        emailField.hidden = false;
        form.elements.email.required = true;
        confirmPasswordField.hidden = true;
        form.elements.confirm_password.required = false;
        form.elements.password.autocomplete = 'current-password';
        passwordLabel.textContent = 'Password';
        title.textContent = 'Welcome back.';
        description.textContent = 'Sign in with your email address and new password.';
        eyebrow.textContent = 'INVITATION ACCEPTED';
        submitLabel.textContent = 'Sign in';
        form.elements.email.focus();
        return;
      }
      if (passwordChange) {
        passwordChange = false;
        window.location.assign(result.redirect || '/dashboard');
        return;
      }
      window.location.assign(result.redirect || '/');
    } catch (error) {
      showMessage(error.message, true);
    } finally {
      submitButton.disabled = !config.configured;
      submitLabel.textContent = invitation ? 'Create password' : passwordChange ? 'Change password' : 'Sign in';
    }
  });

  if (new URLSearchParams(window.location.search).has('invite')) {
    showMessage('This platform is invitation-only. Ask your administrator to invite your email address.');
  }
  if (new URLSearchParams(window.location.search).get('invitation') === 'accepted') {
    showMessage('Your password was created. Sign in below.', false);
  }
  if (invitation) {
    emailField.hidden = true;
    form.elements.email.required = false;
    confirmPasswordField.hidden = false;
    form.elements.confirm_password.required = true;
    form.elements.password.autocomplete = 'new-password';
    passwordLabel.textContent = 'Create password';
    title.textContent = 'Create your password.';
    description.textContent = 'Confirm a password to activate your invitation, then sign in.';
    eyebrow.textContent = 'YOU HAVE BEEN INVITED';
    submitLabel.textContent = 'Create password';
    form.elements.password.focus({ preventScroll: true });
  } else if (passwordChange) {
    emailField.hidden = true;
    form.elements.email.required = false;
    confirmPasswordField.hidden = false;
    form.elements.confirm_password.required = true;
    form.elements.password.minLength = 12;
    form.elements.confirm_password.minLength = 12;
    form.elements.password.autocomplete = 'new-password';
    form.elements.password.placeholder = 'Choose at least 12 characters';
    form.elements.confirm_password.placeholder = 'Enter your new password again';
    passwordLabel.textContent = 'New password';
    title.textContent = 'Choose a new password.';
    description.textContent = 'Change your temporary password to continue to your member dashboard. Use at least 12 characters.';
    eyebrow.textContent = 'FIRST SIGN-IN SECURITY';
    submitLabel.textContent = 'Change password';
    form.elements.password.focus({ preventScroll: true });
  } else if (config.configured) {
    form.elements.email.focus({ preventScroll: true });
  }
})();
