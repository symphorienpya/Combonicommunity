(() => {
  const config = window.COMBONI;
  const cards = [...document.querySelectorAll('.opportunity-card')];
  const search = document.getElementById('search-input');
  const country = document.getElementById('country-filter');
  const resultCount = document.getElementById('results-count');
  const showingCount = document.getElementById('showing-count');
  const emptyState = document.getElementById('empty-state');
  const toast = document.getElementById('toast');
  const savedKey = 'comboni-saved-opportunities';
  let activeFilterKind = 'all';
  let activeFilterValue = 'all';
  let selectedOpportunity = null;
  let toastTimer;

  const getSaved = () => {
    try {
      const saved = JSON.parse(localStorage.getItem(savedKey) || '[]');
      return Array.isArray(saved) ? saved : [];
    }
    catch { return []; }
  };
  const showToast = (message, isError = false) => {
    toast.textContent = message;
    toast.classList.toggle('error', isError);
    toast.classList.add('visible');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove('visible'), 3600);
  };
  const api = async (url, options = {}) => {
    const response = await fetch(url, {
      ...options,
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      body: options.body && typeof options.body !== 'string' ? JSON.stringify(options.body) : options.body
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || 'Something went wrong. Please try again.');
    return result;
  };

  const recordTypeFor = (type) => {
    const normalizedType = typeof type === 'string' ? type.toLowerCase() : '';
    if (normalizedType.includes('fellowship') || normalizedType.includes('award')) return 'fellowship';
    if (normalizedType.includes('search platform')) return 'platform';
    return 'funder';
  };
  const updateSidebarCounts = (opportunities) => {
    const counts = {
      all: opportunities.length,
      funder: 0,
      fellowship: 0,
      platform: 0,
      pastoral: 0,
      development: 0,
      charity: 0,
      emergency: 0,
      saved: 0
    };
    opportunities.forEach((opportunity) => {
      const recordType = opportunity.recordType || recordTypeFor(opportunity.type);
      counts[recordType] += 1;
      const category = String(opportunity.category || '').toLowerCase();
      if (Object.hasOwn(counts, category)) counts[category] += 1;
    });
    const saved = new Set(getSaved().map(String));
    counts.saved = opportunities.filter((opportunity) => saved.has(String(opportunity.id))).length;
    document.querySelectorAll('[data-count-for]').forEach((count) => {
      count.textContent = String(counts[count.dataset.countFor] || 0);
    });
  };

  const applyFilters = () => {
    const query = search.value.trim().toLowerCase();
    const selectedCountry = country.value;
    let visible = 0;
    cards.forEach((card) => {
      const matchesFilter = activeFilterKind === 'all'
        || (activeFilterKind === 'record-type' && card.dataset.recordType === activeFilterValue)
        || (activeFilterKind === 'category' && card.dataset.category === activeFilterValue)
        || (activeFilterKind === 'saved' && getSaved().includes(card.dataset.id));
      const matches = matchesFilter
        && (!selectedCountry || card.dataset.country === selectedCountry)
        && (!query || card.dataset.search.includes(query));
      card.hidden = !matches;
      if (matches) visible += 1;
    });
    resultCount.textContent = `${visible} ${visible === 1 ? 'opportunity' : 'opportunities'}`;
    showingCount.textContent = String(visible);
    emptyState.hidden = visible !== 0;
  };

  document.querySelectorAll('.sidebar-filter').forEach((filter) => {
    filter.addEventListener('click', () => {
      document.querySelectorAll('.sidebar-filter').forEach((item) => {
        const active = item === filter;
        item.classList.toggle('active', active);
        item.setAttribute('aria-pressed', String(active));
      });
      activeFilterKind = filter.dataset.filterKind;
      activeFilterValue = filter.dataset.filterValue;
      applyFilters();
    });
  });
  search.addEventListener('input', applyFilters);
  country.addEventListener('change', applyFilters);
  document.getElementById('clear-filters').addEventListener('click', () => {
    search.value = '';
    country.value = '';
    activeFilterKind = 'all';
    activeFilterValue = 'all';
    document.querySelectorAll('.sidebar-filter').forEach((filter) => {
      const active = filter.dataset.filterKind === 'all';
      filter.classList.toggle('active', active);
      filter.setAttribute('aria-pressed', String(active));
    });
    applyFilters();
  });
  updateSidebarCounts(config.opportunities);

  cards.forEach((card) => {
    const saveButton = card.querySelector('.save-button');
    const isSaved = getSaved().includes(card.dataset.id);
    saveButton.classList.toggle('saved', isSaved);
    saveButton.setAttribute('aria-pressed', String(isSaved));
    saveButton.addEventListener('click', () => {
      const saved = getSaved();
      const index = saved.indexOf(card.dataset.id);
      if (index >= 0) {
        saved.splice(index, 1);
        saveButton.classList.remove('saved');
        saveButton.setAttribute('aria-pressed', 'false');
        showToast('Removed from your saved opportunities.');
      } else {
        saved.push(card.dataset.id);
        saveButton.classList.add('saved');
        saveButton.setAttribute('aria-pressed', 'true');
        showToast('Opportunity saved on this device.');
      }
      try { localStorage.setItem(savedKey, JSON.stringify(saved)); }
      catch { showToast('Saved opportunities are unavailable in this browser.', true); }
      updateSidebarCounts(config.opportunities);
      if (activeFilterKind === 'saved') applyFilters();
    });
    card.querySelector('.apply-button').addEventListener('click', () => {
      selectedOpportunity = config.opportunities.find((opportunity) => String(opportunity.id) === card.dataset.id);
      if (!config.user) {
        window.location.assign('/register');
      } else if (config.user.role !== 'user') {
        showToast('Community accounts can apply for opportunities.', true);
      } else {
        submitApplication(card.querySelector('.apply-button'));
      }
    });
    const interestButton = card.querySelector('.interest-button');
    interestButton.addEventListener('click', async () => {
      if (!config.user) {
        window.location.assign('/register');
        return;
      }
      if (config.user.role !== 'user') {
        showToast('Community accounts can express interest in opportunities.', true);
        return;
      }
      interestButton.disabled = true;
      try {
        await api(`/api/opportunities/${encodeURIComponent(interestButton.dataset.interestId)}/interest`, { method: 'POST', body: {} });
        interestButton.textContent = 'Interest shared';
        interestButton.classList.add('interested');
        showToast('The opportunity team can now see your interest.');
      } catch (error) {
        showToast(error.message, true);
        interestButton.disabled = false;
      }
    });
  });

  document.getElementById('sort-button').addEventListener('click', (event) => {
    const grid = document.getElementById('opportunity-grid');
    const ascending = event.currentTarget.dataset.order !== 'deadline';
    event.currentTarget.dataset.order = ascending ? 'deadline' : 'recent';
    event.currentTarget.innerHTML = ascending ? 'Deadline: soonest <span>⌄</span>' : 'Recently added <span>⌄</span>';
    [...grid.children].sort((a, b) => {
      const first = config.opportunities.find((item) => String(item.id) === a.dataset.id);
      const second = config.opportunities.find((item) => String(item.id) === b.dataset.id);
      return ascending
        ? (first?.deadline || '9999').localeCompare(second?.deadline || '9999')
        : cards.indexOf(a) - cards.indexOf(b);
    }).forEach((card) => grid.appendChild(card));
  });
  document.getElementById('browse-countries').addEventListener('click', () => country.focus());

  document.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      search.focus();
    }
  });

  async function submitApplication(button) {
    if (!selectedOpportunity) return;
    button.disabled = true;
    try {
      await api(`/api/opportunities/${encodeURIComponent(selectedOpportunity.id)}/apply`, {
        method: 'POST', body: { message: '' }
      });
      button.textContent = 'Application received';
      showToast('Application received. You can follow its progress from your dashboard.');
    } catch (error) {
      button.disabled = false;
      showToast(error.message, true);
    }
  }

  const logoutButton = document.getElementById('logout-button');
  if (logoutButton) logoutButton.addEventListener('click', async () => {
    try { await api('/api/auth/logout', { method: 'POST' }); window.location.reload(); }
    catch (error) { showToast(error.message, true); }
  });

  if (config.configured) {
    window.setInterval(async () => {
      if (document.hidden) return;
      try {
        const { opportunities } = await api('/api/opportunities');
        updateSidebarCounts(opportunities);
        const currentIds = config.opportunities.map((item) => String(item.id)).sort().join('|');
        const nextIds = opportunities.map((item) => String(item.id)).sort().join('|');
        if (currentIds !== nextIds) window.location.reload();
      } catch (error) {
        console.warn('Opportunity updates could not be checked:', error.message);
      }
    }, 30000);
  }

  const liveStatus = document.querySelector('[data-live-state]');
  const updateLiveStatus = (state) => {
    if (!liveStatus) return;
    const labels = {
      live: 'Live updates',
      connecting: 'Connecting…',
      reconnecting: 'Reconnecting…',
      demo: 'Demo data',
      error: 'Updates unavailable'
    };
    liveStatus.textContent = labels[state] || labels.reconnecting;
    liveStatus.closest('.live-status')?.classList.toggle('is-live', state === 'live');
  };
  if ('EventSource' in window) {
    const opportunityStream = new EventSource('/api/opportunities/stream');
    opportunityStream.addEventListener('status', (event) => {
      updateLiveStatus(JSON.parse(event.data).state);
    });
    opportunityStream.addEventListener('opportunities', (event) => {
      const { opportunities } = JSON.parse(event.data);
      updateSidebarCounts(opportunities);
    });
    opportunityStream.onerror = () => {
      if (config.configured) updateLiveStatus('reconnecting');
    };
  }

  const menuButton = document.querySelector('.mobile-menu');
  menuButton.addEventListener('click', () => {
    const nav = document.querySelector('.main-nav');
    const isOpen = nav.classList.toggle('open');
    menuButton.setAttribute('aria-expanded', String(isOpen));
  });
  document.querySelectorAll('.main-nav a').forEach((link) => {
    link.addEventListener('click', () => {
      document.querySelector('.main-nav').classList.remove('open');
      menuButton.setAttribute('aria-expanded', 'false');
    });
  });

  if (config.user?.role === 'user' && !config.user.must_change_password) {
    api('/api/dashboard').then(({ interests, applications }) => {
      const interestedIds = new Set(interests.map((interest) => String(interest.opportunity_id)));
      document.querySelectorAll('.interest-button').forEach((button) => {
        if (!interestedIds.has(String(button.dataset.interestId))) return;
        button.textContent = 'Interest shared';
        button.classList.add('interested');
        button.disabled = true;
      });
      applications.forEach((application) => {
        const button = document.querySelector(`[data-apply-id="${CSS.escape(String(application.opportunity_id))}"]`);
        if (!button) return;
        button.textContent = `Application ${application.status}`;
        button.disabled = true;
      });
    }).catch((error) => console.warn('Your saved interests could not be loaded:', error.message));
  }
  applyFilters();
})();
