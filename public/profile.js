(() => {
  const profileForm = document.getElementById('profile-form');
  const passwordForm = document.getElementById('password-form');
  const avatarForm = document.getElementById('avatar-form');

  async function send(url, options) {
    const headers = { ...(options.headers || {}) };
    if (!(options.body instanceof FormData) && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    const response = await fetch(url, {
      ...options,
      headers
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

  function updateAvatar(url) {
    const preview = document.getElementById('profile-avatar-preview');
    const placeholder = document.getElementById('profile-avatar-placeholder');
    const removeButton = document.getElementById('remove-avatar-button');
    if (url) {
      preview.src = url;
      preview.hidden = false;
      placeholder.hidden = true;
      removeButton.hidden = false;
    } else {
      preview.removeAttribute('src');
      preview.hidden = true;
      placeholder.hidden = false;
      removeButton.hidden = true;
    }
  }

  avatarForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = avatarForm.querySelector('button[type="submit"]');
    const message = document.getElementById('avatar-message');
    button.disabled = true;
    message.hidden = true;
    try {
      const result = await send('/api/profile/avatar', {
        method: 'POST',
        body: new FormData(avatarForm)
      });
      if (typeof result.avatar_url !== 'string' || !result.avatar_url) {
        throw new Error('The picture was saved but its preview could not be loaded. Reload your profile to try again.');
      }
      updateAvatar(result.avatar_url);
      avatarForm.reset();
      showMessage(message, [
        'Profile picture updated.',
        result.warning
      ].filter(Boolean).join(' '), Boolean(result.warning));
    } catch (error) {
      showMessage(message, error.message, true);
    } finally {
      button.disabled = false;
    }
  });

  document.getElementById('remove-avatar-button').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    const message = document.getElementById('avatar-message');
    button.disabled = true;
    message.hidden = true;
    try {
      const result = await send('/api/profile/avatar', { method: 'DELETE' });
      updateAvatar(null);
      showMessage(message, [
        'Profile picture removed.',
        result.warning
      ].filter(Boolean).join(' '), Boolean(result.warning));
    } catch (error) {
      showMessage(message, error.message, true);
    } finally {
      button.disabled = false;
    }
  });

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
