(() => {
  const bannerWrap = document.querySelector('[data-campaign-ad-banner-wrap]');
  const banner = document.querySelector('[data-campaign-ad-banner]');
  const feedWrap = document.querySelector('[data-campaign-ad-feed-wrap]');
  const feed = document.querySelector('[data-campaign-ad-feed]');
  const status = document.querySelector('[data-campaign-ad-live-status]');
  if (!bannerWrap || !banner || !feedWrap || !feed || !status) return;

  const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[character]));

  function safeUrl(value) {
    if (typeof value !== 'string' || !value.trim()) return '';
    try {
      const url = new URL(value, window.location.origin);
      return ['https:', 'http:'].includes(url.protocol) ? url.href : '';
    } catch {
      return '';
    }
  }

  function imageMarkup(url, className) {
    const safeImageUrl = safeUrl(url);
    const classAttribute = className ? ` class="${className}"` : '';
    return safeImageUrl
      ? `<img${classAttribute} src="${escapeHtml(safeImageUrl)}" alt="" loading="lazy">`
      : '';
  }

  function actionMarkup(ad) {
    const targetUrl = safeUrl(ad.target_url);
    return targetUrl
      ? `<a class="button button-primary button-small" href="${escapeHtml(targetUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(ad.cta_label || 'Learn more')} <span aria-hidden="true">↗</span></a>`
      : '';
  }

  function label(ad) {
    return ad.campaign_type === 'external' ? 'Sponsored partner' : 'Comboni campaign';
  }

  function renderBanner(ad) {
    return `<article class="campaign-ad-banner">
      <div class="campaign-ad-banner-art">${imageMarkup(ad.image_url, '') || '<span aria-hidden="true">✳</span>'}</div>
      <div class="campaign-ad-banner-copy">
        <span class="campaign-ad-label">${escapeHtml(ad.campaign_type === 'external' ? 'Sponsored partner' : 'Featured Comboni campaign')}</span>
        <h2>${escapeHtml(ad.title)}</h2><p>${escapeHtml(ad.message)}</p>${actionMarkup(ad)}
      </div>
    </article>`;
  }

  function renderCard(ad) {
    return `<article class="campaign-ad-card">
      ${imageMarkup(ad.image_url, 'campaign-ad-card-image')}
      <div class="campaign-ad-card-copy">
        <span class="campaign-ad-label">${escapeHtml(label(ad))}</span>
        <h3>${escapeHtml(ad.title)}</h3><p>${escapeHtml(ad.message)}</p>${actionMarkup(ad)}
      </div>
    </article>`;
  }

  function renderAds(campaignAds) {
    const ads = Array.isArray(campaignAds) ? campaignAds : [];
    bannerWrap.hidden = ads.length === 0;
    feedWrap.hidden = ads.length === 0;
    banner.innerHTML = ads.length ? renderBanner(ads[0]) : '';
    feed.innerHTML = ads.map(renderCard).join('');
  }

  async function refreshAds() {
    const response = await fetch('/api/campaign-ads/live', { cache: 'no-store' });
    const result = await response.json().catch(() => ({}));
    if (response.status === 401) {
      window.location.assign('/login');
      throw new Error('Your session has ended. Please sign in again.');
    }
    if (!response.ok) throw new Error(result.error || 'Campaign ads could not be refreshed.');
    renderAds(result.campaignAds);
    if (result.available === false) {
      status.textContent = 'Campaigns are unavailable; an administrator must apply the Supabase schema.';
    }
  }

  function showRefreshError(error) {
    status.textContent = 'Could not refresh campaigns; automatic retry is active.';
    console.warn('Campaign ads refresh failed:', error.message);
  }

  const source = new EventSource('/api/campaign-ads/events');
  source.addEventListener('campaign-ads-connection', (event) => {
    const connection = JSON.parse(event.data);
    status.textContent = connection.connected
      ? 'Live campaign updates connected'
      : 'Campaigns refresh automatically while live updates reconnect';
  });
  source.addEventListener('campaign-ads-updated', () => {
    refreshAds().catch(showRefreshError);
  });
  source.onerror = () => {
    status.textContent = 'Live updates reconnecting; automatic refresh remains active';
  };

  const refreshTimer = window.setInterval(() => {
    if (!document.hidden) refreshAds().catch(showRefreshError);
  }, 30000);
  refreshAds().catch(showRefreshError);
  window.addEventListener('pagehide', () => {
    source.close();
    window.clearInterval(refreshTimer);
  }, { once: true });
})();
