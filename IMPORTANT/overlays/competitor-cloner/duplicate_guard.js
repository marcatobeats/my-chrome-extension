/**
 * Duplicate protection — same source as EcomSniper Amazon "Duplicate" stamp.
 *
 * EcomSniper stores listed ASINs as btoa(ASIN) in chrome.storage.local[_k2be7f691]
 * whenever you List. We read that list on scan and append the same way when we list.
 *
 * We ALSO keep a permanent set of competitor source item numbers
 * (clone_listed_source_ids) so a cloned eBay listing never reappears in the
 * queue even before/without an ASIN.
 */
(function (global) {
  const MY_STORE_INDEX_KEY = 'clone_my_store_index';
  /** EcomSniper Tracker listed-ASIN set (do not rename — shared with vendor). */
  const TRACKER_LISTED_ASINS_KEY = '_k2be7f691';
  /** Permanent blocklist of competitor item IDs we already cloned. */
  const LISTED_SOURCE_IDS_KEY = 'clone_listed_source_ids';

  function normalizeTitle(title) {
    return String(title || '')
      .toLowerCase()
      .replace(/[^\w\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function asinFromSku(sku) {
    const s = String(sku || '').trim();
    if (!s) return '';
    try {
      return String(global.EcomTrackerSku?.decodeAsin?.(s) || '').trim().toUpperCase();
    } catch (_) {
      return '';
    }
  }

  function asinFromItem(item) {
    const direct = String(item?.amazonAsin || item?.asin || '').trim().toUpperCase();
    if (direct && /^[A-Z0-9]{10}$/.test(direct)) return direct;
    return asinFromSku(item?.competitorSku || item?.sku || item?.customLabel || '');
  }

  function decodeTrackerEntry(entry) {
    if (entry == null) return '';
    if (typeof entry === 'string') {
      try {
        return asinFromSku(entry) || String(atob(entry) || '').trim().toUpperCase();
      } catch (_) {
        return asinFromSku(entry);
      }
    }
    if (typeof entry === 'object') {
      const sku = entry.SKU || entry.sku || entry.asin || '';
      return asinFromSku(sku) || decodeTrackerEntry(String(sku || ''));
    }
    return '';
  }

  /** ASINs EcomSniper already knows as listed (Amazon Duplicate stamp source). */
  async function loadTrackerListedAsins() {
    try {
      const data = await chrome.storage.local.get(TRACKER_LISTED_ASINS_KEY);
      const raw = data[TRACKER_LISTED_ASINS_KEY];
      if (!Array.isArray(raw)) return [];
      const out = [];
      const seen = new Set();
      for (const entry of raw) {
        const asin = decodeTrackerEntry(entry);
        if (!asin || !/^[A-Z0-9]{10}$/.test(asin) || seen.has(asin)) continue;
        seen.add(asin);
        out.push(asin);
      }
      return out;
    } catch (_) {
      return [];
    }
  }

  async function loadTrackerListedAsinsMap() {
    const map = {};
    for (const asin of await loadTrackerListedAsins()) {
      map[asin] = 'tracker';
    }
    return map;
  }

  async function loadListedSourceIds() {
    try {
      const data = await chrome.storage.local.get(LISTED_SOURCE_IDS_KEY);
      const raw = data[LISTED_SOURCE_IDS_KEY];
      if (!Array.isArray(raw)) return [];
      return [...new Set(raw.map((id) => String(id || '').trim()).filter(Boolean))];
    } catch (_) {
      return [];
    }
  }

  async function rememberSourceItemIds(ids) {
    const incoming = [
      ...new Set(
        (ids || [])
          .map((id) => String(id || '').trim())
          .filter((id) => /^\d{6,15}$/.test(id))
      ),
    ];
    if (!incoming.length) return loadListedSourceIds();

    const existing = await loadListedSourceIds();
    const set = new Set(existing);
    let changed = false;
    for (const id of incoming) {
      if (set.has(id)) continue;
      set.add(id);
      changed = true;
    }
    if (changed) {
      await chrome.storage.local.set({ [LISTED_SOURCE_IDS_KEY]: [...set] });
    }
    return [...set];
  }

  /**
   * Same write path as EcomSniper List — push btoa(ASIN) if not already present.
   * Safe to call after clone/publish; never removes existing entries.
   */
  async function rememberTrackerAsins(asins) {
    const incoming = [...new Set(
      (asins || [])
        .map((a) => String(a || '').trim().toUpperCase())
        .filter((a) => /^[A-Z0-9]{10}$/.test(a))
    )];
    if (!incoming.length) return loadTrackerListedAsins();

    const data = await chrome.storage.local.get(TRACKER_LISTED_ASINS_KEY);
    let list = Array.isArray(data[TRACKER_LISTED_ASINS_KEY])
      ? data[TRACKER_LISTED_ASINS_KEY].slice()
      : [];

    const existingEncoded = new Set();
    for (const entry of list) {
      if (typeof entry === 'string') existingEncoded.add(entry);
      else if (entry && typeof entry === 'object' && entry.SKU) {
        existingEncoded.add(String(entry.SKU));
      }
    }

    let changed = false;
    for (const asin of incoming) {
      const encoded =
        global.EcomTrackerSku?.encodeSku?.(asin) ||
        (typeof btoa === 'function' ? btoa(asin) : '');
      if (!encoded || existingEncoded.has(encoded)) continue;
      list.push(encoded);
      existingEncoded.add(encoded);
      changed = true;
    }

    if (changed) {
      await chrome.storage.local.set({ [TRACKER_LISTED_ASINS_KEY]: list });
    }
    return loadTrackerListedAsins();
  }

  /**
   * Single write path after any successful clone/list.
   * Permanently blocks this competitor item ID + ASIN from future scans/queues.
   */
  async function rememberClonedCompetitor(row) {
    const sourceId = String(
      row?.sourceItemNumber || row?.itemNumber || row?.competitorItemNumber || ''
    ).trim();
    const ourId = String(row?.ourItemNumber || '').trim();
    const title = String(row?.title || '').trim();
    const sku = String(row?.sku || row?.competitorSku || '').trim();
    const asin = asinFromItem(row);

    if (sourceId) await rememberSourceItemIds([sourceId]);
    if (asin) await rememberTrackerAsins([asin]);

    const storeRows = [];
    if (ourId || asin) {
      storeRows.push({
        itemNumber: ourId || sourceId,
        title,
        sku,
        amazonAsin: asin,
        competitorSku: sku,
        asin,
      });
    }
    if (storeRows.length) {
      return rememberListings(storeRows);
    }
    return loadMyStoreIndex();
  }

  function parseCsvText(text) {
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;
    const src = String(text || '').replace(/^\uFEFF/, '');

    for (let i = 0; i < src.length; i++) {
      const c = src[i];
      const next = src[i + 1];

      if (inQuotes) {
        if (c === '"' && next === '"') {
          field += '"';
          i++;
        } else if (c === '"') {
          inQuotes = false;
        } else {
          field += c;
        }
        continue;
      }

      if (c === '"') {
        inQuotes = true;
      } else if (c === ',' || c === '\t') {
        row.push(field.trim());
        field = '';
      } else if (c === '\n' || (c === '\r' && next === '\n')) {
        if (c === '\r') i++;
        row.push(field.trim());
        if (row.some((cell) => cell !== '')) rows.push(row);
        row = [];
        field = '';
      } else if (c !== '\r') {
        field += c;
      }
    }

    if (field.length || row.length) {
      row.push(field.trim());
      if (row.some((cell) => cell !== '')) rows.push(row);
    }

    return rows;
  }

  function headerIndex(headers, names) {
    for (const name of names) {
      const i = headers.findIndex(
        (h) => h === name || h.includes(name) || name.includes(h)
      );
      if (i >= 0) return i;
    }
    return -1;
  }

  function rowsFromCsv(text) {
    const matrix = parseCsvText(text);
    if (!matrix.length) return [];

    const headers = matrix[0].map((h) =>
      String(h || '')
        .trim()
        .toLowerCase()
        .replace(/^"|"$/g, '')
    );

    const itemCol = headerIndex(headers, [
      'item number',
      'item id',
      'listing id',
      'item number (itemid)',
      'itemid',
    ]);
    const titleCol = headerIndex(headers, ['title', 'item title', 'listing title']);
    const skuCol = headerIndex(headers, [
      'custom label',
      'custom label (sku)',
      'sku',
      'customlabel',
      'custom label(sku)',
    ]);

    const listings = [];
    for (let i = 1; i < matrix.length; i++) {
      const parts = matrix[i];
      const itemNumber = itemCol >= 0 ? String(parts[itemCol] || '').trim() : '';
      const title = titleCol >= 0 ? String(parts[titleCol] || '').trim() : '';
      const sku = skuCol >= 0 ? String(parts[skuCol] || '').trim() : '';
      const cleanItem = itemNumber.replace(/\D/g, '') || itemNumber;
      const asin = asinFromSku(sku);
      if (!cleanItem && !asin && !title) continue;
      listings.push({
        itemNumber: cleanItem,
        title,
        sku,
        asin,
      });
    }
    return listings;
  }

  function buildIndexFromListings(listings) {
    const asins = {};
    const itemNumbers = [];
    const normalized = [];

    for (const row of listings || []) {
      const itemNumber = String(row.itemNumber || '').trim();
      const title = String(row.title || '').trim();
      const sku = String(row.sku || row.competitorSku || '').trim();
      const asin = asinFromItem(row);

      if (itemNumber) itemNumbers.push(itemNumber);
      if (asin) asins[asin] = itemNumber || 'store';
      normalized.push({ itemNumber, title, sku, asin });
    }

    return {
      listings: normalized,
      itemNumbers: [...new Set(itemNumbers)],
      asins,
      normTitles: [],
      updatedAt: new Date().toISOString(),
    };
  }

  function emptyIndex() {
    return {
      sourceItemNumbers: new Set(),
      asins: new Map(),
      ourItemNumbers: new Set(),
    };
  }

  function addRegistryEntry(index, { sourceId, asin }) {
    if (sourceId) index.sourceItemNumbers.add(String(sourceId));
    const a = String(asin || '').trim().toUpperCase();
    if (a) index.asins.set(a, String(sourceId || 'cloned'));
  }

  function buildDuplicateIndex({
    registry = {},
    queue = [],
    myStoreIndex = null,
    excludeSourceId = null,
    skuByItem = null,
    trackerAsins = null,
    listedSourceIds = null,
  } = {}) {
    const index = emptyIndex();
    const excludeId = excludeSourceId != null ? String(excludeSourceId) : '';

    // Permanent competitor item IDs we already cloned (survives queue clears)
    for (const id of listedSourceIds || []) {
      const sid = String(id || '').trim();
      if (sid) index.sourceItemNumbers.add(sid);
    }

    // Primary: EcomSniper Tracker listed ASINs (same as Amazon Duplicate stamp)
    const tracker =
      trackerAsins && typeof trackerAsins === 'object' && !Array.isArray(trackerAsins)
        ? trackerAsins
        : null;
    if (tracker) {
      for (const [asin, id] of Object.entries(tracker)) {
        const a = String(asin || '').trim().toUpperCase();
        if (a) index.asins.set(a, String(id || 'tracker'));
      }
    } else if (Array.isArray(trackerAsins)) {
      for (const asin of trackerAsins) {
        const a = String(asin || '').trim().toUpperCase();
        if (a) index.asins.set(a, 'tracker');
      }
    }

    for (const [sourceId, entry] of Object.entries(registry || {})) {
      addRegistryEntry(index, {
        sourceId,
        asin: entry.amazonAsin || asinFromSku(entry.competitorSku),
      });
      if (entry.ourItemNumber) {
        index.ourItemNumbers.add(String(entry.ourItemNumber));
      }
    }

    for (const item of queue || []) {
      if (!item?.itemNumber) continue;
      if (excludeId && String(item.itemNumber) === excludeId) continue;
      if (!['done', 'duplicate', 'ready'].includes(item.queueStatus)) continue;
      addRegistryEntry(index, {
        sourceId: item.itemNumber,
        asin: asinFromItem(item),
      });
    }

    const store = myStoreIndex || {};
    for (const id of store.itemNumbers || []) {
      index.ourItemNumbers.add(String(id));
    }
    for (const [asin, id] of Object.entries(store.asins || {})) {
      if (asin) index.asins.set(String(asin).toUpperCase(), String(id || 'your-store'));
    }

    for (const [itemId, hit] of Object.entries(skuByItem || {})) {
      const asin = String(hit?.asin || asinFromSku(hit?.sku) || '')
        .trim()
        .toUpperCase();
      if (asin) index.asins.set(asin, String(itemId || 'cloned'));
    }

    return index;
  }

  async function loadCloneSkuMap() {
    try {
      const data = await chrome.storage.local.get('clone_sku_by_item');
      return data.clone_sku_by_item && typeof data.clone_sku_by_item === 'object'
        ? data.clone_sku_by_item
        : {};
    } catch (_) {
      return {};
    }
  }

  /** Remember after list/publish — writes EcomSniper Tracker key + local index. */
  async function rememberListings(listings) {
    const incoming = (listings || [])
      .map((row) => ({
        itemNumber: String(row.itemNumber || row.ourItemNumber || '').trim(),
        sourceItemNumber: String(row.sourceItemNumber || row.competitorItemNumber || '').trim(),
        title: String(row.title || '').trim(),
        sku: String(row.sku || row.competitorSku || '').trim(),
        asin: asinFromItem(row),
      }))
      .filter((row) => row.itemNumber || row.asin || row.sourceItemNumber);
    if (!incoming.length) return loadMyStoreIndex();

    const sourceIds = incoming
      .flatMap((r) => [r.sourceItemNumber, r.itemNumber])
      .filter((id) => /^\d{9,15}$/.test(String(id || '')));
    if (sourceIds.length) await rememberSourceItemIds(sourceIds);

    const asins = incoming.map((r) => r.asin).filter(Boolean);
    if (asins.length) {
      await rememberTrackerAsins(asins);
    }

    const existing = await loadMyStoreIndex();
    const merged = mergeListings(
      existing,
      incoming.map((r) => ({
        itemNumber: r.itemNumber,
        title: r.title,
        sku: r.sku,
        asin: r.asin,
      }))
    );
    await saveMyStoreIndex(merged);
    return merged;
  }

  /**
   * Pull ASIN/SKU from registry / clone_sku map when the queue row never got prefetch.
   * Without this, already-listed ASINs stay "Pending" forever.
   */
  function enrichItemForDupCheck(item, { registry = {}, skuByItem = {} } = {}) {
    if (!item) return item;
    const id = String(item.itemNumber || '').trim();
    const fromReg = id && registry[id] ? registry[id] : null;
    const fromSku = id && skuByItem[id] ? skuByItem[id] : null;
    return {
      ...item,
      amazonAsin:
        item.amazonAsin ||
        fromReg?.amazonAsin ||
        fromSku?.asin ||
        '',
      competitorSku:
        item.competitorSku ||
        item.sku ||
        fromReg?.competitorSku ||
        fromSku?.sku ||
        '',
      sku: item.sku || fromSku?.sku || fromReg?.competitorSku || '',
    };
  }

  function checkItemDuplicate(item, index, enrichOpts) {
    if (!item || !index) return null;
    const row = enrichOpts ? enrichItemForDupCheck(item, enrichOpts) : item;

    const sourceId = String(row.itemNumber || '').trim();
    if (sourceId && index.sourceItemNumbers.has(sourceId)) {
      return `Already cloned from competitor #${sourceId}`;
    }

    const asin = asinFromItem(row);
    if (asin && index.asins.has(asin)) {
      const match = index.asins.get(asin);
      if (match === 'tracker') {
        return `Duplicate ASIN ${asin} — already listed (Tracker)`;
      }
      return `Duplicate ASIN ${asin} — already on your store (#${match})`;
    }

    return null;
  }

  async function loadMyStoreIndex() {
    const data = await chrome.storage.local.get(MY_STORE_INDEX_KEY);
    const raw = data[MY_STORE_INDEX_KEY];
    if (!raw || typeof raw !== 'object') {
      return { listings: [], itemNumbers: [], asins: {}, normTitles: [], updatedAt: null };
    }
    return {
      listings: Array.isArray(raw.listings) ? raw.listings : [],
      itemNumbers: Array.isArray(raw.itemNumbers) ? raw.itemNumbers : [],
      asins: raw.asins && typeof raw.asins === 'object' ? raw.asins : {},
      normTitles: Array.isArray(raw.normTitles) ? raw.normTitles : [],
      updatedAt: raw.updatedAt || null,
    };
  }

  async function saveMyStoreIndex(index) {
    const payload = {
      listings: Array.isArray(index.listings) ? index.listings : [],
      itemNumbers: [...new Set((index.itemNumbers || []).map(String))],
      asins: index.asins || {},
      normTitles: [],
      updatedAt: new Date().toISOString(),
    };
    await chrome.storage.local.set({ [MY_STORE_INDEX_KEY]: payload });
    return payload;
  }

  function mergeListings(existing, incoming) {
    const byItem = new Map();
    for (const row of existing.listings || []) {
      const key = row.itemNumber || row.asin || row.title;
      if (key) byItem.set(String(key), row);
    }
    for (const row of incoming || []) {
      const key = row.itemNumber || row.asin || row.title;
      if (!key) continue;
      const prev = byItem.get(String(key)) || {};
      byItem.set(String(key), { ...prev, ...row });
    }
    return buildIndexFromListings([...byItem.values()]);
  }

  async function importListingCsv(text) {
    const listings = rowsFromCsv(text);
    if (!listings.length) {
      throw new Error('No rows found — use eBay active listings CSV with Item number + Custom label (SKU).');
    }
    const asins = listings.map((r) => r.asin).filter(Boolean);
    if (asins.length) await rememberTrackerAsins(asins);
    const index = buildIndexFromListings(listings);
    await saveMyStoreIndex(index);
    const asinCount = Object.keys(index.asins).length;
    return {
      ok: true,
      added: listings.length,
      total: index.listings.length,
      asins: asinCount,
      titles: index.listings.length,
    };
  }

  async function importFromListings(listings) {
    const incoming = (listings || []).map((row) => ({
      itemNumber: row.itemNumber,
      title: row.title,
      sku: row.sku || row.competitorSku || '',
      asin: asinFromItem(row),
    }));
    const asins = incoming.map((r) => r.asin).filter(Boolean);
    if (asins.length) await rememberTrackerAsins(asins);
    const existing = await loadMyStoreIndex();
    const merged = mergeListings(existing, incoming);
    await saveMyStoreIndex(merged);
    return merged;
  }

  async function replaceStoreFromListings(listings) {
    const rows = (listings || []).map((row) => ({
      itemNumber: row.itemNumber,
      title: row.title,
      sku: row.sku || row.competitorSku || '',
      asin: asinFromItem(row),
    }));
    const asins = rows.map((r) => r.asin).filter(Boolean);
    if (asins.length) await rememberTrackerAsins(asins);
    const index = buildIndexFromListings(rows);
    await saveMyStoreIndex(index);
    return index;
  }

  /** Seed permanent source blocklist from existing registry (one-time migration). */
  async function syncSourceIdsFromRegistry(registry) {
    const ids = Object.keys(registry || {}).filter((id) => /^\d{6,15}$/.test(id));
    if (!ids.length) return loadListedSourceIds();
    return rememberSourceItemIds(ids);
  }

  global.CloneDuplicateGuard = {
    MY_STORE_INDEX_KEY,
    TRACKER_LISTED_ASINS_KEY,
    LISTED_SOURCE_IDS_KEY,
    normalizeTitle,
    asinFromItem,
    asinFromSku,
    parseCsvText,
    rowsFromCsv,
    buildDuplicateIndex,
    checkItemDuplicate,
    enrichItemForDupCheck,
    loadMyStoreIndex,
    saveMyStoreIndex,
    loadCloneSkuMap,
    loadTrackerListedAsins,
    loadTrackerListedAsinsMap,
    loadListedSourceIds,
    rememberSourceItemIds,
    rememberTrackerAsins,
    rememberClonedCompetitor,
    rememberListings,
    syncSourceIdsFromRegistry,
    importListingCsv,
    importFromListings,
    replaceStoreFromListings,
    addFromActiveListingRows: importFromListings,
  };
})(typeof window !== 'undefined' ? window : globalThis);
