/**
 * Per-tab draft SKU — sessionStorage survives content script load order.
 */
(function (root) {
  const KEY = 'ecom_clone_draft_sku';

  function read() {
    try {
      const raw = sessionStorage.getItem(KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      const asin = String(data?.asin || '').trim().toUpperCase();
      const sku = String(data?.sku || '').trim();
      if (!asin || !sku) return null;
      return {
        sku,
        asin,
        itemNumber: String(data.itemNumber || '').trim(),
      };
    } catch (_) {
      return null;
    }
  }

  function write(data) {
    if (!data?.asin || !data?.sku) return;
    try {
      sessionStorage.setItem(
        KEY,
        JSON.stringify({
          sku: String(data.sku).trim(),
          asin: String(data.asin).trim().toUpperCase(),
          itemNumber: String(data.itemNumber || '').trim(),
        })
      );
    } catch (_) {}
    root.__ecomCloneDraftSku = {
      sku: String(data.sku).trim(),
      asin: String(data.asin).trim().toUpperCase(),
      itemNumber: String(data.itemNumber || '').trim(),
    };
  }

  function sourceItemFromUrl(href) {
    const u = String(href || location.href || '');
    const m =
      u.match(/[?&]itemId=(\d{6,})/i) ||
      u.match(/[?&]item=(\d{6,})/i) ||
      u.match(/\/itm\/(?:[^/?#]+\/)?(\d{6,})/i);
    return m?.[1] || '';
  }

  root.EcomDraftSkuSession = { read, write, sourceItemFromUrl, KEY };
})(typeof globalThis !== 'undefined' ? globalThis : self);
