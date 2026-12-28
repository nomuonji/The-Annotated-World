// Measure public production pages only. Never send URL queries or fragments.
(function () {
  'use strict';
  const measurements = {
  "the-annotated-world.pages.dev": "G-CGV6ENKZBM"
};

  const id = measurements[window.location.hostname];
  if (!id) return;
  const key = 'site-analytics-disabled-v1';
  let disabled = false;
  let started = false;
  try { disabled = window.localStorage.getItem(key) === 'yes'; } catch {}
  window['ga-disable-' + id] = disabled;

  function start() {
    if (started || disabled) return;
    started = true;
    window.dataLayer = window.dataLayer || [];
    function gtag() { window.dataLayer.push(arguments); }
    let referrer = '';
    try { if (document.referrer) referrer = new URL(document.referrer).origin + '/'; } catch {}
    gtag('js', new Date());
    gtag('config', id, {
      page_location: window.location.origin + window.location.pathname,
      page_referrer: referrer,
      cookie_domain: 'none',
      allow_google_signals: false,
      allow_ad_personalization_signals: false
    });
    const tag = document.createElement('script');
    tag.async = true;
    tag.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(id);
    document.head.appendChild(tag);
  }

  if (!disabled) start();
  document.addEventListener('DOMContentLoaded', function () {
    const controls = document.querySelectorAll('[data-analytics-disable]');
    for (const control of controls) {
      control.checked = disabled;
      control.addEventListener('change', function () {
        disabled = control.checked;
        window['ga-disable-' + id] = disabled;
        try {
          if (disabled) window.localStorage.setItem(key, 'yes');
          else window.localStorage.removeItem(key);
        } catch {}
        if (!disabled) start();
      });
    }
  });
})();
