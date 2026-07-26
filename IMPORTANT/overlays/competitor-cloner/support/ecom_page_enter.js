/**
 * Fade-in destination tool pages after cinematic loader handoff.
 */
(function () {
  if (/tool_loader\.html/i.test(location.pathname || '')) return;

  function shouldEnter() {
    try {
      return sessionStorage.getItem('ecom_tool_enter') === '1';
    } catch (_) {
      return false;
    }
  }

  function clearFlag() {
    try {
      sessionStorage.removeItem('ecom_tool_enter');
    } catch (_) {}
  }

  function playEnter() {
    if (!shouldEnter()) return;
    clearFlag();

    var root = document.documentElement;
    if (!root.classList.contains('ecom-enter-pending')) {
      root.classList.add('ecom-enter-pending');
    }

    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        root.classList.add('ecom-enter-play');
        root.classList.remove('ecom-enter-pending');

        window.setTimeout(function () {
          root.classList.remove('ecom-enter-play');
        }, 750);
      });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', playEnter, { once: true });
  } else {
    playEnter();
  }
})();
