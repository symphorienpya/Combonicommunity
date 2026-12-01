(() => {
  const profileForm = document.getElementById('profile-form');
  const passwordForm = document.getElementById('password-form');

  async function send(url, options) {
    const response = await fetch(url, {
      ...options,
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) }
    });
    const result = await response.json().catch(() => ({}));
    if (response.status === 401) {
      window.location.assign('/login');
      throw new Error('Your session has ended. Please sign in again.');
    }
    if (!response.ok) throw new Error(result.error || `Request failed (HTTP ${response.status}).`);
    return result;
  }

  function showMessage(element, message, isError = false) {
    element.textContent = message;
    element.classList.toggle('error', isError);
    element.hidden = false;
  }

  profileForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = profileForm.querySelector('button[type="submit"]');
    const message = document.getElementById('profile-message');
    button.disabled = true;
    message.hidden = true;
    try {
      const values = Object.fromEntries(new FormData(profileForm).entries());
      const result = await send('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          full_name: values.full_name,
          organization: values.organization,
          country: values.country,
          timezone: values.timezone,
          notification_preferences: { in_app: profileForm.elements.in_app_notifications.checked }
        })
      });
      document.querySelectorAll('.platform-user > span').forEach((element) => {
        element.textContent = result.profile.full_name || result.profile.email;
      });
      showMessage(message, 'Profile saved.');
    } catch (error) {
      showMessage(message, error.message, true);
    } finally {
      button.disabled = false;
    }
  });

  passwordForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = passwordForm.querySelector('button[type="submit"]');
    const message = document.getElementById('password-message');
    const values = Object.fromEntries(new FormData(passwordForm).entries());
    if (values.password !== values.confirm_password) {
      showMessage(message, 'The new passwords do not match.', true);
      return;
    }
    button.disabled = true;
    message.hidden = true;
    try {
      const result = await send('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify(values)
      });
      passwordForm.reset();
      showMessage(message, [
        'Password updated. Your other sessions may need to sign in again.',
        result.warning
      ].filter(Boolean).join(' '), Boolean(result.warning));
    } catch (error) {
      showMessage(message, error.message, true);
    } finally {
      button.disabled = false;
    }
  });

  const logoutButton = document.getElementById('logout-button');
  logoutButton?.addEventListener('click', async () => {
    logoutButton.disabled = true;
    try {
      await send('/api/auth/logout', { method: 'POST', body: '{}' });
    } finally {
      window.location.assign('/login');
    }
  });
})();
