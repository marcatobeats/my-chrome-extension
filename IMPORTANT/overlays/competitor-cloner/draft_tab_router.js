/**
 * Pairs List-To-Ebay clicks with draft tabs (parallel-safe) and injects SKU immediately.
 */
const DraftTabRouter = (function () {
  const RESERVE_KEY = 'clone_sku_reservations';
  const reservationBySeed = new Map();
  let installed = false;

  function encodeFromAsin(asin) {
    const a = String(asin || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{10}$/i.test(a)) return '';
    try {
      return btoa(a);
    } catch (_) {
      return '';
    }
  }

  function canonicalPayload(itemNumber, sku, asin, imageUrl) {
    const amazonAsin = String(asin || '').trim().toUpperCase();
    const label = encodeFromAsin(amazonAsin) || String(sku || '').trim().slice(0, 50);
    if (!label || !amazonAsin) return null;
    return {
      itemNumber: String(itemNumber || '').trim(),
      sku: label,
      asin: amazonAsin,
      imageUrl: String(imageUrl || '').trim(),
    };
  }

  function isDraftUrl(url) {
    const u = String(url || '');
    if (!u || /prelist\/identify|prelist\/suggest/i.test(u)) return false;
    return /lstng|\/sl\/list|smart\/create|SellLikeItem/i.test(u);
  }

  function itemIdFromUrl(url) {
    const u = String(url || '');
    const m =
      u.match(/[?&]itemId=(\d{6,})/i) ||
      u.match(/[?&]item=(\d{6,})/i) ||
      u.match(/\/itm\/(?:[^/?#]+\/)?(\d{6,})/i);
    return m?.[1] || '';
  }

  async function readReservations() {
    const data = await chrome.storage.local.get(RESERVE_KEY);
    return data[RESERVE_KEY] || {};
  }

  async function writeReservations(map) {
    await chrome.storage.local.set({ [RESERVE_KEY]: map });
  }

  async function reserve(seedTabId, payload) {
    const seed = Number(seedTabId);
    const canon = canonicalPayload(payload.itemNumber, payload.sku, payload.asin, payload.imageUrl);
    if (!seed || !canon) return { ok: false };

    let windowId = payload.windowId;
    if (!windowId) {
      try {
        const tab = await chrome.tabs.get(seed);
        windowId = tab.windowId;
      } catch (_) {}
    }

    const entry = {
      ...canon,
      seedTabId: seed,
      windowId: windowId ?? null,
      draftTabId: null,
      reservedAt: Date.now(),
    };
    reservationBySeed.set(seed, entry);

    const map = await readReservations();
    map[String(seed)] = entry;
    await writeReservations(map);

    await CloneSkuRegistry.setItemSku(canon.itemNumber, canon.sku, canon.asin, canon.imageUrl);
    return { ok: true, ...entry };
  }

  async function getReservation(seedTabId) {
    const seed = Number(seedTabId);
    let hit = reservationBySeed.get(seed);
    if (!hit) {
      const map = await readReservations();
      hit = map[String(seed)];
      if (hit) reservationBySeed.set(seed, hit);
    }
    return hit || null;
  }

  async function bindAndPush(tabId, payload) {
    if (!payload?.sku || !payload?.asin) return { ok: false };
    const res = await CloneSkuRegistry.bindDraftSku(
      tabId,
      payload.itemNumber,
      payload.sku,
      payload.asin,
      payload.imageUrl
    );
    if (res?.ok) await pushDraftSkuToTab(tabId, res);
    return res;
  }

  async function claimNewDraftTab(newTab, seedTabIdHint) {
    if (!newTab?.id) return;
    const seedHint = Number(seedTabIdHint);
    let candidates = [...reservationBySeed.values()].filter(
      (r) => !r.draftTabId && r.windowId === newTab.windowId
    );
    if (!candidates.length) {
      const map = await readReservations();
      for (const r of Object.values(map)) {
        if (!r.draftTabId && r.windowId === newTab.windowId) {
          reservationBySeed.set(r.seedTabId, r);
          candidates.push(r);
        }
      }
    }
    if (!candidates.length) return;

    candidates.sort((a, b) => (a.reservedAt || 0) - (b.reservedAt || 0));
    let pick = candidates[0];
    if (seedHint) {
      const exact = candidates.find((r) => r.seedTabId === seedHint);
      if (exact) pick = exact;
    }

    pick.draftTabId = newTab.id;
    reservationBySeed.set(pick.seedTabId, pick);
    const map = await readReservations();
    map[String(pick.seedTabId)] = pick;
    await writeReservations(map);

    await bindAndPush(newTab.id, pick);
  }

  async function onDraftNavigation(tabId, tab) {
    if (!isDraftUrl(tab?.url)) return;

    let res = await CloneSkuRegistry.getDraftSkuForTab(tabId);
    if (res?.ok) {
      await pushDraftSkuToTab(tabId, res);
      return;
    }

    const reservation = [...reservationBySeed.values()].find(
      (r) => r.draftTabId === tabId || r.seedTabId === tabId
    );
    if (reservation) {
      reservation.draftTabId = tabId;
      await bindAndPush(tabId, reservation);
      return;
    }

    const itemId = itemIdFromUrl(tab.url);
    if (itemId) {
      const itemSku = await CloneSkuRegistry.getItemSku(itemId);
      if (itemSku?.ok) await bindAndPush(tabId, itemSku);
    }
  }

  async function resolveForTab(tabId, url) {
    const id = Number(tabId);
    if (!id) return { ok: false };

    let res = await CloneSkuRegistry.getDraftSkuForTab(id);
    if (res?.ok) {
      await pushDraftSkuToTab(id, res);
      return res;
    }

    const reservation = [...reservationBySeed.values()].find(
      (r) => r.draftTabId === id || r.seedTabId === id
    );
    if (reservation) {
      res = await bindAndPush(id, reservation);
      if (res?.ok) return res;
    }

    const map = await readReservations();
    for (const r of Object.values(map)) {
      if (r.draftTabId === id || r.seedTabId === id) {
        res = await bindAndPush(id, r);
        if (res?.ok) return res;
      }
    }

    const itemId = itemIdFromUrl(url);
    if (itemId) {
      const itemSku = await CloneSkuRegistry.getItemSku(itemId);
      if (itemSku?.ok) {
        res = await bindAndPush(id, itemSku);
        if (res?.ok) return res;
      }
    }

    return { ok: false };
  }

  async function clearReservations() {
    reservationBySeed.clear();
    await writeReservations({});
  }

  function install() {
    if (installed) return;
    installed = true;

    chrome.tabs.onCreated.addListener((tab) => {
      if (!tab?.id) return;
      for (const r of reservationBySeed.values()) {
        if (r.draftTabId || r.windowId !== tab.windowId) continue;
        if (tab.openerTabId === r.seedTabId) {
          claimNewDraftTab(tab, r.seedTabId).catch(() => {});
          return;
        }
      }
      chrome.tabs.get(tab.id, (t) => {
        if (chrome.runtime.lastError || !t) return;
        if (isDraftUrl(t.url)) claimNewDraftTab(t).catch(() => {});
      });
    });

    chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
      if (!changeInfo.url && changeInfo.status !== 'complete') return;
      onDraftNavigation(tabId, tab).catch(() => {});
    });

    readReservations().then((map) => {
      for (const r of Object.values(map)) {
        if (r?.seedTabId) reservationBySeed.set(r.seedTabId, r);
      }
    });
  }

  install();

  return {
    reserve,
    getReservation,
    resolveForTab,
    clearReservations,
    isDraftUrl,
  };
})();
