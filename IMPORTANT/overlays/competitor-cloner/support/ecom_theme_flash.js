/** Instant theme apply — run synchronously in &lt;head&gt; before paint. */
(function () {
  try {
    var mode = localStorage.getItem('ecom_ui_theme_mode') || 'system';
    var resolved = mode;
    if (mode === 'system') {
      resolved = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    } else if (mode !== 'light' && mode !== 'dark') {
      mode = 'system';
      resolved = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    var root = document.documentElement;
    root.setAttribute('data-theme', resolved);
    root.setAttribute('data-theme-mode', mode);
    root.style.colorScheme = resolved;
  } catch (_) {}
})();
