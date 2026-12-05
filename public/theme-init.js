(function () {
  try {
    var t = localStorage.getItem('nk-theme');
    if (t !== 'dark' && t !== 'light') {
      t = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    document.documentElement.setAttribute('data-theme', t);
  } catch (e) {
    document.documentElement.setAttribute('data-theme', 'light');
  }
  try {
    var m = localStorage.getItem('nk-motion');
    if (m === 'on' || m === 'off') {
      document.documentElement.setAttribute('data-motion', m);
    }
  } catch (e) {}

  /* The Chromium-only viewport hint is NOT added here (2026-12-05).
     This file used to append interactive-widget=resizes-content to the viewport
     tag and then delete the duplicate tag React inserts during hydration, with
     a MutationObserver that kept deleting nodes React owns. React then failed
     its next head reconciliation with "removeChild of null", which aborted every
     client transition after a homepage load: the URL changed, the old page
     stayed painted, and the customer had to reload. The tag is now rendered per
     request by generateViewport() in src/app/layout.tsx, so React owns the only
     viewport node and nothing has to be removed. */
})();
