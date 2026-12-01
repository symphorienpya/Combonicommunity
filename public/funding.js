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

  const savedSearchRoot = document.querySelector('[data-saved-searches]');
  if (savedSearchRoot) {
    const savedList = savedSearchRoot.querySelector('[data-saved-search-list]');
    const savedMessage = savedSearchRoot.querySelector('[data-saved-search-message]');
    const savedForm = document.getElementById('saved-search-form');
    const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[character]));

    async function savedSearchRequest(url, options = {}) {
      const response = await fetch(url, {
        ...options,
        headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
        body: options.body && typeof options.body !== 'string' ? JSON.stringify(options.body) : options.body
      });
      const result = await response.json().catch(() => ({}));
      if (response.status === 401) {
        window.location.assign('/login');
        throw new Error('Your session has ended. Please sign in again.');
      }
      if (!response.ok) throw new Error(result.error || 'Unable to update saved searches.');
      return result;
    }

    function renderSavedSearches(items) {
      if (!items.length) {
        savedList.innerHTML = '<span>No saved searches yet.</span>';
        return;
      }
      savedList.innerHTML = items.map((item) => {
        const parameters = new URLSearchParams(item.filters);
        const href = `/funding?${parameters.toString()}`;
        return `<div class="saved-search-item"><a href="${escapeHtml(href)}">${escapeHtml(item.name)}</a><button type="button" class="button button-outline button-small" data-remove-saved-search="${escapeHtml(item.id)}" aria-label="Remove saved search ${escapeHtml(item.name)}">Remove</button></div>`;
      }).join('');
    }

    async function loadSavedSearches() {
      const result = await savedSearchRequest('/api/saved-searches');
      renderSavedSearches(result.saved_searches || []);
    }

    savedForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const button = savedForm.querySelector('button[type="submit"]');
      button.disabled = true;
      savedMessage.hidden = true;
      const filters = Object.fromEntries([...new FormData(document.querySelector('.funding-filters')).entries()]
        .filter(([, value]) => typeof value === 'string' && value !== ''));
      try {
        await savedSearchRequest('/api/saved-searches', {
          method: 'POST',
          body: { name: savedForm.elements.name.value, filters }
        });
        savedForm.reset();
        savedMessage.textContent = 'Search saved.';
        savedMessage.hidden = false;
        await loadSavedSearches();
      } catch (error) {
        savedMessage.textContent = error.message;
        savedMessage.classList.add('error');
        savedMessage.hidden = false;
      } finally {
        button.disabled = false;
      }
    });

    savedList.addEventListener('click', async (event) => {
      const button = event.target.closest('[data-remove-saved-search]');
      if (!button) return;
      button.disabled = true;
      try {
        await savedSearchRequest(`/api/saved-searches/${encodeURIComponent(button.dataset.removeSavedSearch)}`, { method: 'DELETE' });
        await loadSavedSearches();
      } catch (error) {
        savedMessage.textContent = error.message;
        savedMessage.classList.add('error');
        savedMessage.hidden = false;
        button.disabled = false;
      }
    });

    loadSavedSearches().catch((error) => {
      savedMessage.textContent = error.message;
      savedMessage.classList.add('error');
      savedMessage.hidden = false;
    });
  }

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
