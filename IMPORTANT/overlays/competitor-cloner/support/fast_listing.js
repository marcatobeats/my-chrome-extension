/**
 * Competitor Cloner must use stock's normal List To Ebay path (form fill + progress UI).
 * The 8x fast path writes straight to the draft API and skips item specifics + toasts.
 */
(function (global) {
  const KEY = 'fastListingEnabled';

  async function ensureNormalListingMode() {
    const area = typeof chrome !== 'undefined' ? chrome.storage?.local : null;
    if (!area?.set) return false;
    await area.set({ [KEY]: false });
    return true;
  }

  global.EcomFastListing = { KEY, ensureNormalListingMode };
})(typeof globalThis !== 'undefined' ? globalThis : self);
