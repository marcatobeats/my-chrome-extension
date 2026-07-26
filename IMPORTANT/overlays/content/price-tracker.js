/**
 * Price Tracker overlay — visual shell only.
 * Adds a body class; does not move nodes or change vendor behavior.
 */
(function () {
  function boot() {
    document.body.classList.add('overlay-price-tracker');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
