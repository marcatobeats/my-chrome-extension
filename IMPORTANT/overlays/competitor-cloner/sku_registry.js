/**
 * Per-item / per-draft-tab SKU registry — parallel clone safe (no shared global SKU).
 */
const CloneSkuRegistry = (function () {
  const ITEM_KEY = 'clone_sku_by_item';
  const DRAFT_TAB_KEY = 'clone_sku_by_draft_tab';
  const draftByTab = new Map();

  function encodeFromAsin(asin) {
    const a = String(asin || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{10}$/i.test(a)) return '';
    try {
      return btoa(a);
    } catch (_) {
      return '';
    }
  }

  function canonicalSku(sku, asin) {
    const fromAsin = encodeFromAsin(asin);
    if (fromAsin) return fromAsin.slice(0, 50);
    const label = String(sku || '').trim().slice(0, 50);
    if (!label || label === '[object Object]' || /^\[object/i.test(label)) return '';
    return label;
  }

  async function readItemMap() {
    const data = await chrome.storage.local.get(ITEM_KEY);
    return data[ITEM_KEY] || {};
  }

  async function writeItemMap(map) {
    await chrome.storage.local.set({ [ITEM_KEY]: map });
  }

  async function readDraftMap() {
    const data = await chrome.storage.local.get(DRAFT_TAB_KEY);
    return data[DRAFT_TAB_KEY] || {};
  }

  async function writeDraftMap(map) {
    await chrome.storage.local.set({ [DRAFT_TAB_KEY]: map });
  }

  async function setItemSku(itemNumber, sku, asin, imageUrl) {
    const id = String(itemNumber || '').trim();
    const amazonAsin = String(asin || '').trim().toUpperCase();
    const label = canonicalSku(sku, amazonAsin);
    const previewUrl = String(imageUrl || '').trim();
    if (!id || !label || !amazonAsin) return { ok: false };

    const map = await readItemMap();
    map[id] = { sku: label, asin: amazonAsin, imageUrl: previewUrl, ts: Date.now() };
    await writeItemMap(map);
    return { ok: true, itemNumber: id, sku: label, asin: amazonAsin, imageUrl: previewUrl };
  }

  async function getItemSku(itemNumber) {
    const id = String(itemNumber || '').trim();
    if (!id) return { ok: false };
    const map = await readItemMap();
    const hit = map[id];
    if (!hit?.sku) return { ok: false };
    return {
      ok: true,
      itemNumber: id,
      sku: canonicalSku(hit.sku, hit.asin) || hit.sku,
      asin: String(hit.asin || '').trim().toUpperCase(),
      imageUrl: hit.imageUrl || '',
    };
  }

  async function bindDraftSku(draftTabId, itemNumber, sku, asin, imageUrl) {
    const tabId = Number(draftTabId);
    if (!tabId) return { ok: false };
    const amazonAsin = String(asin || '').trim().toUpperCase();
    const label = canonicalSku(sku, amazonAsin);
    const previewUrl = String(imageUrl || '').trim();
    const itemId = String(itemNumber || '').trim();
    if (!label || !amazonAsin) return { ok: false };

    if (itemId) {
      await setItemSku(itemId, label, amazonAsin, previewUrl);
    }

    const hit = {
      itemNumber: itemId,
      sku: label,
      asin: amazonAsin,
      imageUrl: previewUrl,
      boundAt: Date.now(),
    };
    draftByTab.set(tabId, hit);

    const map = await readDraftMap();
    map[String(tabId)] = hit;
    await writeDraftMap(map);

    return { ok: true, draftTabId: tabId, ...hit };
  }

  async function getDraftSkuForTab(tabId) {
    const id = Number(tabId);
    if (!id) return { ok: false };

    let hit = draftByTab.get(id);
    if (!hit?.sku) {
      const map = await readDraftMap();
      hit = map[String(id)];
      if (hit?.sku) draftByTab.set(id, hit);
    }
    if (!hit?.sku) return { ok: false };

    const asin = String(hit.asin || '').trim().toUpperCase();
    const sku = canonicalSku(hit.sku, asin) || hit.sku;
    return { ok: true, draftTabId: id, itemNumber: hit.itemNumber || '', sku, asin, imageUrl: hit.imageUrl || '' };
  }

  function unbindDraftTab(tabId) {
    const id = Number(tabId);
    draftByTab.delete(id);
    readDraftMap().then((map) => {
      if (!map[String(id)]) return;
      delete map[String(id)];
      return writeDraftMap(map);
    });
  }

  async function clearSession() {
    draftByTab.clear();
    await chrome.storage.local.set({ [ITEM_KEY]: {}, [DRAFT_TAB_KEY]: {} });
  }

  chrome.tabs.onRemoved.addListener((tabId) => {
    unbindDraftTab(tabId);
  });

  return {
    setItemSku,
    getItemSku,
    bindDraftSku,
    getDraftSkuForTab,
    unbindDraftTab,
    clearSession,
  };
})();
