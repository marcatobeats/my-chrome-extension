/** Hide page before first paint when arriving from tool loader. */
(function () {
  try {
    if (/tool_loader\.html/i.test(location.pathname || '')) return;
    if (sessionStorage.getItem('ecom_tool_enter') !== '1') return;

    var root = document.documentElement;
    root.classList.add('ecom-enter-pending');

    var style = document.createElement('style');
    style.id = 'ecom-enter-styles';
    style.textContent =
      'html.ecom-enter-pending body{opacity:0!important}' +
      'html.ecom-enter-play body{animation:ecom-page-enter .7s cubic-bezier(.4,0,.2,1) forwards}' +
      '@keyframes ecom-page-enter{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:translateY(0)}}' +
      '@media (prefers-reduced-motion:reduce){html.ecom-enter-play body{animation:none!important;opacity:1!important;transform:none!important}}';
    (document.head || root).appendChild(style);
  } catch (_) {}
})();
