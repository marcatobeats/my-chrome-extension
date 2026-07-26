/** Inject per-tab SKU into draft pages (sessionStorage + content message). */
async function pushDraftSkuToTab(tabId, payload) {
  const tab = Number(tabId);
  if (!tab || !payload?.sku || !payload?.asin) return;
  const data = {
    sku: String(payload.sku).trim(),
    asin: String(payload.asin).trim().toUpperCase(),
    itemNumber: String(payload.itemNumber || '').trim(),
  };
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab },
      func: (p) => {
        try {
          sessionStorage.setItem('ecom_clone_draft_sku', JSON.stringify(p));
        } catch (_) {}
        globalThis.__ecomCloneDraftSku = p;
      },
      args: [data],
    });
  } catch (_) {}
  try {
    await chrome.tabs.sendMessage(tab, {
      type: 'store_cloner_init_sku',
      sku: data.sku,
      asin: data.asin,
      itemNumber: data.itemNumber,
      imageUrl: payload.imageUrl || '',
      lock: true,
    });
  } catch (_) {}
}
