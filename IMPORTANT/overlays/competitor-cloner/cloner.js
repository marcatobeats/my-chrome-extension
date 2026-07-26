(function () {
  const global = globalThis;
  const STORAGE_KEY = 'seller_cloner_queue';
  const POS_KEY = 'seller_cloner_position';
  const CONCURRENCY_KEY = 'seller_cloner_concurrency';
  /** Testing lock — never open more than one draft tab at a time. */
  const MAX_CONCURRENCY = 1;
  /** Testing lock — process exactly one queue item then stop (no tab pile-up). */
  const TEST_ONE_ITEM_ONLY = true;
  const REGISTRY_KEY = 'seller_cloner_registry';
  const UNDERCUT_AMOUNT = 0.05;
  const MIN_PRICE = 0.01;
  const DEEP_SOLD_DEFAULT_TOP_N = 20;
  /** Gap between deep-sold tab opens — keeps eBay from rate-limiting */
  const DEEP_SOLD_GAP_MS = 3200;
  const SKU_PREFETCH_GAP_MS = 1800;

  let queue = [];
  let position = 0;
  let concurrency = 1;
  let ebayDomain = 'com';
  let listedRegistry = {};
  let selectedIndex = null;
  let queuePage = 0;
  const QUEUE_PAGE_SIZE = 6;

  let scanning = false;
  let deepSoldRunning = false;
  let cloneSessionActive = false;
  let stopScanRequested = false;
  let stopCloneRequested = false;
  let sessionAborted = false;
  let slotRunnerBusy = false;

  /** @type {Set<number>} */
  let activeClonerTabs = new Set();

  /** @type {{ queueIdx: number, item: object, draftTabId: number|null, status: string, error: string|null }[]} */
  let slots = [];

  const els = {
    input: document.getElementById('searchUrlInput'),
    scan: document.getElementById('scanButton'),
    start: document.getElementById('startButton'),
    stop: document.getElementById('stopButton'),
    runControls: document.getElementById('runControls'),
    clear: document.getElementById('clearButton'),
    exportDiscordFeed: document.getElementById('exportDiscordFeedButton'),
    clearRegistry: document.getElementById('clearRegistryButton'),
    importStoreCsv: document.getElementById('importStoreCsvButton'),
    importStoreCsvInput: document.getElementById('importStoreCsvInput'),
    syncStoreButton: document.getElementById('syncStoreButton'),
    clearStoreIndex: document.getElementById('clearStoreIndexButton'),
    concurrency: document.getElementById('concurrencySelect'),
    skipDuplicates: document.getElementById('skipDuplicatesCheckbox'),
    skipNoSku: document.getElementById('skipNoSkuCheckbox'),
    status: document.getElementById('statusText'),
    queueCount: document.getElementById('queueCount'),
    progress: document.getElementById('progressText'),
    activeDrafts: document.getElementById('activeDraftsText'),
    statsErrors: document.getElementById('statsErrors'),
    statsDuplicates: document.getElementById('statsDuplicates'),
    statsDone: document.getElementById('statsDone'),
    list: document.getElementById('itemsList'),
    queueViewCount: document.getElementById('queueViewCount'),
    minSoldFilter: document.getElementById('minSoldFilter'),
    soldSortSelect: document.getElementById('soldSortSelect'),
    deepSoldDays: document.getElementById('deepSoldDays'),
    deepSoldTopN: document.getElementById('deepSoldTopN'),
    deepSoldThreads: document.getElementById('deepSoldThreads'),
    deepSoldTopButton: document.getElementById('deepSoldTopButton'),
    deepSoldStopButton: document.getElementById('deepSoldStopButton'),
  };

  function refreshStoreIndex() {
    global.CloneStoreIndexUI?.renderStoreIndex?.().catch(console.error);
  }

  function exportDiscordFeed() {
    if (!queue.length) {
      setStatus('Nothing to export — run Scan first.');
      return;
    }
    const domain = ebayDomain || 'com';
    const rows = queue.map((item) => {
      const competitorSku = String(item.competitorSku || '').trim();
      let amazonAsin = String(item.amazonAsin || '').trim();
      if (!amazonAsin && competitorSku && global.EcomTrackerSku?.decodeAsin) {
        amazonAsin = String(global.EcomTrackerSku.decodeAsin(competitorSku) || '').trim();
      }
      return {
        itemNumber: String(item.itemNumber || ''),
        title: String(item.title || '').trim(),
        image: String(item.image || item.imageUrls?.[0] || '').trim(),
        price: item.price != null ? String(item.price) : '',
        listPrice: item.listPrice != null ? String(item.listPrice) : '',
        url: item.itemNumber
          ? `https://www.ebay.${domain}/itm/${item.itemNumber}`
          : '',
        amazonAsin,
        competitorSku,
        totalSold: item.totalSold ?? null,
      };
    });
    const blob = new Blob([JSON.stringify(rows, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `discord-feed-${rows.length}-listings.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatus(`Exported ${rows.length} listings — saved to Downloads/Desktop. Start LISTRE bot (it auto-imports).`);
    alert(
      `Exported ${rows.length} listings.\n\n` +
        'The file downloaded to your **Downloads** folder.\n' +
        'Double-click "START BOT.bat" in the LISTRE BOT folder — it auto-imports from Downloads.'
    );
  }

  async function ensureStoreIndexBeforeScan() {
    const DG = global.CloneDuplicateGuard;
    if (!DG) return true;

    // Same source as EcomSniper Amazon Duplicate stamp — no Seller Hub crawl
    const trackerAsins = (await DG.loadTrackerListedAsins?.()) || [];
    const count = trackerAsins.length;
    if (count > 0) {
      setStatus(
        `Duplicate protection on — ${count} listed ASINs (same Tracker list as EcomSniper).`
      );
    } else {
      setStatus(
        'Duplicate protection on — skips ASINs after you list them (same as EcomSniper).'
      );
    }
    return true;
  }

  async function buildDupIndexOpts(extra = {}) {
    const DG = global.CloneDuplicateGuard;
    if (!DG) return null;
    const listedSourceIds = (await DG.loadListedSourceIds?.()) || [];
    return {
      registry: listedRegistry,
      queue: extra.queue !== undefined ? extra.queue : queue,
      myStoreIndex: await DG.loadMyStoreIndex(),
      skuByItem: (await DG.loadCloneSkuMap?.()) || {},
      trackerAsins: (await DG.loadTrackerListedAsinsMap?.()) || {},
      listedSourceIds,
      excludeSourceId: extra.excludeSourceId,
    };
  }

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  function isAborted() {
    return sessionAborted || stopCloneRequested || stopScanRequested;
  }

  async function interruptibleSleep(ms) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (isAborted()) throw new Error('Cancelled');
      await sleep(Math.min(100, end - Date.now()));
    }
  }

  function trackTab(tabId) {
    if (tabId != null) activeClonerTabs.add(tabId);
  }

  function untrackTab(tabId) {
    if (tabId != null) activeClonerTabs.delete(tabId);
  }

  async function closeTrackedTabs() {
    const ids = [...activeClonerTabs];
    activeClonerTabs.clear();
    await Promise.all(
      ids.map((id) =>
        new Promise((resolve) => {
          chrome.tabs.remove(id, () => resolve());
        })
      )
    );
  }

  async function panicStop(message) {
    sessionAborted = true;
    stopCloneRequested = true;
    stopScanRequested = true;

    for (const slot of slots) {
      const item = queue[slot.queueIdx];
      if (item && (item.queueStatus === 'preparing' || item.queueStatus === 'ready')) {
        item.queueStatus = 'pending';
      }
    }

    slots = [];
    cloneSessionActive = false;
    slotRunnerBusy = false;
    scanning = false;
    deepSoldRunning = false;
    queue.forEach((item) => {
      if (item.deepSoldLoading) {
        item.deepSoldLoading = false;
        if (item.deepSoldStatus === 'loading') item.deepSoldStatus = null;
      }
    });

    await closeTrackedTabs();
    try {
      await chrome.runtime.sendMessage({ type: 'clone_suite_clear_sku_session' });
    } catch (_) {}
    setStatus(message || 'STOPPED.');
    try {
      await saveState();
    } catch (_) {}
    updateControls();
    renderList();
  }

  function setStatus(text) {
    els.status.textContent = text;
  }

  function resetStopFlags() {
    stopScanRequested = false;
    stopCloneRequested = false;
    sessionAborted = false;
  }

  function parsePrice(raw) {
    if (raw == null) return NaN;
    if (globalThis.EcomPriceParse?.parseLivePrice) {
      return globalThis.EcomPriceParse.parseLivePrice(raw);
    }
    const n = parseFloat(String(raw).replace(/[^\d.,]/g, '').replace(',', '.'));
    return Number.isFinite(n) ? n : NaN;
  }

  function formatPrice(n) {
    if (globalThis.EcomPriceParse?.formatPrice) return globalThis.EcomPriceParse.formatPrice(n);
    return n.toFixed(2);
  }

  function getUndercutAmount() {
    const input = document.getElementById('undercutInput');
    const n = parseFloat(input?.value);
    return Number.isFinite(n) && n > 0 ? n : UNDERCUT_AMOUNT;
  }

  function undercutPrice(raw) {
    if (globalThis.EcomPriceParse?.undercut) {
      const amt =
        typeof document !== 'undefined' && document.getElementById('undercutInput')
          ? getUndercutAmount()
          : UNDERCUT_AMOUNT;
      return globalThis.EcomPriceParse.undercut(raw, amt) || String(raw || '');
    }
    const n = parsePrice(raw);
    if (!Number.isFinite(n) || n <= 0) return raw;
    const amt =
      typeof document !== 'undefined' && document.getElementById('undercutInput')
        ? getUndercutAmount()
        : UNDERCUT_AMOUNT;
    return formatPrice(Math.max(MIN_PRICE, n - amt));
  }

  function normalizeTitle(title) {
    return String(title || '')
      .toLowerCase()
      .replace(/[^\w\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /** eBay search results prefix fresh items with a "New Listing" badge that
      is not part of the real title — strip it (also heals saved queues). */
  function cleanListingTitle(title) {
    return String(title || '')
      .replace(/^\s*new\s+listing\s*!?\s*[:\-–]?\s*/i, '')
      .trim();
  }

  function initQueueItem(item) {
    const {
      amazonInput: _b,
      amazonLookup: _d,
      upcHint: _e,
      ...rest
    } = item;
    const queueStatus =
      rest.queueStatus === 'no_amazon' ? 'pending' : rest.queueStatus || 'pending';
    return {
      ...rest,
      title: cleanListingTitle(rest.title),
      queueStatus,
      errorMessage: queueStatus === 'pending' ? null : rest.errorMessage || null,
      listPrice: rest.listPrice || undercutPrice(rest.price),
      competitorSku: rest.competitorSku || '',
      amazonAsin: rest.amazonAsin || '',
      skuSource: rest.skuSource || '',
      skuResolved: !!rest.skuResolved,
      totalSold: rest.totalSold ?? null,
      soldRecent: rest.soldRecent ?? null,
      soldRecentDays: rest.soldRecentDays ?? null,
      // Never restore mid-flight "Checking…" across reloads
      deepSoldStatus: rest.deepSoldStatus === 'loading' ? null : rest.deepSoldStatus || null,
      deepSoldLoading: false,
    };
  }

  function getDeepSoldDays() {
    const n = parseInt(els.deepSoldDays?.value, 10);
    return Number.isFinite(n) && n > 0 ? n : 30;
  }

  function getDeepSoldTopN() {
    const n = parseInt(els.deepSoldTopN?.value, 10);
    return Math.min(100, Math.max(1, Number.isFinite(n) ? n : DEEP_SOLD_DEFAULT_TOP_N));
  }

  function getDeepSoldThreads() {
    const n = parseInt(els.deepSoldThreads?.value, 10);
    return Math.min(2, Math.max(1, Number.isFinite(n) ? n : 2));
  }

  function getMinSoldFilter() {
    const n = parseInt(els.minSoldFilter?.value, 10);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }

  function bestSoldMetric(item) {
    if (!item) return null;
    if (item.soldRecent != null) return item.soldRecent;
    if (item.totalSold != null) return item.totalSold;
    return null;
  }

  function formatSoldCount(n) {
    if (n == null || !Number.isFinite(n)) return '—';
    if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
    if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
    return String(n);
  }

  function renderSoldLine(item) {
    const parts = [];
    if (item.totalSold != null) {
      parts.push(
        `<span class="sold-badge" title="Lifetime sold from the search card">${formatSoldCount(item.totalSold)} total</span>`
      );
    } else {
      parts.push('<span class="sold-badge sold-badge--muted">Sold unknown</span>');
    }
    if (item.deepSoldLoading) {
      parts.push('<span class="sold-badge sold-badge--muted">Checking…</span>');
    } else if (item.soldRecent != null && item.soldRecentDays) {
      parts.push(
        `<span class="sold-badge sold-badge--recent" title="Units sold in the last ${item.soldRecentDays} days (purchase history)">${formatSoldCount(item.soldRecent)} last ${item.soldRecentDays}d</span>`
      );
    }
    return `<div class="sold-line">${parts.join('')}</div>`;
  }

  function getDisplayIndices() {
    let indices = queue.map((_, i) => i);
    const minSold = getMinSoldFilter();
    if (minSold > 0) {
      indices = indices.filter((i) => {
        const metric = bestSoldMetric(queue[i]);
        return metric != null && metric >= minSold;
      });
    }
    const sort = els.soldSortSelect?.value || 'scan';
    if (sort === 'sold-desc') {
      indices.sort((a, b) => {
        const sa = bestSoldMetric(queue[a]);
        const sb = bestSoldMetric(queue[b]);
        if (sa == null && sb == null) return a - b;
        if (sa == null) return 1;
        if (sb == null) return -1;
        return sb - sa || a - b;
      });
    } else if (sort === 'sold-asc') {
      indices.sort((a, b) => {
        const sa = bestSoldMetric(queue[a]);
        const sb = bestSoldMetric(queue[b]);
        if (sa == null && sb == null) return a - b;
        if (sa == null) return 1;
        if (sb == null) return -1;
        return sa - sb || a - b;
      });
    }
    return indices;
  }

  function updateQueueViewCount(visibleCount) {
    if (!els.queueViewCount) return;
    if (!queue.length) {
      els.queueViewCount.textContent = '';
      return;
    }
    const minSold = getMinSoldFilter();
    if (visibleCount === queue.length && !minSold) {
      els.queueViewCount.textContent = `${queue.length} items`;
    } else {
      els.queueViewCount.textContent = `${visibleCount} of ${queue.length}`;
    }
  }

  function skipFinishedStatuses() {
    while (
      position < queue.length &&
      ['error', 'duplicate', 'done'].includes(queue[position].queueStatus)
    ) {
      position += 1;
    }
  }

  function resetStuckPreparing() {
    queue.forEach((item) => {
      if (item.queueStatus === 'preparing') item.queueStatus = 'pending';
    });
  }

  function selectQueueItem(idx) {
    if (idx < 0 || idx >= queue.length) return;
    selectedIndex = idx;
    renderList();
    updateControls();
    setStatus(`Selected #${idx + 1} of ${queue.length} — Clone will begin here.`);
  }

  async function loadRegistry() {
    const data = await chrome.storage.local.get(REGISTRY_KEY);
    listedRegistry = data[REGISTRY_KEY] && typeof data[REGISTRY_KEY] === 'object' ? data[REGISTRY_KEY] : {};
    return listedRegistry;
  }

  async function saveRegistry() {
    await chrome.storage.local.set({ [REGISTRY_KEY]: listedRegistry });
  }

  async function markItemListed(item, draftTabId = null) {
    if (!item?.itemNumber) return;
    await loadRegistry();
    listedRegistry[item.itemNumber] = {
      title: item.title,
      normTitle: normalizeTitle(item.title),
      listedAt: new Date().toISOString(),
      listPrice: item.listPrice,
      sourcePrice: item.price || item.sourcePrice || '',
      ourItemNumber: item.ourItemNumber || listedRegistry[item.itemNumber]?.ourItemNumber || null,
      amazonAsin: item.amazonAsin || listedRegistry[item.itemNumber]?.amazonAsin || '',
      competitorSku: item.competitorSku || listedRegistry[item.itemNumber]?.competitorSku || '',
      status: item.ourItemNumber ? 'live' : 'draft',
      sourceItemNumber: String(item.itemNumber),
    };
    await saveRegistry();

    try {
      const DG = global.CloneDuplicateGuard;
      if (DG?.rememberClonedCompetitor) {
        await DG.rememberClonedCompetitor({
          sourceItemNumber: item.itemNumber,
          ourItemNumber: item.ourItemNumber || '',
          title: item.title,
          amazonAsin: item.amazonAsin,
          competitorSku: item.competitorSku,
          sku: item.competitorSku,
        });
        refreshStoreIndex();
      } else if (DG?.rememberListings) {
        await DG.rememberListings([
          {
            sourceItemNumber: item.itemNumber,
            itemNumber: item.ourItemNumber || item.itemNumber,
            title: item.title,
            amazonAsin: item.amazonAsin,
            competitorSku: item.competitorSku,
          },
        ]);
        refreshStoreIndex();
      }
    } catch (err) {
      console.warn('[StoreCloner] update duplicate index:', err);
    }

    try {
      await chrome.runtime.sendMessage({
        type: 'clone_suite_register_draft',
        payload: {
          sourceItemNumber: item.itemNumber,
          draftTabId: draftTabId,
          title: item.title,
          listPrice: item.listPrice,
          sourcePrice: item.price || item.sourcePrice || '',
          sellerUrl: els.input?.value?.trim() || '',
          amazonAsin: item.amazonAsin || '',
          competitorSku: item.competitorSku || '',
        },
      });
    } catch (err) {
      console.warn('[StoreCloner] register draft:', err);
    }
  }

  async function loadDuplicateIndex() {
    const DG = global.CloneDuplicateGuard;
    if (!DG) return null;
    const opts = await buildDupIndexOpts();
    return opts ? DG.buildDuplicateIndex(opts) : null;
  }

  async function checkDuplicate(item) {
    await loadRegistry();
    const DG = global.CloneDuplicateGuard;
    if (!DG) return null;
    const opts = await buildDupIndexOpts({ excludeSourceId: item.itemNumber });
    if (!opts) return null;
    const enriched = DG.enrichItemForDupCheck
      ? DG.enrichItemForDupCheck(item, {
          registry: listedRegistry,
          skuByItem: opts.skuByItem || {},
        })
      : item;
    return DG.checkItemDuplicate(enriched, DG.buildDuplicateIndex(opts), {
      registry: listedRegistry,
      skuByItem: opts.skuByItem || {},
    });
  }

  async function pruneQueueDuplicates() {
    if (!queue.length) return 0;
    const DG = global.CloneDuplicateGuard;
    if (!DG) return 0;

    await loadRegistry();
    const opts = await buildDupIndexOpts({ queue: [] });
    if (!opts) return 0;
    const index = DG.buildDuplicateIndex(opts);
    const enrichOpts = {
      registry: listedRegistry,
      skuByItem: opts.skuByItem || {},
    };

    let removed = 0;
    const kept = [];

    for (const item of queue) {
      if (['done', 'duplicate'].includes(item.queueStatus)) {
        kept.push(item);
        continue;
      }
      const enriched = DG.enrichItemForDupCheck
        ? DG.enrichItemForDupCheck(item, enrichOpts)
        : item;
      const reason = DG.checkItemDuplicate(enriched, index, enrichOpts);
      if (reason) {
        removed += 1;
        continue;
      }
      addIndexEntry(index, enriched);
      kept.push(item);
    }

    function addIndexEntry(idx, it) {
      const sourceId = String(it.itemNumber || '');
      if (sourceId) idx.sourceItemNumbers.add(sourceId);
      const asin = DG.asinFromItem(it);
      if (asin) idx.asins.set(asin, sourceId);
    }

    queue = kept;
    return removed;
  }

  /** Re-run duplicate prune + refresh badges (after List To Ebay outside this page). */
  async function reconcileListedFromStorage() {
    await loadRegistry();
    const pruned = await pruneQueueDuplicates();
    if (pruned > 0) {
      await saveState();
      setStatus(`Removed ${pruned} already-listed duplicate(s) from the queue.`);
    }
    updateControls();
    renderList();
    return pruned;
  }

  /** Manual escape hatch — remember this competitor ID + ASIN, drop from queue. */
  async function markAlreadyListedAndRemove(idx) {
    const item = queue[idx];
    if (!item?.itemNumber) return;
    await markItemListed(item, null);
    queue = queue.filter((_, i) => i !== idx);
    if (selectedIndex === idx) selectedIndex = null;
    else if (selectedIndex != null && selectedIndex > idx) selectedIndex -= 1;
    await saveState();
    setStatus(`Marked #${item.itemNumber} as already listed — removed from queue.`);
    updateControls();
    renderList();
  }

  async function syncMyStoreListings() {
    const DG = global.CloneDuplicateGuard;
    if (!DG) throw new Error('Duplicate guard not loaded');

    setStatus('Optional backfill: reading Custom Labels from Seller Hub…');
    const domain = ebayDomain || 'com';
    const url = `https://www.ebay.${domain}/sh/lst/active?sort=-timeRemaining`;
    const tab = await chrome.tabs.create({ url, active: false });
    trackTab(tab.id);

    try {
      await waitTabComplete(tab.id);
      await sleep(3500);

      const allRows = [];
      for (let page = 0; page < 200; page++) {
        if (isAborted()) break;
        const response = await sendTabMessageWithRetry(tab.id, {
          type: 'competitor_repricer_scan_page',
        });
        if (!response?.items?.length) break;
        allRows.push(...response.items);
        setStatus(`Fetching your store… page ${page + 1} (${allRows.length} listings)`);
        if (!response.hasNext) break;
        const next = await sendTabMessageWithRetry(tab.id, {
          type: 'competitor_repricer_go_next_page',
        });
        if (!next?.ok) break;
        await sleep(2000);
      }

      if (!allRows.length) {
        throw new Error('No listings found on Seller Hub active page.');
      }

      const store = await DG.replaceStoreFromListings(allRows);
      refreshStoreIndex();
      const asinCount = Object.keys(store.asins || {}).length;
      return {
        ok: true,
        total: store.listings.length,
        asins: asinCount,
      };
    } finally {
      untrackTab(tab.id);
      try {
        await chrome.tabs.remove(tab.id);
      } catch (_) {}
    }
  }

  function getSlot(idx) {
    return slots.find((s) => s.queueIdx === idx);
  }

  function activeDraftCount() {
    return slots.filter((s) => s.status === 'ready' || s.status === 'preparing').length;
  }

  function countByStatus(status) {
    return queue.filter((q) => q.queueStatus === status).length;
  }

  function updateStats() {
    if (els.statsErrors) els.statsErrors.textContent = String(countByStatus('error'));
    if (els.statsDuplicates) els.statsDuplicates.textContent = String(countByStatus('duplicate'));
    if (els.statsDone) els.statsDone.textContent = String(countByStatus('done'));
  }

  function itemListingUrl(item) {
    return `https://www.ebay.${ebayDomain}/itm/${item.itemNumber}`;
  }

  async function openListingTab(item, active = true) {
    await chrome.tabs.create({ url: itemListingUrl(item), active });
  }

  async function openDraftTab(draftTabId) {
    if (!draftTabId) return;
    try {
      await chrome.tabs.update(draftTabId, { active: true });
    } catch (_) {}
  }

  function updateControls() {
    const busy = scanning || cloneSessionActive || deepSoldRunning;

    els.start.disabled = cloneSessionActive || deepSoldRunning || queue.length === 0;
    if (els.start) {
      if (!queue.length || selectedIndex == null || selectedIndex < 0 || selectedIndex >= queue.length) {
        selectedIndex = null;
      }
      els.start.textContent =
        selectedIndex != null ? `Clone from #${selectedIndex + 1}` : 'Clone all';
    }

    if (els.runControls) {
      els.runControls.classList.toggle(
        'is-visible',
        scanning || cloneSessionActive || deepSoldRunning
      );
    }

    els.stop.disabled = !scanning && !cloneSessionActive && !deepSoldRunning;
    // Scan stays clickable to rescan, but demotes when a queue already exists
    els.scan.disabled = cloneSessionActive || scanning || deepSoldRunning;
    if (els.scan) {
      const demote = queue.length > 0 && !scanning;
      els.scan.classList.toggle('is-busy', scanning);
      els.scan.classList.toggle('is-secondary', demote);
      const spin = els.scan.querySelector('.btn-spinner');
      if (spin) spin.hidden = !scanning;
      const label = els.scan.querySelector('.btn-label');
      if (label) {
        label.textContent = scanning ? 'Scanning…' : demote ? 'Scan again' : 'Scan';
      }
    }
    els.clear.disabled = busy || deepSoldRunning;
    els.concurrency.disabled = cloneSessionActive;
    if (els.clearRegistry) els.clearRegistry.disabled = busy || deepSoldRunning;
    if (els.syncStoreButton) els.syncStoreButton.disabled = busy || deepSoldRunning;
    if (els.importStoreCsvButton) els.importStoreCsvButton.disabled = busy || deepSoldRunning;
    if (els.clearStoreIndex) els.clearStoreIndex.disabled = busy || deepSoldRunning;
    if (els.exportDiscordFeed) els.exportDiscordFeed.disabled = busy || deepSoldRunning || !queue.length;
    if (els.deepSoldTopButton) {
      els.deepSoldTopButton.disabled = busy || deepSoldRunning || !queue.length;
      els.deepSoldTopButton.textContent = deepSoldRunning ? 'Checking…' : 'Deep check';
    }
    if (els.deepSoldStopButton) {
      els.deepSoldStopButton.disabled = !deepSoldRunning;
      els.deepSoldStopButton.hidden = !deepSoldRunning;
    }
    if (els.deepSoldThreads) els.deepSoldThreads.disabled = deepSoldRunning || scanning;
    if (els.deepSoldDays) els.deepSoldDays.disabled = deepSoldRunning;
    if (els.deepSoldTopN) els.deepSoldTopN.disabled = deepSoldRunning;
    if (els.minSoldFilter) els.minSoldFilter.disabled = scanning || deepSoldRunning;
    if (els.soldSortSelect) els.soldSortSelect.disabled = scanning || deepSoldRunning;

    // One clear number — no duplicated 673 · scanning + 0 / 673+
    if (scanning) {
      els.queueCount.textContent =
        queue.length === 0 ? 'Scanning…' : `Found ${queue.length}`;
      if (els.progress) {
        els.progress.hidden = true;
        els.progress.textContent = '';
      }
    } else if (cloneSessionActive) {
      els.queueCount.textContent = `${queue.length} queued`;
      if (els.progress) {
        els.progress.hidden = false;
        els.progress.textContent = `${Math.min(position, queue.length)} / ${queue.length} cloning`;
      }
    } else {
      els.queueCount.textContent = queue.length === 0 ? '0 queued' : `${queue.length} queued`;
      if (els.progress) {
        els.progress.hidden = true;
        els.progress.textContent = '';
      }
    }
    els.activeDrafts.textContent = String(activeDraftCount());
    updateStats();
  }

  function renderSkuLine(item) {
    if (item.amazonAsin) {
      const src = item.skuSource ? ` · ${item.skuSource}` : '';
      const amazonUrl = `https://www.amazon.com/dp/${encodeURIComponent(item.amazonAsin)}`;
      return (
        `<div class="sku-line sku-ok">Amazon <strong>${escapeHtml(item.amazonAsin)}</strong>` +
        `${escapeHtml(src)} · <a href="${amazonUrl}" target="_blank" rel="noopener">Verify</a></div>` +
        (item.competitorSku
          ? `<div class="sku-line sku-encoded">Custom label: <code>${escapeHtml(item.competitorSku)}</code></div>`
          : '')
      );
    }
    if (item.skuResolved) {
      return `<div class="sku-line sku-miss">No EcomSniper SKU — Tracker / Auto Order won’t link</div>`;
    }
    if (item.skuPrefetching) {
      return `<div class="sku-line sku-pending">Reading competitor SKU…</div>`;
    }
    return '';
  }

  function statusLabel(idx) {
    const item = queue[idx];
    if (item?.queueStatus === 'error') {
      return { text: 'Error', cls: 'error', title: item.errorMessage || '' };
    }
    if (item?.queueStatus === 'duplicate') {
      return { text: 'Duplicate', cls: 'duplicate', title: item.errorMessage || '' };
    }
    if (item?.queueStatus === 'done' || idx < position) {
      return { text: 'Done', cls: 'done', title: '' };
    }

    const slot = getSlot(idx);
    if (slot?.status === 'preparing') return { text: 'Preparing…', cls: 'preparing', title: '' };
    if (slot?.status === 'ready') return { text: 'Draft ready', cls: 'ready', title: '' };

    if (cloneSessionActive && idx >= position && idx < position + concurrency) {
      return { text: 'Queued', cls: 'pending', title: '' };
    }
    return { text: 'Pending', cls: 'pending', title: '' };
  }

  function renderQueuePager(totalItems) {
    const pager = document.getElementById('queuePager');
    if (!pager) return;
    const totalPages = Math.max(1, Math.ceil(totalItems / QUEUE_PAGE_SIZE));
    if (totalItems <= QUEUE_PAGE_SIZE) {
      pager.style.display = 'none';
      return;
    }
    pager.style.display = '';
    pager.innerHTML = '';

    const prev = document.createElement('button');
    prev.type = 'button';
    prev.className = 'pager-btn';
    prev.textContent = 'Previous page';
    prev.disabled = queuePage <= 0;
    prev.addEventListener('click', () => {
      queuePage = Math.max(0, queuePage - 1);
      renderList();
    });

    const label = document.createElement('span');
    label.className = 'pager-label';
    label.textContent = `Page ${queuePage + 1} of ${totalPages}`;

    const next = document.createElement('button');
    next.type = 'button';
    next.className = 'pager-btn';
    next.textContent = 'Next page';
    next.disabled = queuePage >= totalPages - 1;
    next.addEventListener('click', () => {
      queuePage = Math.min(totalPages - 1, queuePage + 1);
      renderList();
    });

    pager.appendChild(prev);
    pager.appendChild(label);
    pager.appendChild(next);
  }

  /* ── Row context menu (right-click) — replaces per-row buttons ── */
  function closeQueueContextMenu() {
    document.getElementById('queueContextMenu')?.remove();
  }

  function openQueueContextMenu(event, idx, slot) {
    closeQueueContextMenu();
    const item = queue[idx];
    if (!item) return;

    const menu = document.createElement('div');
    menu.id = 'queueContextMenu';
    menu.className = 'ctx-menu';

    const entries = [
      {
        label: cloneSessionActive ? 'Select this listing' : 'Start cloning here',
        primary: true,
        run: () => {
          selectQueueItem(idx);
          if (!cloneSessionActive) {
            startCloneSession().catch((err) => {
              console.error(err);
              endSession('Clone run failed: ' + err.message);
            });
          }
        },
      },
      {
        label: 'View listing on eBay',
        run: () => openListingTab(item, true),
      },
      {
        label: 'Open draft tab',
        disabled: !slot?.draftTabId,
        run: () => openDraftTab(slot?.draftTabId),
      },
      {
        label: item.deepSoldLoading ? 'Checking sold history…' : 'Deep sold check',
        disabled: item.deepSoldLoading || deepSoldRunning || scanning,
        run: () => {
          deepSoldCheckItem(idx).catch((err) => {
            console.error(err);
            setStatus('Deep sold check failed: ' + err.message);
          });
        },
      },
      {
        label: 'Mark as already listed',
        run: () => {
          markAlreadyListedAndRemove(idx).catch((err) => {
            console.error(err);
            setStatus('Could not mark listed: ' + err.message);
          });
        },
      },
    ];

    entries.forEach((entry) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ctx-menu__item' + (entry.primary ? ' is-primary' : '');
      btn.textContent = entry.label;
      btn.disabled = !!entry.disabled;
      btn.addEventListener('click', () => {
        closeQueueContextMenu();
        entry.run();
      });
      menu.appendChild(btn);
    });

    document.body.appendChild(menu);

    const rect = menu.getBoundingClientRect();
    const x = Math.min(event.clientX, window.innerWidth - rect.width - 8);
    const y = Math.min(event.clientY, window.innerHeight - rect.height - 8);
    menu.style.left = `${Math.max(8, x)}px`;
    menu.style.top = `${Math.max(8, y)}px`;
  }

  document.addEventListener('click', (e) => {
    if (!e.target.closest?.('#queueContextMenu')) closeQueueContextMenu();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeQueueContextMenu();
  });
  window.addEventListener('scroll', closeQueueContextMenu, true);
  window.addEventListener('resize', closeQueueContextMenu);

  function setQueueEmptyState(isEmpty) {
    const card = document.querySelector('.card--queue');
    if (card) card.classList.toggle('is-empty', !!isEmpty);
  }

  function renderEmptyQueue(scanningNow) {
    setQueueEmptyState(true);
    els.list.className = 'items-list empty';
    const spinner =
      '<span class="queue-empty__spinner" aria-hidden="true">' +
      '<svg class="cloner-spinner-svg" viewBox="0 0 24 24" width="28" height="28">' +
      '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.5" opacity="0.25"></circle>' +
      '<path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"></path>' +
      '</svg></span>';
    els.list.innerHTML =
      '<div class="queue-empty">' +
      (scanningNow ? spinner : '') +
      '<p class="queue-empty__title"></p>' +
      '<p class="queue-empty__sub"></p>' +
      '</div>';
    const title = els.list.querySelector('.queue-empty__title');
    const sub = els.list.querySelector('.queue-empty__sub');
    if (scanningNow) {
      title.textContent = 'Scanning competitor…';
      sub.textContent = 'Listings appear here as DropSync finds them';
    } else {
      title.textContent = 'No listings yet';
      sub.textContent = 'Run Scan above — products appear here when the competitor scan finishes';
    }
    updateQueueViewCount(0);
    renderQueuePager(0);
  }

  function renderList() {
    if (!queue.length) {
      if (selectedIndex != null) selectedIndex = null;
      renderEmptyQueue(scanning);
      return;
    }

    setQueueEmptyState(false);

    const indices = getDisplayIndices();
    updateQueueViewCount(indices.length);

    if (!indices.length) {
      els.list.className = 'items-list empty';
      els.list.textContent = 'No listings match the sold filter. Lower min sold or clear the filter.';
      renderQueuePager(0);
      return;
    }

    const totalPages = Math.max(1, Math.ceil(indices.length / QUEUE_PAGE_SIZE));
    queuePage = Math.min(Math.max(0, queuePage), totalPages - 1);
    const pageIndices = indices.slice(
      queuePage * QUEUE_PAGE_SIZE,
      (queuePage + 1) * QUEUE_PAGE_SIZE
    );
    renderQueuePager(indices.length);

    els.list.className = 'items-list';
    els.list.innerHTML = '';

    pageIndices.forEach((idx) => {
      const item = queue[idx];
      const slot = getSlot(idx);
      const row = document.createElement('div');
      row.className = 'item-row';

      const badge = statusLabel(idx);
      if (badge.cls === 'error') row.classList.add('error');
      else if (badge.cls === 'duplicate') row.classList.add('duplicate');
      else if (item.queueStatus === 'done' || idx < position) row.classList.add('done');
      else if (slot?.status === 'ready' || slot?.status === 'preparing') row.classList.add('active');
      else if (selectedIndex === idx) row.classList.add('selected');

      const main = document.createElement('div');
      main.className = 'item-row-main clickable';

      const img = document.createElement('img');
      img.src = item.image || '';
      img.alt = '';
      img.onerror = () => {
        img.style.display = 'none';
      };

      const meta = document.createElement('div');
      meta.className = 'item-meta';
      const priceLine = item.listPrice
        ? ` · $${escapeHtml(item.listPrice)}`
        : item.price
          ? ` · ${escapeHtml(item.price)}`
          : '';
      const srcPrice =
        item.price && item.listPrice && String(item.price) !== String(item.listPrice)
          ? ` <span class="src-price">(was ${escapeHtml(item.price)})</span>`
          : '';
      const skuLine = renderSkuLine(item);
      const soldLine = renderSoldLine(item);
      meta.innerHTML =
        `<div class="title">${escapeHtml(item.title || 'Untitled')}</div>` +
        `<div class="sub">#${escapeHtml(item.itemNumber)}${priceLine}${srcPrice}</div>` +
        soldLine +
        skuLine +
        (item.errorMessage && (item.queueStatus === 'error' || item.queueStatus === 'duplicate')
          ? `<div class="error-msg">${escapeHtml(item.errorMessage)}</div>`
          : '');

      const actions = document.createElement('div');
      actions.className = 'item-actions';

      const badgeEl = document.createElement('span');
      badgeEl.className = `status-badge ${badge.cls}`;
      badgeEl.textContent = badge.text;
      if (badge.title) badgeEl.title = badge.title;
      actions.appendChild(badgeEl);

      main.addEventListener('click', () => selectQueueItem(idx));
      main.addEventListener('dblclick', () => openListingTab(item, true));
      main.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        openQueueContextMenu(e, idx, slot);
      });
      main.appendChild(img);
      main.appendChild(meta);
      main.appendChild(actions);

      row.appendChild(main);
      els.list.appendChild(row);
    });
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  async function saveState() {
    await chrome.storage.local.set({
      [STORAGE_KEY]: queue,
      [POS_KEY]: position,
      [CONCURRENCY_KEY]: concurrency,
      seller_cloner_search_url: els.input.value.trim(),
    });
  }

  async function loadState() {
    const data = await chrome.storage.local.get([
      STORAGE_KEY,
      POS_KEY,
      CONCURRENCY_KEY,
      'seller_cloner_search_url',
      'domain',
    ]);
    queue = Array.isArray(data[STORAGE_KEY]) ? data[STORAGE_KEY].map(initQueueItem) : [];
    position = typeof data[POS_KEY] === 'number' ? data[POS_KEY] : 0;
    concurrency = MAX_CONCURRENCY;
    ebayDomain = data.domain || 'com';
    if (data.seller_cloner_search_url) {
      els.input.value = data.seller_cloner_search_url;
    }
    if (els.concurrency) {
      els.concurrency.value = '1';
      els.concurrency.disabled = true;
    }
    await chrome.storage.local.set({ [CONCURRENCY_KEY]: 1 });
    await loadRegistry();
    try {
      const DG = global.CloneDuplicateGuard;
      if (DG?.syncSourceIdsFromRegistry) {
        await DG.syncSourceIdsFromRegistry(listedRegistry);
      }
    } catch (_) {}
    const pruned = await pruneQueueDuplicates();
    if (pruned > 0) {
      await saveState();
      setStatus(`Auto-removed ${pruned} duplicate(s) already on your store / clone history.`);
    }
    updateControls();
    renderList();
  }

  function parseSellerInput(raw) {
    raw = (raw || '').trim();
    const identity = globalThis.CloneStoreIdentity?.resolve(raw);
    if (!identity) throw new Error('Enter a seller URL or username.');
    return identity.scanUrl;
  }

  function waitTabComplete(tabId, timeoutMs = 120000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        chrome.tabs.onUpdated.removeListener(listener);
        clearInterval(abortPoll);
        reject(new Error('Timed out waiting for tab to load'));
      }, timeoutMs);

      const abortPoll = setInterval(() => {
        if (isAborted()) {
          clearTimeout(timer);
          clearInterval(abortPoll);
          chrome.tabs.onUpdated.removeListener(listener);
          reject(new Error('Cancelled'));
        }
      }, 150);

      function listener(id, info) {
        if (id === tabId && info.status === 'complete') {
          clearTimeout(timer);
          clearInterval(abortPoll);
          chrome.tabs.onUpdated.removeListener(listener);
          resolve();
        }
      }

      chrome.tabs.onUpdated.addListener(listener);
      chrome.tabs.get(tabId, (tab) => {
        if (chrome.runtime.lastError) {
          clearTimeout(timer);
          clearInterval(abortPoll);
          chrome.tabs.onUpdated.removeListener(listener);
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        if (tab.status === 'complete') {
          clearTimeout(timer);
          clearInterval(abortPoll);
          chrome.tabs.onUpdated.removeListener(listener);
          resolve();
        }
      });
    });
  }

  function isDraftUrl(url) {
    if (!url) return false;
    return url.includes('lstng') || url.includes('/sl/list') || url.includes('smart/create');
  }

  function waitForDraftTab(seedTabId, timeoutMs = 180000) {
    return new Promise((resolve, reject) => {
      let resolved = false;
      let seedWindowId = null;
      const allowedTabIds = new Set([seedTabId]);

      function cleanup() {
        chrome.tabs.onUpdated.removeListener(onUpdated);
        chrome.tabs.onCreated.removeListener(onCreated);
        clearInterval(abortPoll);
      }

      function finish(tabId) {
        if (resolved) return;
        resolved = true;
        clearTimeout(timer);
        cleanup();
        resolve(tabId);
      }

      function fail(err) {
        if (resolved) return;
        resolved = true;
        clearTimeout(timer);
        cleanup();
        reject(err);
      }

      function checkTab(tab) {
        if (!tab?.id || !allowedTabIds.has(tab.id) || !isDraftUrl(tab.url)) return false;
        finish(tab.id);
        return true;
      }

      function onUpdated(tabId, info, tab) {
        if (!allowedTabIds.has(tabId)) return;
        if (info.status === 'complete' || info.url) checkTab(tab);
      }

      function onCreated(tab) {
        if (seedWindowId !== null && tab?.windowId === seedWindowId && tab.id) {
          allowedTabIds.add(tab.id);
        }
      }

      const abortPoll = setInterval(() => {
        if (isAborted()) fail(new Error('Cancelled'));
      }, 150);

      const timer = setTimeout(() => {
        fail(new Error('Timed out waiting for create-listing page to open'));
      }, timeoutMs);

      chrome.tabs.get(seedTabId, (seedTab) => {
        if (chrome.runtime.lastError) {
          fail(new Error(chrome.runtime.lastError.message));
          return;
        }
        seedWindowId = seedTab.windowId;
        if (checkTab(seedTab)) return;
        chrome.tabs.onUpdated.addListener(onUpdated);
        chrome.tabs.onCreated.addListener(onCreated);
      });
    });
  }

  function sendTabMessage(tabId, message) {
    return new Promise((resolve, reject) => {
      chrome.tabs.sendMessage(tabId, message, (response) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve(response);
      });
    });
  }

  async function waitForDraftReady(tabId, timeoutMs = 90000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (isAborted()) throw new Error('Cancelled');
      try {
        const res = await sendTabMessage(tabId, { type: 'store_cloner_wait_ready' });
        if (res?.ready) return;
      } catch (_) {}
      await interruptibleSleep(250);
    }
  }

  async function sendTabMessageWithRetry(tabId, message, options = {}) {
    const { attempts = 12, delayMs = 1500, shouldAbort = () => false } = options;
    let lastErr;
    for (let i = 0; i < attempts; i++) {
      if (shouldAbort() || isAborted()) throw new Error('Cancelled');
      try {
        return await sendTabMessage(tabId, message);
      } catch (err) {
        lastErr = err;
        await interruptibleSleep(delayMs);
      }
    }
    throw lastErr || new Error('Could not reach eBay tab — reload the extension and try again.');
  }

  async function getEbayDomain() {
    const { domain } = await chrome.storage.local.get('domain');
    ebayDomain = domain || 'com';
    return ebayDomain;
  }

  /** Same resolver stock EcomSniper uses for “Look up this SKU” (btoa ASIN on listing page). */
  async function resolveCompetitorSku(item) {
    if (!item?.itemNumber) return { ok: false, source: 'none' };

    if (item.skuResolved && item.amazonAsin) {
      const asin = String(item.amazonAsin).trim();
      const sku =
        String(item.competitorSku || '').trim() ||
        (globalThis.EcomTrackerSku?.encodeSku?.(asin) || '');
      return {
        ok: true,
        sku,
        asin,
        source: item.skuSource || 'cached',
      };
    }

    const tab = await chrome.tabs.create({ url: itemListingUrl(item), active: false });
    trackTab(tab.id);
    try {
      await waitTabComplete(tab.id);
      await interruptibleSleep(item.skuResolved && item.amazonAsin ? 150 : 500);
      const res = await sendTabMessageWithRetry(
        tab.id,
        { type: 'get_competitor_sku', skipDescription: true },
        { shouldAbort: () => isAborted() }
      );
      const sku = String(res?.sku || '').trim();
      const asin = String(res?.asin || '').trim();
      const encoded =
        asin && globalThis.EcomTrackerSku?.encodeSku
          ? globalThis.EcomTrackerSku.encodeSku(asin)
          : sku;
      item.competitorSku = encoded;
      item.amazonAsin = asin;
      item.skuSource = res?.source || (encoded ? 'unknown' : 'none');
      item.skuResolved = true;
      item.skuPrefetching = false;
      if (Array.isArray(res?.itemSpecifics) && res.itemSpecifics.length) {
        item.itemSpecifics = res.itemSpecifics;
      }
      try {
        const imgRes = await sendTabMessageWithRetry(
          tab.id,
          { type: 'fetch_item_images_base64' },
          { shouldAbort: () => isAborted(), attempts: 6, delayMs: 600 }
        );
        if (Array.isArray(imgRes?.images) && imgRes.images.length) {
          item.imagesBase64 = imgRes.images;
          item.imageUrls = imgRes.urls || [];
        }
      } catch (_) {}
      return { ok: !!(encoded && asin), sku: encoded, asin, source: item.skuSource };
    } finally {
      untrackTab(tab.id);
      try {
        await chrome.tabs.remove(tab.id);
      } catch (_) {}
    }
  }

  async function prefetchQueueSkus() {
    if (!queue.length || isAborted()) return;

    const pending = queue.filter((item) => !item.skuResolved);
    if (!pending.length) return;

    const workers = Math.min(2, pending.length);
    let cursor = 0;
    let done = 0;
    let found = 0;

    setStatus(`Reading competitor SKUs (0/${pending.length}, ${workers} thread${workers === 1 ? '' : 's'})…`);

    async function worker() {
      while (!isAborted()) {
        const i = cursor++;
        if (i >= pending.length) break;
        const item = pending[i];
        item.skuPrefetching = true;
        renderList();

        try {
          const res = await resolveCompetitorSku(item);
          if (res.ok && res.asin) {
            found += 1;
            const dupReason = await checkDuplicate(item);
            if (dupReason) {
              queue = queue.filter((q) => q !== item);
            }
          }
        } catch (err) {
          console.warn('[StoreCloner] SKU prefetch failed', item.itemNumber, err);
          item.skuResolved = true;
          item.skuPrefetching = false;
        }

        done += 1;
        setStatus(`Reading competitor SKUs (${done}/${pending.length}) — ${found} with Amazon ASIN`);
        await saveState();
        renderList();
        if (done < pending.length && !isAborted()) {
          try {
            await interruptibleSleep(SKU_PREFETCH_GAP_MS);
          } catch (_) {
            break;
          }
        }
      }
    }

    await Promise.all(Array.from({ length: workers }, () => worker()));

    const missing = queue.filter((i) => i.skuResolved && !i.amazonAsin).length;
    if (missing) {
      setStatus(
        `SKU scan done — ${found} with Amazon ASIN, ${missing} without (not EcomSniper-encoded)`
      );
    } else if (found) {
      setStatus(`SKU scan done — all ${found} listings have Amazon ASIN`);
    }
  }

  function purchaseHistoryUrl(itemNumber) {
    return `https://www.ebay.${ebayDomain}/bin/purchaseHistory?item=${itemNumber}`;
  }

  async function waitForPurchaseHistoryReady(tabId, timeoutMs = 12000) {
    const start = Date.now();
    const emptyRe =
      /no purchases have been made|no purchase history|there (?:are|is) no (?:purchases|sales|transactions)|hasn['’]?t been purchased|has not been purchased|this listing has no|0 purchases/i;

    while (Date.now() - start < timeoutMs) {
      if (isAborted()) throw new Error('Cancelled');
      try {
        const [{ result }] = await chrome.scripting.executeScript({
          target: { tabId },
          func: (emptyPatternSource) => {
            const text = document.body?.innerText || '';
            const emptyRe = new RegExp(emptyPatternSource, 'i');
            const empty = emptyRe.test(text);
            const rows = document.querySelectorAll(
              'table.app-table tbody tr, table tbody tr, [class*="purchase-history"] tr, .app-table__row'
            );
            let dataRows = 0;
            rows.forEach((row) => {
              const t = (row.textContent || '').replace(/\s+/g, ' ').trim();
              if (!t || t.length < 8) return;
              if (/user id|date of purchase|quantity|price/i.test(t) && t.length < 80) return;
              dataRows += 1;
            });
            const blocked = /sign in|log in|captcha|access denied/i.test(text) && dataRows < 1 && !empty;
            return {
              rows: dataRows,
              blocked,
              empty,
              ready: dataRows > 0 || empty,
            };
          },
          args: [emptyRe.source],
        });
        if (result?.blocked) throw new Error('eBay asked for login on purchase history');
        if (result?.ready) {
          if (!result.empty) await interruptibleSleep(400);
          return result;
        }
      } catch (err) {
        if (/login/i.test(String(err.message || ''))) throw err;
      }
      await interruptibleSleep(400);
    }
    return { rows: 0, empty: true, ready: false, timedOut: true };
  }

  async function scrapeDeepSoldFromTab(tabId, windowDays) {
    const ready = await waitForPurchaseHistoryReady(tabId);

    if (ready?.empty) {
      return {
        ok: true,
        empty: true,
        totalSold: 0,
        soldRecent: 0,
        soldRecentDays: windowDays,
        transactionCount: 0,
        datedRows: 0,
        rowCount: 0,
        qtyTotal: 0,
      };
    }

    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ['IMPORTANT/overlays/competitor-cloner/sold_history.js'],
      });
    } catch (_) {
      /* may already be injected via content_scripts */
    }

    try {
      const res = await sendTabMessageWithRetry(
        tabId,
        { type: 'clone_scrape_purchase_history', days: windowDays },
        { shouldAbort: () => isAborted(), attempts: 6, delayMs: 400 }
      );
      if (res?.ok) {
        if (res.empty || (!res.transactionCount && !res.rowCount)) {
          return {
            ...res,
            ok: true,
            empty: true,
            soldRecent: 0,
            totalSold: res.totalSold ?? 0,
            transactionCount: 0,
          };
        }
        return res;
      }
    } catch (_) {
      /* try one more inject + message */
    }

    if (isAborted()) throw new Error('Cancelled');

    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ['IMPORTANT/overlays/competitor-cloner/sold_history.js'],
      });
      const res = await sendTabMessageWithRetry(
        tabId,
        { type: 'clone_scrape_purchase_history', days: windowDays },
        { shouldAbort: () => isAborted(), attempts: 4, delayMs: 400 }
      );
      if (res?.ok) {
        if (res.empty || (!res.transactionCount && !res.rowCount)) {
          return {
            ...res,
            ok: true,
            empty: true,
            soldRecent: 0,
            totalSold: res.totalSold ?? 0,
            transactionCount: 0,
          };
        }
        return res;
      }
    } catch (_) {
      /* fall through to empty */
    }

    // No rows / timeout — treat as zero sales so UI never stays on Checking…
    return {
      ok: true,
      empty: true,
      totalSold: 0,
      soldRecent: 0,
      soldRecentDays: windowDays,
      transactionCount: 0,
      datedRows: 0,
      rowCount: 0,
      timedOut: !!ready?.timedOut,
    };
  }

  async function resolveDeepSold(item, days) {
    if (!item?.itemNumber) throw new Error('Missing item number');
    const windowDays = days || getDeepSoldDays();

    item.deepSoldLoading = true;
    item.deepSoldStatus = 'loading';
    renderList();

    const tab = await chrome.tabs.create({
      url: purchaseHistoryUrl(item.itemNumber),
      active: false,
    });
    trackTab(tab.id);
    try {
      await waitTabComplete(tab.id);
      await interruptibleSleep(800);
      if (isAborted()) throw new Error('Cancelled');

      const res = await scrapeDeepSoldFromTab(tab.id, windowDays);

      if (res.totalSold != null) item.totalSold = res.totalSold;
      item.soldRecentDays = res.soldRecentDays || windowDays;

      // Empty purchase history ("no purchases have been made") → 0, not stuck/error
      if (res.empty || (res.soldRecent == null && !res.transactionCount)) {
        item.soldRecent = 0;
        item.deepSoldStatus = 'done';
        item.deepSoldLoading = false;
        return { ...res, soldRecent: 0, empty: true };
      }

      item.soldRecent = res.soldRecent ?? 0;
      item.deepSoldStatus = 'done';
      item.deepSoldLoading = false;
      return res;
    } catch (err) {
      item.deepSoldStatus = 'error';
      item.deepSoldLoading = false;
      throw err;
    } finally {
      untrackTab(tab.id);
      try {
        await chrome.tabs.remove(tab.id);
      } catch (_) {}
    }
  }


  async function deepSoldCheckItem(idx) {
    const item = queue[idx];
    if (!item || item.deepSoldLoading || deepSoldRunning) return;

    resetStopFlags();
    await getEbayDomain();
    deepSoldRunning = true;
    updateControls();
    try {
      setStatus(`Deep sold check for #${item.itemNumber}…`);
      const res = await resolveDeepSold(item, getDeepSoldDays());
      await saveState();
      setStatus(
        `Deep sold — #${item.itemNumber}: ${res.soldRecent ?? 0} sold in last ${res.soldRecentDays || getDeepSoldDays()} days`
      );
      renderList();
    } catch (err) {
      console.error(err);
      setStatus('Deep sold check failed: ' + (err?.message || err));
      renderList();
    } finally {
      deepSoldRunning = false;
      updateControls();
    }
  }

  async function deepSoldCheckTopN() {
    if (deepSoldRunning || scanning || cloneSessionActive || !queue.length) return;

    resetStopFlags();
    await getEbayDomain();

    const topN = getDeepSoldTopN();
    const days = getDeepSoldDays();
    const candidates = queue
      .map((item, idx) => ({ item, idx }))
      .filter(({ item }) => !item.deepSoldLoading)
      .sort((a, b) => (b.item.totalSold ?? -1) - (a.item.totalSold ?? -1))
      .slice(0, topN);

    if (!candidates.length) {
      setStatus('All top listings already have deep sold data.');
      return;
    }

    deepSoldRunning = true;
    updateControls();

    const workers = Math.min(getDeepSoldThreads(), candidates.length);
    let cursor = 0;
    let done = 0;

    setStatus(`Deep sold check (0/${candidates.length}, ${workers} thread${workers === 1 ? '' : 's'}, slowed)…`);

    async function worker() {
      while (!isAborted()) {
        const i = cursor++;
        if (i >= candidates.length) break;
        const { item } = candidates[i];
        try {
          await resolveDeepSold(item, days);
        } catch (err) {
          console.warn('[StoreCloner] deep sold failed', item.itemNumber, err);
        }
        done += 1;
        setStatus(`Deep sold check (${done}/${candidates.length})…`);
        await saveState();
        renderList();
        // Pace tabs so eBay does not rate-limit (even at 2 threads)
        if (done < candidates.length && !isAborted()) {
          try {
            await interruptibleSleep(DEEP_SOLD_GAP_MS);
          } catch (_) {
            break;
          }
        }
      }
    }

    try {
      await Promise.all(Array.from({ length: workers }, () => worker()));
      if (isAborted()) {
        setStatus('Deep sold check stopped.');
      } else {
        setStatus(`Deep sold done — checked top ${candidates.length} listings (${days}-day window).`);
      }
    } finally {
      deepSoldRunning = false;
      updateControls();
      renderList();
    }
  }

  async function openAndFillOneItem(item) {
    if (isAborted()) throw new Error('Cancelled');
    if (!globalThis.ClonePipeline?.runOne && !globalThis.CloneEngine?.runOne) {
      throw new Error('Clone pipeline not loaded — reload the extension');
    }
    const runOne = globalThis.ClonePipeline?.runOne || globalThis.CloneEngine.runOne;
    const listPrice = undercutPrice(item.price);
    item.listPrice = listPrice;
    return runOne({
      item,
      listPrice,
      itemUrl: (it) => itemListingUrl(it),
      setStatus,
      isAborted,
      trackTab,
      untrackTab,
    });
  }

  async function advancePastItem(idx, reason) {
    queue[idx].queueStatus = reason.status;
    queue[idx].errorMessage = reason.message || null;
    slots = slots.filter((s) => s.queueIdx !== idx);

    if (idx === position) {
      position += 1;
      await saveState();
    }

    renderList();
    updateControls();
    // Sequential runner continues on its own
  }

  async function failSlot(slot, err) {
    if (isAborted()) return;
    const msg = err?.message || String(err);
    console.error('[StoreCloner] item failed', slot.queueIdx, msg);
    slot.status = 'error';
    slot.error = msg;
    if (queue[slot.queueIdx]) {
      queue[slot.queueIdx].queueStatus = 'error';
      queue[slot.queueIdx].errorMessage = msg;
    }
    slots = slots.filter((s) => s.queueIdx !== slot.queueIdx);
    setStatus(`ERROR on #${slot.item.itemNumber}: ${msg}`);
    updateControls();
    renderList();
  }

  async function skipDuplicateSlot(slot, reason) {
    if (isAborted()) return;
    setStatus(`Duplicate skipped: ${slot.item.title || slot.item.itemNumber}`);
    await advancePastItem(slot.queueIdx, { status: 'duplicate', message: reason });
  }

  async function processSlot(slot) {
    if (isAborted() || !cloneSessionActive) return;
    if (slot.started) return;
    slot.started = true;

    const dupReason = await checkDuplicate(slot.item);
    if (dupReason) {
      await skipDuplicateSlot(slot, dupReason);
      return;
    }

    if (els.skipNoSku?.checked && slot.item.skuResolved && !slot.item.amazonAsin) {
      await advancePastItem(slot.queueIdx, {
        status: 'duplicate',
        message: 'No encoded Amazon SKU on competitor listing',
      });
      return;
    }

    try {
      setStatus(`Preparing ${slot.queueIdx + 1}/${queue.length}: ${slot.item.title || slot.item.itemNumber}`);
      // Kill any leftover listing tabs before opening a new one
      await closeTrackedTabs();
      slot.draftTabId = await openAndFillOneItem(slot.item);
      if (isAborted()) return;

      try {
        await chrome.runtime.sendMessage({
          type: 'clone_suite_register_draft',
          payload: {
            sourceItemNumber: slot.item.itemNumber,
            draftTabId: slot.draftTabId,
            title: slot.item.title,
            listPrice: slot.item.listPrice,
            sourcePrice: slot.item.price,
            sellerUrl: els.input?.value?.trim() || '',
          },
        });
      } catch (_) {}

      if (window.CloneUI?.renderLiveTable) window.CloneUI.renderLiveTable();

      await markItemListed(slot.item, slot.draftTabId);
      slot.status = 'done';
      slot.error = null;
      queue[slot.queueIdx].queueStatus = 'done';
      slots = slots.filter((s) => s.queueIdx !== slot.queueIdx);
      if (slot.queueIdx === position) {
        position += 1;
        skipFinishedStatuses();
      }
      setStatus(
        TEST_ONE_ITEM_ONLY
          ? `Done with #${slot.item.itemNumber} — stopped after 1 item (testing). Click Clone for the next.`
          : `Draft opened for #${slot.item.itemNumber} — publish on eBay when ready (${position}/${queue.length})`
      );
    } catch (err) {
      if (err.message === 'Cancelled' || isAborted()) return;
      if (queue[slot.queueIdx]?.queueStatus === 'preparing') {
        queue[slot.queueIdx].queueStatus = 'pending';
      }
      await failSlot(slot, err);
      return;
    }

    renderList();
    updateControls();
  }

  function findNextQueueIndex() {
    for (let i = position; i < queue.length; i++) {
      if (slots.some((s) => s.queueIdx === i)) continue;
      if (['error', 'duplicate', 'done'].includes(queue[i].queueStatus)) continue;
      return i;
    }
    return -1;
  }

  async function refillSlots() {
    if (!cloneSessionActive || isAborted()) return;
    if (slotRunnerBusy) return;
    slotRunnerBusy = true;
    concurrency = MAX_CONCURRENCY;

    try {
      while (cloneSessionActive && !isAborted()) {
        skipFinishedStatuses();
        await saveState();

        // Only one draft tab in flight — ever
        if (slots.length > 0) break;

        const nextIdx = findNextQueueIndex();
        if (nextIdx < 0) {
          if (scanning) {
            setStatus(`Waiting for more listings… (${queue.length} queued)`);
          } else if (position >= queue.length) {
            endSession('All queued listings processed.');
          }
          break;
        }

        const item = queue[nextIdx];
        const slot = {
          queueIdx: nextIdx,
          item,
          draftTabId: null,
          status: 'preparing',
          error: null,
          started: false,
        };
        item.queueStatus = 'preparing';
        slots = [slot];
        renderList();
        updateControls();
        setStatus(`One at a time — #${item.itemNumber} (${nextIdx + 1}/${queue.length})`);

        try {
          await processSlot(slot);
        } catch (err) {
          if (!isAborted()) console.error('[StoreCloner] slot failed', nextIdx, err);
        }

        slots = slots.filter((s) => s.queueIdx !== nextIdx);

        // Testing: one item only — do not open another tab
        if (TEST_ONE_ITEM_ONLY) {
          endSession(
            `Stopped after 1 item (testing). Close extra eBay tabs if any, then click Clone for the next.`
          );
          break;
        }
      }
    } finally {
      slotRunnerBusy = false;
    }
  }

  async function startCloneSession() {
    if (cloneSessionActive || queue.length === 0) return;

    resetStopFlags();
    resetStuckPreparing();
    slots = [];
    slotRunnerBusy = false;

    // Kill leftover listing tabs from a previous run before starting
    await closeTrackedTabs();

    if (globalThis.EcomFastListing?.ensureNormalListingMode) {
      await globalThis.EcomFastListing.ensureNormalListingMode();
    } else {
      await chrome.storage.local.set({ fastListingEnabled: false });
    }

    try {
      await chrome.runtime.sendMessage({ type: 'clone_suite_clear_sku_session' });
    } catch (_) {}

    for (const item of queue) {
      if (item.amazonAsin) {
        const encoded =
          globalThis.EcomTrackerSku?.encodeSku?.(String(item.amazonAsin).trim().toUpperCase()) ||
          String(item.competitorSku || '').trim();
        item.competitorSku = encoded;
        await chrome.runtime.sendMessage({
          type: 'clone_suite_set_item_sku',
          itemNumber: item.itemNumber,
          sku: encoded,
          asin: item.amazonAsin,
          imageUrl: item.image || '',
        });
      }
    }

    if (selectedIndex != null && selectedIndex >= 0 && selectedIndex < queue.length) {
      position = selectedIndex;
    }
    skipFinishedStatuses();

    cloneSessionActive = true;
    slotRunnerBusy = false;
    concurrency = MAX_CONCURRENCY;
    if (els.concurrency) els.concurrency.value = '1';
    await chrome.storage.local.set({ [CONCURRENCY_KEY]: 1 });
    await saveState();

    setStatus(
      TEST_ONE_ITEM_ONLY
        ? `Testing — cloning 1 item only (#${position + 1})…`
        : `Cloning one at a time from item ${position + 1}/${queue.length}…`
    );
    updateControls();
    renderList();
    await refillSlots();
  }

  function endSession(message) {
    cloneSessionActive = false;
    slotRunnerBusy = false;
    slots = [];
    if (message) setStatus(message);
    updateControls();
    renderList();
  }

  async function advanceQueue() {
    if (position >= queue.length) return;

    const completedIdx = position;
    const completedSlot = slots.find((s) => s.queueIdx === completedIdx);

    if (queue[completedIdx]) {
      if (completedSlot?.status === 'ready') {
        await markItemListed(queue[completedIdx], completedSlot.draftTabId);
      }
      queue[completedIdx].queueStatus = 'done';
    }

    position += 1;
    selectedIndex = position < queue.length ? position : null;
    slots = slots.filter((s) => s.queueIdx >= position);

    await saveState();
    renderList();
    updateControls();

    if (isAborted()) return;

    if (!cloneSessionActive) {
      setStatus(`Marked done — now at item ${Math.min(position + 1, queue.length)}/${queue.length}. Click Start to continue.`);
      return;
    }

    skipFinishedStatuses();
    await refillSlots();

    if (position >= queue.length && !scanning && slots.length === 0) {
      endSession('All queued listings processed.');
    }
  }

  function skipCurrentItem() {
    if (!cloneSessionActive || position >= queue.length) return;
    queue[position].queueStatus = 'done';
    setStatus(`Skipped item ${position + 1}.`);
    advanceQueue();
  }

  async function scanListings() {
    const raw = els.input.value;
    const identity = globalThis.CloneStoreIdentity?.resolve(raw);
    const searchUrl = parseSellerInput(raw);
    if (identity?.storeUrl) {
      els.input.value = identity.storeUrl;
    } else {
      els.input.value = searchUrl;
    }

    if (!(await ensureStoreIndexBeforeScan())) {
      return;
    }

    await chrome.storage.local.set({
      competitor_repricer_seller_url: searchUrl,
      competitor_store_display_url: identity?.storeUrl || '',
    });

    scanning = true;
    resetStopFlags();
    queue = [];
    position = 0;
    slots = [];
    selectedIndex = null;
    queuePage = 0;
    cloneSessionActive = false;
    await chrome.storage.local.set({ tracker_sku_resolve_cache: {}, tracker_sku_resolve_cache_v: 2 });
    try {
      await chrome.runtime.sendMessage({ type: 'clone_suite_clear_sku_session' });
    } catch (_) {}
    await saveState();
    renderList();
    updateControls();

    setStatus('Opening seller search…');
    await loadRegistry();
    const DG = global.CloneDuplicateGuard;
    const scanDupOpts = DG ? await buildDupIndexOpts({ queue: [] }) : null;
    let duplicateIndex = scanDupOpts ? DG.buildDuplicateIndex(scanDupOpts) : null;
    let scanDuplicatesSkipped = 0;

    let tab;
    const maxPages = 100;
    const seenIds = new Set();
    const seenTitles = new Set();

    try {
      tab = await chrome.tabs.create({ url: searchUrl, active: true });
      trackTab(tab.id);
      await waitTabComplete(tab.id);

      for (let page = 0; page < maxPages; page++) {
        if (stopScanRequested || isAborted()) break;

        await interruptibleSleep(page === 0 ? 2500 : 3000);
        setStatus(`Scanning page ${page + 1}… (${queue.length} listings queued)`);

        const response = await sendTabMessageWithRetry(
          tab.id,
          { type: 'scan_seller_search_items' },
          { shouldAbort: () => isAborted() }
        );

        if (!response || !Array.isArray(response.items)) {
          throw new Error('Could not read listings. Make sure you are logged into eBay on this browser.');
        }

        for (const raw of response.items) {
          if (seenIds.has(raw.itemNumber)) {
            scanDuplicatesSkipped += 1;
            continue;
          }

          const normTitle = normalizeTitle(raw.title);
          if (normTitle && seenTitles.has(normTitle)) {
            scanDuplicatesSkipped += 1;
            continue;
          }

          const candidate = initQueueItem({
            ...raw,
            listPrice: undercutPrice(raw.price),
          });

          if (DG && duplicateIndex) {
            const enrichOpts = {
              registry: listedRegistry,
              skuByItem: scanDupOpts?.skuByItem || {},
            };
            // Hard block: permanent listed source IDs + ASIN / registry checks
            if (
              Array.isArray(scanDupOpts?.listedSourceIds) &&
              scanDupOpts.listedSourceIds.includes(String(raw.itemNumber))
            ) {
              scanDuplicatesSkipped += 1;
              continue;
            }
            if (listedRegistry[raw.itemNumber]) {
              scanDuplicatesSkipped += 1;
              continue;
            }
            const dupReason = DG.checkItemDuplicate(candidate, duplicateIndex, enrichOpts);
            if (dupReason) {
              scanDuplicatesSkipped += 1;
              continue;
            }
          } else if (listedRegistry[raw.itemNumber]) {
            scanDuplicatesSkipped += 1;
            continue;
          }

          seenIds.add(raw.itemNumber);
          if (normTitle) seenTitles.add(normTitle);

          if (DG && duplicateIndex) {
            duplicateIndex.sourceItemNumbers.add(String(raw.itemNumber));
            const asin = DG.asinFromItem(candidate);
            if (asin) duplicateIndex.asins.set(asin, String(raw.itemNumber));
          }

          queue.push(candidate);
        }

        setStatus(
          `Scanning page ${page + 1}… (${queue.length} queued, ${scanDuplicatesSkipped} duplicates skipped)`
        );

        await saveState();
        renderList();
        updateControls();

        if (cloneSessionActive) refillSlots();

        if (!response.nextPageUrl || stopScanRequested) break;

        await chrome.tabs.update(tab.id, { url: response.nextPageUrl });
        await waitTabComplete(tab.id);
      }

      if (!stopScanRequested && !isAborted() && queue.length) {
        await prefetchQueueSkus();
        const pruned = await pruneQueueDuplicates();
        if (pruned > 0) {
          scanDuplicatesSkipped += pruned;
          await saveState();
          renderList();
          updateControls();
        }
      }

      if (stopScanRequested) {
        setStatus(`Scan stopped — ${queue.length} queued (${scanDuplicatesSkipped} duplicates skipped).`);
      } else if (!isAborted()) {
        const withSku = queue.filter((i) => i.amazonAsin).length;
        const withSold = queue.filter((i) => i.totalSold != null).length;
        setStatus(
          `Scan complete — ${queue.length} queued, ${scanDuplicatesSkipped} duplicates skipped, ${withSku} with Amazon ASIN, ${withSold} with sold counts.`
        );
      }
    } finally {
      if (tab?.id) {
        untrackTab(tab.id);
        try {
          await chrome.tabs.remove(tab.id);
        } catch (_) {}
      }
      scanning = false;
      if (!sessionAborted) stopScanRequested = false;
      updateControls();
      renderList();
      if (cloneSessionActive && !isAborted()) refillSlots();
    }
  }

  els.concurrency?.addEventListener('change', async () => {
    // Locked to 1 for testing — ignore UI changes
    concurrency = MAX_CONCURRENCY;
    if (els.concurrency) els.concurrency.value = '1';
    await chrome.storage.local.set({ [CONCURRENCY_KEY]: 1 });
    await saveState();
  });

  els.minSoldFilter?.addEventListener('input', () => {
    queuePage = 0;
    renderList();
  });
  els.soldSortSelect?.addEventListener('change', () => {
    queuePage = 0;
    renderList();
  });
  els.deepSoldTopButton?.addEventListener('click', () => {
    deepSoldCheckTopN().catch((err) => {
      console.error(err);
      deepSoldRunning = false;
      updateControls();
      setStatus('Deep sold batch failed: ' + err.message);
    });
  });

  els.scan.addEventListener('click', () => {
    scanListings().catch((err) => {
      console.error(err);
      scanning = false;
      stopScanRequested = false;
      setStatus('Scan failed: ' + err.message);
      updateControls();
      renderList();
    });
  });

  els.start.addEventListener('click', () => {
    startCloneSession().catch((err) => {
      console.error(err);
      endSession('Clone run failed: ' + err.message);
    });
  });

  els.stop.addEventListener('click', () => {
    const msg = scanning
      ? 'Scan stopped.'
      : deepSoldRunning
        ? 'Deep sold check stopped.'
        : cloneSessionActive
          ? `STOPPED at ${position}/${queue.length}.`
          : 'Stopped.';
    panicStop(msg);
  });

  els.deepSoldStopButton?.addEventListener('click', () => {
    if (!deepSoldRunning) return;
    panicStop('Deep sold check stopped.');
  });

  els.clear.addEventListener('click', async () => {
    if (scanning || cloneSessionActive) return;
    queue = [];
    position = 0;
    selectedIndex = null;
    queuePage = 0;
    await saveState();
    setStatus('Queue cleared.');
    renderList();
    updateControls();
  });

  if (els.clearRegistry) {
    els.clearRegistry.addEventListener('click', async () => {
      if (scanning || cloneSessionActive) return;
      if (!confirm('Clear clone history? Duplicate protection will reset.')) return;
      listedRegistry = {};
      await saveRegistry();
      setStatus('Clone history cleared.');
      updateControls();
    });
  }

  if (els.syncStoreButton) {
    els.syncStoreButton.addEventListener('click', async () => {
      if (scanning || cloneSessionActive) return;
      try {
        els.syncStoreButton.disabled = true;
        const res = await syncMyStoreListings();
        if (res.asins > 0) {
          setStatus(
            `Optional backfill done — ${res.total} listings, ${res.asins} Custom Label ASINs added.`
          );
        } else {
          setStatus(
            `Optional backfill — ${res.total} listings found, none with Tracker Custom Labels.`
          );
          alert(
            `Found ${res.total} of your listings.\n\n` +
              'None have a Tracker Custom Label (btoa ASIN).\n\n' +
              'Primary duplicate protection still works the same as EcomSniper: ASINs are remembered when you List.'
          );
        }
      } catch (err) {
        console.error(err);
        setStatus('Store fetch failed: ' + err.message);
        alert('Store fetch failed: ' + err.message);
      } finally {
        els.syncStoreButton.disabled = false;
        updateControls();
        refreshStoreIndex();
      }
    });
  }

  if (els.clearStoreIndex) {
    els.clearStoreIndex.addEventListener('click', async () => {
      if (scanning || cloneSessionActive) return;
      if (!confirm('Clear your store ASIN index? Duplicate blocking against your store will stop until you reload it.')) {
        return;
      }
      const DG = global.CloneDuplicateGuard;
      if (!DG) return;
      await DG.saveMyStoreIndex({ listings: [], itemNumbers: [], asins: {}, normTitles: [] });
      setStatus('Store ASIN index cleared.');
      refreshStoreIndex();
      updateControls();
    });
  }

  if (els.importStoreCsvButton && els.importStoreCsvInput) {
    els.importStoreCsvButton.addEventListener('click', () => {
      if (scanning || cloneSessionActive) return;
      els.importStoreCsvInput.click();
    });
    els.importStoreCsvInput.addEventListener('change', async () => {
      const file = els.importStoreCsvInput.files?.[0];
      els.importStoreCsvInput.value = '';
      if (!file || !global.CloneDuplicateGuard) return;
      try {
        els.importStoreCsvButton.disabled = true;
        const text = await file.text();
        const res = await global.CloneDuplicateGuard.importListingCsv(text);
        refreshStoreIndex();
        const msg = `Imported ${res.added} rows — ${res.total} listings, ${res.asins} ASINs indexed.`;
        setStatus(msg);
        if (!res.asins) {
          alert(
            'CSV imported — no EcomSniper SKUs found in the Custom Label column.\n\n' +
              'This only affects optional duplicate skip on YOUR store.\n\n' +
              'You can still scan competitors normally — paste their username and click Scan.'
          );
        }
      } catch (err) {
        console.error(err);
        setStatus('CSV import failed: ' + err.message);
        alert('CSV import failed: ' + err.message);
      } finally {
        els.importStoreCsvButton.disabled = false;
        updateControls();
      }
    });
  }

  if (els.exportDiscordFeed) {
    els.exportDiscordFeed.addEventListener('click', () => {
      if (scanning || cloneSessionActive) return;
      exportDiscordFeed();
    });
  }

  let dupReconcileTimer = null;
  function scheduleDupReconcile() {
    clearTimeout(dupReconcileTimer);
    dupReconcileTimer = setTimeout(() => {
      reconcileListedFromStorage().catch((err) =>
        console.warn('[StoreCloner] reconcile duplicates:', err)
      );
    }, 250);
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    const keys = [
      'seller_cloner_queue',
      'seller_cloner_registry',
      'clone_my_store_index',
      'clone_sku_by_item',
      'clone_listed_source_ids',
      '_k2be7f691',
      'clone_suite_queue_bump',
      'clone_suite_last_listed',
    ];
    if (!keys.some((k) => changes[k])) return;

    // External List To Ebay may rewrite the queue — adopt it, then prune again
    if (changes.seller_cloner_queue?.newValue && Array.isArray(changes.seller_cloner_queue.newValue)) {
      if (!cloneSessionActive && !scanning) {
        queue = changes.seller_cloner_queue.newValue.map(initQueueItem);
      }
    }
    if (changes.clone_suite_last_listed?.newValue?.itemNumber) {
      const id = String(changes.clone_suite_last_listed.newValue.itemNumber);
      queue = queue.filter((item) => String(item.itemNumber) !== id);
    }
    scheduleDupReconcile();
  });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type !== 'clone_suite_queue_item_listed') return false;
    (async () => {
      const id = String(message.itemNumber || '').trim();
      if (id) {
        const before = queue.length;
        queue = queue.filter((item) => String(item.itemNumber) !== id);
        if (queue.length !== before) await saveState();
      }
      await reconcileListedFromStorage();
      sendResponse({ ok: true });
    })().catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  });

  loadState();
})();
