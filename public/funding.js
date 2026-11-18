(() => {
  function showToast(text, isError = false) {
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = text;
    toast.classList.toggle('error', isError);
    toast.classList.add('visible');
    window.setTimeout(() => {
      toast.classList.remove('visible', 'error');
    }, 2600);
  }

  document.querySelectorAll('[data-result-view]').forEach((button) => {
    button.addEventListener('click', () => {
      const listView = button.dataset.resultView === 'list';
      const grid = document.querySelector('[data-record-grid]');
      if (!grid) return;
      grid.classList.toggle('record-list', listView);
      document.querySelectorAll('[data-result-view]').forEach((toggle) => {
        const selected = toggle === button;
        toggle.classList.toggle('selected', selected);
        toggle.setAttribute('aria-pressed', String(selected));
      });
    });
  });

  document.querySelectorAll('[data-favourite-id]').forEach((button) => {
    button.addEventListener('click', async () => {
      const id = decodeURIComponent(button.dataset.favouriteId);
      const wasSaved = button.getAttribute('aria-pressed') === 'true';
      button.disabled = true;
      try {
        const response = await fetch(`/api/records/${encodeURIComponent(id)}/favourite`, {
          method: wasSaved ? 'DELETE' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{}'
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || 'Unable to update your favourites.');
        if (window.location.pathname === '/favourites') {
          window.location.reload();
          return;
        }
        const saved = Boolean(result.favourited);
        button.classList.toggle('is-favourite', saved);
        button.setAttribute('aria-pressed', String(saved));
        button.setAttribute('aria-label', saved ? 'Remove from favourites' : 'Save to favourites');
        button.title = saved ? 'Remove from favourites' : 'Save to favourites';
        button.querySelector('span').textContent = saved ? '♥' : '♡';
        showToast(saved ? 'Added to favourites.' : 'Removed from favourites.');
      } catch (error) {
        showToast(error.message, true);
      } finally {
        button.disabled = false;
      }
    });
  });

  const logoutButton = document.getElementById('logout-button');
  if (logoutButton) {
    logoutButton.addEventListener('click', async () => {
      logoutButton.disabled = true;
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{}'
        });
      } finally {
        window.location.assign('/login');
      }
    });
  }
})();
