/** Competitor Cloner — uses global EcomTheme. */
(function () {
  if (globalThis.EcomTheme) {
    globalThis.EcomTheme.init().catch(() => {});
  }
})();
