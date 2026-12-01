(() => {
  const showLoader = () => {
    if (document.querySelector('.site-loader')) return;
    const loader = document.createElement('div');
    loader.className = 'site-loader';
    loader.setAttribute('role', 'status');
    loader.setAttribute('aria-live', 'polite');
    loader.setAttribute('aria-label', 'Loading page');
    loader.innerHTML = '<span class="site-loader__mark" aria-hidden="true"><span></span></span><strong>Please wait</strong><small>Preparing your Comboni Connect experience</small>';
    document.body.append(loader);
    document.documentElement.classList.add('site-is-loading');
    document.body.setAttribute('aria-busy', 'true');

    window.setTimeout(() => {
      loader.classList.add('is-leaving');
      loader.addEventListener('transitionend', () => loader.remove(), { once: true });
      window.setTimeout(() => {
        document.documentElement.classList.remove('site-is-loading');
        document.body.removeAttribute('aria-busy');
        loader.remove();
      }, 400);
    }, 2100);
  };

  showLoader();
  window.addEventListener('pageshow', event => {
    if (event.persisted) showLoader();
  });
})();
