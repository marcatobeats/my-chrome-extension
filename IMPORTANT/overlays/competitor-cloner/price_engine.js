/**
 * Production price sync — checks each competitor listing directly (/itm/ID),
 * not by scrolling their entire storefront.
 */
(function (global) {
  const REGISTRY_KEY = 'seller_cloner_registry';
  const SETTINGS_KEY = 'competitor_repricer_settings';
  const SYNC_STATUS_KEY = 'clone_suite_sync_status';
  const SYNC_LOCK_KEY = 'clone_suite_sync_lock';
  const LOCK_TTL_MS = 2 * 60 * 60 * 1000;
  const MIN_PRICE = 0.01;
  const ITEM_DELAY_MS = 1400;
  const TAB_TIMEOUT_MS = 90000;

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  function parsePrice(raw) {
    if (raw == null) return NaN;
    const n = parseFloat(String(raw).replace(/[^\d.,]/g, '').replace(',', '.'));
    return Number.isFinite(n) ? n : NaN;
  }

  function formatPrice(n) {
    return n.toFixed(2);
  }

  function normalizeTitle(title) {
    return String(title || '')
      .toLowerCase()
      .replace(/[^\w\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  async function getDomain() {
    const { domain } = await chrome.storage.local.get('domain');
    return domain || 'com';
  }

  async function loadRegistry() {
    const data = await chrome.storage.local.get(REGISTRY_KEY);
    return data[REGISTRY_KEY] && typeof data[REGISTRY_KEY] === 'object'
      ? data[REGISTRY_KEY]
      : {};
  }

  async function saveRegistry(registry) {
    await chrome.storage.local.set({ [REGISTRY_KEY]: registry });
  }

  async function acquireSyncLock() {
    const now = Date.now();
    const data = await chrome.storage.local.get(SYNC_LOCK_KEY);
    const lock = data[SYNC_LOCK_KEY];
    if (lock?.until && lock.until > now) return false;
    await chrome.storage.local.set({
      [SYNC_LOCK_KEY]: { until: now + LOCK_TTL_MS, started: now },
    });
    return true;
  }

  async function releaseSyncLock() {
    await chrome.storage.local.remove(SYNC_LOCK_KEY);
  }

  async function setSyncStatus(patch) {
    const data = await chrome.storage.local.get(SYNC_STATUS_KEY);
    const prev = data[SYNC_STATUS_KEY] || {};
    await chrome.storage.local.set({
      [SYNC_STATUS_KEY]: { ...prev, ...patch, updatedAt: new Date().toISOString() },
    });
  }

  function sendTabMessage(tabId, message) {
    return new Promise((resolve, reject) => {
      chrome.tabs.sendMessage(tabId, message, (response) => {
        if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
        else resolve(response);
      });
    });
  }

  function waitTabComplete(tabId) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        chrome.tabs.onUpdated.removeListener(listener);
        reject(new Error('tab timeout'));
      }, TAB_TIMEOUT_MS);

      function listener(id, info) {
        if (id === tabId && info.status === 'complete') {
          clearTimeout(timer);
          chrome.tabs.onUpdated.removeListener(listener);
          resolve();
        }
      }

      chrome.tabs.onUpdated.addListener(listener);
      chrome.tabs.get(tabId, (tab) => {
        if (chrome.runtime.lastError) {
          clearTimeout(timer);
          chrome.tabs.onUpdated.removeListener(listener);
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        if (tab?.status === 'complete') {
          clearTimeout(timer);
          chrome.tabs.onUpdated.removeListener(listener);
          resolve();
        }
      });
    });
  }

  async function sendTabMessageWithRetry(tabId, message, attempts = 6) {
    let lastErr;
    for (let i = 0; i < attempts; i++) {
      try {
        return await sendTabMessage(tabId, message);
      } catch (err) {
        lastErr = err;
        await sleep(600);
      }
    }
    throw lastErr;
  }

  /** Visit each /itm/{id} directly — scales with YOUR clone count, not their 10k catalog */
  async function fetchPricesForItems(itemNumbers, domain, onProgress) {
    const results = new Map();
    if (!itemNumbers.length) return results;

    const tab = await chrome.tabs.create({ url: 'about:blank', active: false });
    try {
      for (let i = 0; i < itemNumbers.length; i++) {
        const id = String(itemNumbers[i]);
        const url = `https://www.ebay.${domain}/itm/${id}`;
        await chrome.tabs.update(tab.id, { url });
        await waitTabComplete(tab.id);
        await sleep(ITEM_DELAY_MS);

        try {
          const r = await sendTabMessageWithRetry(tab.id, { type: 'fetch_item_price_quick' });
          results.set(id, r || { error: 'empty response' });
        } catch (err) {
          results.set(id, { error: err.message });
        }

        if (onProgress) onProgress(i + 1, itemNumbers.length, id);
      }
    } finally {
      try {
        await chrome.tabs.remove(tab.id);
      } catch (_) {}
    }
    return results;
  }

  async function openActiveListingsTab(keyword, domain) {
    let url = `https://www.ebay.${domain}/sh/lst/active?sort=-timeRemaining`;
    if (keyword) url += `&keyword=${encodeURIComponent(keyword)}`;
    const tab = await chrome.tabs.create({ url, active: false });
    await waitTabComplete(tab.id);
    await sleep(3000);
    for (let i = 0; i < 20; i++) {
      try {
        const ping = await sendTabMessage(tab.id, { type: 'competitor_repricer_ping' });
        if (ping?.ready) return tab;
      } catch (_) {}
      await sleep(1000);
    }
    throw new Error('Seller Hub not ready');
  }

  async function linkOrphansQuiet(registry) {
    const unlinked = Object.entries(registry).filter(([, e]) => !e.ourItemNumber);
    if (!unlinked.length) return { registry, linked: 0 };

    const byTitle = new Map();
    for (const [sourceId, entry] of unlinked) {
      const norm = entry.normTitle || normalizeTitle(entry.title);
      if (!norm) continue;
      if (!byTitle.has(norm)) byTitle.set(norm, []);
      byTitle.get(norm).push(sourceId);
    }

    let linked = 0;
    const domain = await getDomain();
    let tab;
    try {
      tab = await openActiveListingsTab(null, domain);
      for (let page = 0; page < 100; page++) {
        const response = await sendTabMessageWithRetry(tab.id, {
          type: 'competitor_repricer_scan_page',
        });
        for (const row of response?.items || []) {
          const norm = normalizeTitle(row.title);
          const ids = byTitle.get(norm);
          if (!ids?.length) continue;
          const sourceId = ids.shift();
          registry[sourceId] = {
            ...registry[sourceId],
            ourItemNumber: String(row.itemNumber),
            listPrice: row.price || registry[sourceId].listPrice,
            status: 'live',
            linkedAt: new Date().toISOString(),
          };
          linked++;
        }
        if (!response?.hasNext) break;
        const next = await sendTabMessage(tab.id, { type: 'competitor_repricer_go_next_page' });
        if (!next?.ok) break;
        await sleep(1500);
      }
    } finally {
      if (tab?.id) {
        try {
          await chrome.tabs.remove(tab.id);
        } catch (_) {}
      }
    }
    return { registry, linked };
  }

  async function applyPriceUpdates(updates, registry, domain) {
    let tab;
    let applied = 0;
    for (const upd of updates) {
      if (tab?.id) {
        try {
          await chrome.tabs.remove(tab.id);
        } catch (_) {}
        tab = null;
      }
      tab = await openActiveListingsTab(upd.ourItemNumber, domain);
      const result = await sendTabMessageWithRetry(tab.id, {
        type: 'competitor_repricer_update_price',
        itemNumber: upd.ourItemNumber,
        newPrice: upd.newPrice,
      });
      if (result?.ok) {
        registry[upd.sourceId].listPrice = upd.newPrice;
        registry[upd.sourceId].lastRepricedAt = new Date().toISOString();
        applied++;
      }
      await sleep(800);
    }
    if (tab?.id) {
      try {
        await chrome.tabs.remove(tab.id);
      } catch (_) {}
    }
    return applied;
  }

  async function runFullSync(options = {}) {
    const gotLock = await acquireSyncLock();
    if (!gotLock) {
      return { ok: false, reason: 'sync already running' };
    }

    const undercut = Math.max(0.01, Number(options.undercut) || 0.05);
    let registry = await loadRegistry();
    const entries = Object.entries(registry);
    const domain = await getDomain();

    if (!entries.length) {
      await releaseSyncLock();
      await setSyncStatus({ phase: 'idle', message: 'Nothing to sync' });
      return { ok: true, checked: 0, updated: 0 };
    }

    await setSyncStatus({
      phase: 'linking',
      message: 'Checking for unpublished listings…',
      checked: 0,
      total: entries.length,
    });

    try {
      const linkResult = await linkOrphansQuiet(registry);
      registry = linkResult.registry;
      if (linkResult.linked) await saveRegistry(registry);

      const sourceIds = Object.keys(registry);
      await setSyncStatus({
        phase: 'prices',
        message: `Checking ${sourceIds.length} competitor listing(s) directly…`,
        total: sourceIds.length,
        checked: 0,
      });

      const priceMap = await fetchPricesForItems(sourceIds, domain, (done, total, id) => {
        setSyncStatus({
          phase: 'prices',
          message: `Price check ${done}/${total} (#${id})`,
          checked: done,
          total,
        });
      });

      const updates = [];
      let ended = 0;
      let unchanged = 0;
      let errors = 0;

      for (const [sourceId, entry] of Object.entries(registry)) {
        const snap = priceMap.get(String(sourceId));
        if (!snap || snap.error) {
          errors++;
          continue;
        }
        if (snap.ended || snap.unavailable) {
          if (entry.ourItemNumber && entry.status === 'live') {
            registry[sourceId] = {
              ...entry,
              status: 'competitor_gone',
              competitorGoneAt: new Date().toISOString(),
              lastSourceCheck: new Date().toISOString(),
            };
            ended++;
          }
          continue;
        }

        const theirPrice = parsePrice(snap.price);
        if (!Number.isFinite(theirPrice) || theirPrice <= 0) {
          errors++;
          continue;
        }

        const priceRaw = snap.priceRaw || formatPrice(theirPrice);
        registry[sourceId] = {
          ...entry,
          sourcePrice: priceRaw,
          lastSourceCheck: new Date().toISOString(),
          status: entry.status === 'competitor_gone' ? 'live' : entry.status || 'live',
          competitorGoneAt: null,
        };

        if (!entry.ourItemNumber) continue;

        const target = formatPrice(Math.max(MIN_PRICE, theirPrice - undercut));
        const current = formatPrice(parsePrice(entry.listPrice));
        if (current !== target) {
          updates.push({
            sourceId,
            ourItemNumber: entry.ourItemNumber,
            newPrice: target,
            oldPrice: current,
          });
        } else {
          unchanged++;
        }
      }

      await saveRegistry(registry);

      let applied = 0;
      if (updates.length) {
        await setSyncStatus({
          phase: 'updating',
          message: `Updating ${updates.length} of your listing(s)…`,
          total: updates.length,
        });
        applied = await applyPriceUpdates(updates, registry, domain);
        await saveRegistry(registry);
      }

      const summary = {
        ok: true,
        checked: sourceIds.length,
        updated: applied,
        pending: updates.length,
        unchanged,
        ended,
        errors,
        linked: linkResult.linked,
      };

      await setSyncStatus({
        phase: 'idle',
        message: `Done — ${applied} price(s) updated, ${unchanged} already correct, ${ended} ended`,
        ...summary,
        lastRun: new Date().toISOString(),
      });

      return summary;
    } catch (err) {
      await setSyncStatus({ phase: 'error', message: err.message });
      throw err;
    } finally {
      await releaseSyncLock();
    }
  }

  global.ClonePriceEngine = {
    runFullSync,
    fetchPricesForItems,
    loadRegistry,
    saveRegistry,
    setSyncStatus,
    SYNC_STATUS_KEY,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
