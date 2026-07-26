/**
 * Competitor Cloner — scrape competitor fully, then fill the eBay draft
 * (title, photos, specifics, price, description, SKU, condition).
 * SellLike alone is NOT enough — eBay only copies partially.
 *
 * Runs in the extension service worker (importScripts). Never call
 * chrome.runtime.sendMessage from here to reach our own handlers — invoke
 * CloneSkuRegistry / pushDraftSkuToTab directly.
 */
(function (global) {
  const api = () => (typeof chrome !== 'undefined' ? chrome : globalThis.chrome);

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  function sendTabMessage(tabId, message, opts = {}) {
    const timeoutMs = opts.timeoutMs || 120000;
    const tabs = api()?.tabs;
    return new Promise((resolve) => {
      if (!tabs?.sendMessage) {
        resolve({ ok: false, error: 'Extension tabs API missing — reload the extension' });
        return;
      }
      const timer = setTimeout(() => resolve({ ok: false, error: 'timeout' }), timeoutMs);
      try {
        tabs.sendMessage(tabId, message, (res) => {
          clearTimeout(timer);
          const err = api()?.runtime?.lastError;
          if (err) resolve({ ok: false, error: err.message });
          else resolve(res ?? { ok: false });
        });
      } catch (err) {
        clearTimeout(timer);
        resolve({ ok: false, error: err.message || String(err) });
      }
    });
  }

  async function ensureItemScrapeLoaded(tabId) {
    const scripting = api()?.scripting;
    if (!scripting?.executeScript) return;
    try {
      await scripting.executeScript({
        target: { tabId },
        files: [
          'IMPORTANT/overlays/competitor-cloner/support/tracker_sku.js',
          'IMPORTANT/overlays/competitor-cloner/support/price_parse.js',
          'IMPORTANT/overlays/competitor-cloner/item_scrape.js',
        ],
      });
    } catch (_) {}
  }

  async function bindDraftSkuDirect(data, draftTabId) {
    if (!data?.asin || !data?.sku || !draftTabId) return;
    const registry = globalThis.CloneSkuRegistry;
    if (!registry?.bindDraftSku) return;
    const res = await registry.bindDraftSku(
      draftTabId,
      data.itemNumber,
      data.sku,
      data.asin,
      data.imageUrls?.[0] || ''
    );
    if (res?.ok && typeof globalThis.pushDraftSkuToTab === 'function') {
      await globalThis.pushDraftSkuToTab(draftTabId, res);
    }
  }

  function waitTabComplete(tabId, timeoutMs = 120000) {
    const tabs = api()?.tabs;
    return new Promise((resolve, reject) => {
      if (!tabs?.onUpdated) {
        reject(new Error('Extension tabs API missing — reload the extension'));
        return;
      }
      const timer = setTimeout(() => {
        tabs.onUpdated.removeListener(listener);
        reject(new Error('Page load timeout'));
      }, timeoutMs);

      function listener(id, info) {
        if (id === tabId && info.status === 'complete') {
          clearTimeout(timer);
          tabs.onUpdated.removeListener(listener);
          resolve();
        }
      }

      tabs.onUpdated.addListener(listener);
      tabs.get(tabId, (tab) => {
        const err = api()?.runtime?.lastError;
        if (err) {
          clearTimeout(timer);
          tabs.onUpdated.removeListener(listener);
          reject(new Error(err.message));
          return;
        }
        if (tab?.status === 'complete') {
          clearTimeout(timer);
          tabs.onUpdated.removeListener(listener);
          resolve();
        }
      });
    });
  }

  function isRealDraftUrl(url) {
    const u = String(url || '');
    if (/prelist\/identify|prelist\/suggest/i.test(u)) return false;
    return /lstng|SellLikeItem|\/sl\/list|smart\/create/i.test(u);
  }

  function waitForDraftNavigate(tabId, timeoutMs = 90000) {
    const tabs = api()?.tabs;
    return new Promise((resolve, reject) => {
      if (!tabs?.onUpdated) {
        reject(new Error('Extension tabs API missing — reload the extension'));
        return;
      }
      const timer = setTimeout(() => {
        tabs.onUpdated.removeListener(listener);
        reject(new Error('Draft did not open'));
      }, timeoutMs);

      function done(tab) {
        clearTimeout(timer);
        tabs.onUpdated.removeListener(listener);
        resolve(tab);
      }

      function listener(id, info, tab) {
        if (id !== tabId) return;
        if ((info.status === 'complete' || info.url) && isRealDraftUrl(tab?.url || info.url)) {
          tabs.get(tabId, (t) => {
            if (t?.url && isRealDraftUrl(t.url)) done(t);
          });
        }
      }

      tabs.onUpdated.addListener(listener);
      tabs.get(tabId, (tab) => {
        if (tab?.url && isRealDraftUrl(tab.url) && tab.status === 'complete') done(tab);
      });
    });
  }

  async function scrapeItem(itemTabId, setStatus) {
    setStatus('Scraping competitor — photos, specifics, description…');
    await ensureItemScrapeLoaded(itemTabId);
    await sleep(400);
    let res = await sendTabMessage(itemTabId, { type: 'clone_pipeline_scrape' }, { timeoutMs: 50000 });
    if (!res?.ok) {
      await ensureItemScrapeLoaded(itemTabId);
      await sleep(600);
      res = await sendTabMessage(itemTabId, { type: 'clone_pipeline_scrape' }, { timeoutMs: 50000 });
    }
    if (!res?.ok || !res.data) throw new Error(res?.error || 'Scrape failed');
    const d = res.data;
    setStatus(
      `Scraped: ${d.itemSpecifics?.length || 0} specifics, ${d.images?.length || 0} photos` +
        (d.asin ? `, ASIN ${d.asin}` : '')
    );
    return d;
  }

  async function seedStorage(data) {
    const emptyImages = {
      images: [],
      main_hd_images: [],
      main_sd_images: [],
      processedImages: [],
      imageUrls: [],
      selected_image: '',
    };
    await chrome.storage.local.set({
      fastListingEnabled: false,
      ecom_clone_own_photos: true,
      ecom_clone_skip_stock_photos: true,
      last_listing_product_data: {
        listingType: 'snipe_item',
        itemNumber: data.itemNumber,
        sku: data.sku || '',
        customLabel: data.sku || '',
        amazonAsin: data.asin || '',
        ...emptyImages,
      },
      listedProductData: {
        listingType: 'snipe_item',
        itemNumber: data.itemNumber,
        sku: data.sku || '',
        customLabel: data.sku || '',
        amazonAsin: data.asin || '',
        ...emptyImages,
      },
    });
  }

  function normalizeAsinSku(asin, sku) {
    const a = String(asin || '')
      .trim()
      .toUpperCase();
    const validAsin = /^[A-Z0-9]{10}$/.test(a) ? a : '';
    const encoded =
      (validAsin && globalThis.EcomTrackerSku?.encodeSku?.(validAsin)) ||
      String(sku || '').trim().slice(0, 50);
    const fromSku = globalThis.EcomTrackerSku?.decodeAsin?.(encoded) || '';
    const finalAsin = validAsin || String(fromSku || '').trim().toUpperCase();
    const finalSku =
      (finalAsin && globalThis.EcomTrackerSku?.encodeSku?.(finalAsin)) || encoded;
    return { asin: finalAsin, sku: finalSku };
  }

  function mergePrefetchIntoScrape(data, item) {
    const prefAsin = String(item?.amazonAsin || '').trim().toUpperCase();
    const prefSku = String(item?.competitorSku || '').trim();
    const scraped = normalizeAsinSku(data.asin, data.sku);
    const pref = normalizeAsinSku(prefAsin, prefSku);
    const asin = scraped.asin || pref.asin;
    const sku = scraped.sku || pref.sku;
    return {
      ...data,
      itemNumber: String(data.itemNumber || item?.itemNumber || '').trim(),
      title: data.title || item?.title || '',
      asin,
      sku,
      imageUrls:
        Array.isArray(data.imageUrls) && data.imageUrls.length
          ? data.imageUrls
          : item?.image
            ? [item.image]
            : [],
      images: Array.isArray(data.images) ? data.images : [],
      itemSpecifics: Array.isArray(data.itemSpecifics) ? data.itemSpecifics : [],
      description: data.description || '',
    };
  }

  async function seedDraftContext(tabId, data) {
    const ctx = {
      sku: String(data.sku || '').trim(),
      asin: String(data.asin || '').trim().toUpperCase(),
      itemNumber: String(data.itemNumber || '').trim(),
    };
    const hud = {
      itemNumber: ctx.itemNumber,
      title: String(data.title || '').trim(),
      price: data.price,
      listPrice: data.listPrice,
      image: data.imageUrls?.[0] || data.image || '',
      itemUrl: data.itemUrl || (ctx.itemNumber ? `https://www.ebay.com/itm/${ctx.itemNumber}` : ''),
    };
    try {
      await chrome.storage.local.set({ clone_suite_price_hud: hud });
      // Never attach Amazon iframe to regular List To Ebay / competitor clone
      await chrome.storage.local.remove('opti_amazon_source_hud');
    } catch (_) {}
    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        func: (p, h) => {
          try {
            sessionStorage.setItem('ecom_clone_own_photos', '1');
            sessionStorage.removeItem('ecom_clone_photos_injected');
            sessionStorage.removeItem('ecom_clone_photo_target');
            sessionStorage.removeItem('clone_pipeline_done');
            if (p.sku && p.asin) {
              sessionStorage.setItem('ecom_clone_draft_sku', JSON.stringify(p));
              sessionStorage.setItem('clone_pipeline_ctx', JSON.stringify(p));
            }
            if (h && (h.price != null || h.listPrice != null)) {
              sessionStorage.setItem('ecom_clone_price_hud', JSON.stringify(h));
            }
          } catch (_) {}
        },
        args: [ctx, hud],
      });
    } catch (_) {}
    try {
      await chrome.tabs.sendMessage(tabId, { type: 'clone_suite_clear_amazon_hud' });
      await chrome.tabs.sendMessage(tabId, {
        type: 'clone_suite_show_price_hud',
        payload: hud,
      });
    } catch (_) {}
  }

  async function closeOrphanListingTabs() {
    try {
      const existing = await chrome.tabs.query({
        url: [
          '*://*.ebay.com/sl/list*',
          '*://*.ebay.com/lstng*',
          '*://*.ebay.ca/sl/list*',
          '*://*.ebay.ca/lstng*',
          '*://*.ebay.co.uk/sl/list*',
          '*://*.ebay.co.uk/lstng*',
          '*://*.ebay.com.au/sl/list*',
          '*://*.ebay.com.au/lstng*',
        ],
      });
      for (const t of existing) {
        if (!t.id) continue;
        try {
          await chrome.tabs.remove(t.id);
        } catch (_) {}
      }
    } catch (_) {}
  }

  /**
   * Full clone path (EcomSniper-style):
   * 1) Scrape competitor item (background tab)
   * 2) Open one sell-like draft (category/title bootstrap)
   * 3) Fill everything ourselves: photos, specifics, price, description, SKU
   */
  async function loadUndercutAmount() {
    try {
      const settings = await chrome.storage.local.get('competitor_repricer_settings');
      return Math.max(0.01, Number(settings.competitor_repricer_settings?.undercut) || 0.05);
    } catch (_) {
      return 0.05;
    }
  }

  /**
   * ALWAYS set list price = live competitor BIN − undercut.
   * Never trust search-card / break-even / SellLike prices for the draft.
   */
  async function applyCompetitorUndercut(data, setStatus) {
    const PP = globalThis.EcomPriceParse;
    const undercut = await loadUndercutAmount();
    const live = PP?.parseLivePrice
      ? PP.parseLivePrice(data?.price)
      : parseFloat(String(data?.price || '').replace(/[^0-9.]/g, ''));

    if (!Number.isFinite(live) || live <= 0) {
      throw new Error('Could not read competitor price — cannot undercut');
    }

    const listPrice = PP?.undercut
      ? PP.undercut(live, undercut)
      : Math.max(0.99, live - undercut).toFixed(2);

    if (!listPrice) throw new Error('Undercut price failed');

    data.price = PP?.formatPrice ? PP.formatPrice(live) : live.toFixed(2);
    data.listPrice = listPrice;
    if (typeof setStatus === 'function') {
      setStatus(`Price $${data.price} → undercut $${data.listPrice} (−$${undercut.toFixed(2)})`);
    }
    return data;
  }

  async function runOne(opts) {
    const item = opts.item;
    const itemNumber = String(item?.itemNumber || '').trim();
    if (!itemNumber) throw new Error('Missing item number');

    const setStatus = opts.setStatus || (() => {});
    const isAborted = opts.isAborted || (() => false);
    const trackTab = opts.trackTab || (() => {});
    const untrackTab = opts.untrackTab || (() => {});
    const itemUrl =
      typeof opts.itemUrl === 'function'
        ? opts.itemUrl(item)
        : `https://www.ebay.com/itm/${itemNumber}`;

    if (globalThis.EcomFastListing?.ensureNormalListingMode) {
      await globalThis.EcomFastListing.ensureNormalListingMode();
    }

    setStatus(`Opening competitor #${itemNumber}…`);
    const itemTab = await chrome.tabs.create({ url: itemUrl, active: true });
    trackTab(itemTab.id);

    let data;
    try {
      await waitTabComplete(itemTab.id);
      if (isAborted()) throw new Error('Cancelled');

      data = await scrapeItem(itemTab.id, setStatus);
      data = mergePrefetchIntoScrape(data, item);
      data.itemNumber = itemNumber;
      // Never rely on SellLike for media — we inject scraped photos
      data.keepSellLikePhotos = false;

      // Search-card / break-even prices are ignored — always undercut scraped BIN
      await applyCompetitorUndercut(data, setStatus);

      if (!data.images?.length) {
        setStatus('WARNING: No photos scraped — draft may have empty photos');
      }
      if (!data.asin || !data.sku) {
        setStatus('No Tracker ASIN on this item — listing without Custom Label');
      }
    } finally {
      untrackTab(itemTab.id);
      try {
        await chrome.tabs.remove(itemTab.id);
      } catch (_) {}
    }

    if (isAborted()) throw new Error('Cancelled');

    await seedStorage(data);
    await closeOrphanListingTabs();

    const { domain } = await chrome.storage.local.get('domain');
    const d = domain || 'com';
    // SellLike bootstraps category/title; we overwrite photos/specifics/price/SKU ourselves
    const draftUrl = `https://www.ebay.${d}/sl/list?mode=SellLikeItem&itemId=${itemNumber}`;

    setStatus(
      `Opening draft — will fill ${data.images?.length || 0} photos, ${data.itemSpecifics?.length || 0} specifics…`
    );
    const draftTab = await chrome.tabs.create({ url: draftUrl, active: true });
    const draftTabId = draftTab.id;
    trackTab(draftTabId);

    try {
      await waitForDraftNavigate(draftTabId);
      if (isAborted()) throw new Error('Cancelled');

      if (data.asin && data.sku) {
        await bindDraftSkuDirect(data, draftTabId);
      }
      await seedDraftContext(draftTabId, data);
      await sleep(1500);

      setStatus('Filling draft (title → photos → specifics → price → description → SKU)…');
      let fill = null;
      for (let attempt = 0; attempt < 30; attempt++) {
        if (isAborted()) throw new Error('Cancelled');
        fill = await sendTabMessage(
          draftTabId,
          { type: 'clone_pipeline_execute', payload: data },
          { timeoutMs: 300000 }
        );
        if (fill && !/receiving end|could not establish/i.test(String(fill.error || ''))) break;
        await sleep(800);
        await seedDraftContext(draftTabId, data);
      }

      if (!fill?.ok) {
        throw new Error(fill?.error || fill?.reason || 'Draft fill failed');
      }

      setStatus(
        `Filled — photos ${fill.photos || 0}, specifics ${fill.specificsFilled || 0}/${fill.specificsTotal || 0}` +
          (fill.listed ? ', published' : '')
      );
      await recordCloneSuccess(data, draftTabId);
      return draftTabId;
    } catch (err) {
      throw err;
    }
  }

  /**
   * Same fill path as runOne, but data was already scraped (e.g. List To Ebay on /itm/).
   * Does not close the source item tab.
   */
  async function runFromScrapedData(opts) {
    const setStatus = opts.setStatus || (() => {});
    const isAborted = opts.isAborted || (() => false);
    const trackTab = opts.trackTab || (() => {});
    const untrackTab = opts.untrackTab || (() => {});

    let data = { ...(opts.data || {}) };
    const itemNumber = String(data.itemNumber || opts.itemNumber || '').trim();
    if (!itemNumber) throw new Error('Missing item number');

    data.itemNumber = itemNumber;
    data.keepSellLikePhotos = false;

    // Always undercut the scraped live BIN (ignore any prior listPrice / break-even)
    await applyCompetitorUndercut(data, setStatus);

    if (!data.images?.length) {
      setStatus('WARNING: No photos scraped — draft may have empty photos');
    }
    if (!data.asin || !data.sku) {
      setStatus('No Tracker ASIN on this item — listing without Custom Label');
    }

    if (isAborted()) throw new Error('Cancelled');

    await seedStorage(data);
    await closeOrphanListingTabs();

    const { domain } = await chrome.storage.local.get('domain');
    const d = domain || 'com';
    const draftUrl = `https://www.ebay.${d}/sl/list?mode=SellLikeItem&itemId=${itemNumber}`;

    setStatus(
      `Opening draft — will fill ${data.images?.length || 0} photos, ${data.itemSpecifics?.length || 0} specifics…`
    );
    const draftTab = await chrome.tabs.create({ url: draftUrl, active: true });
    const draftTabId = draftTab.id;
    trackTab(draftTabId);

    try {
      await waitForDraftNavigate(draftTabId);
      if (isAborted()) throw new Error('Cancelled');

      if (data.asin && data.sku) {
        await bindDraftSkuDirect(data, draftTabId);
      }
      await seedDraftContext(draftTabId, data);
      await sleep(1500);

      setStatus('Filling draft (title → photos → specifics → price → description → SKU)…');
      let fill = null;
      for (let attempt = 0; attempt < 30; attempt++) {
        if (isAborted()) throw new Error('Cancelled');
        fill = await sendTabMessage(
          draftTabId,
          { type: 'clone_pipeline_execute', payload: data },
          { timeoutMs: 300000 }
        );
        if (fill && !/receiving end|could not establish/i.test(String(fill.error || ''))) break;
        await sleep(800);
        await seedDraftContext(draftTabId, data);
      }

      if (!fill?.ok) {
        throw new Error(fill?.error || fill?.reason || 'Draft fill failed');
      }

      setStatus(
        `Filled — photos ${fill.photos || 0}, specifics ${fill.specificsFilled || 0}/${fill.specificsTotal || 0}` +
          (fill.listed ? ', published' : '')
      );
      await recordCloneSuccess(data, draftTabId);
      return { ok: true, draftTabId, fill };
    } catch (err) {
      throw err;
    }
  }

  /**
   * After List To Ebay / pipeline fill: remember ASIN like EcomSniper, register source
   * competitor ID, and drop the item from the cloner queue so it cannot stay Pending.
   */
  async function recordCloneSuccess(data, draftTabId) {
    const itemNumber = String(data?.itemNumber || '').trim();
    if (!itemNumber) return;

    const asin = String(data.asin || '').trim().toUpperCase();
    const sku = String(data.sku || '').trim();
    const title = String(data.title || '').trim();
    const listPrice = data.listPrice != null ? data.listPrice : data.price;

    try {
      if (globalThis.CloneSkuRegistry?.setItemSku && (sku || asin)) {
        await globalThis.CloneSkuRegistry.setItemSku(itemNumber, sku, asin, data.imageUrls?.[0] || '');
      }
    } catch (_) {}

    try {
      if (globalThis.CloneSuite?.registerDraftTab) {
        await globalThis.CloneSuite.registerDraftTab({
          sourceItemNumber: itemNumber,
          draftTabId: draftTabId ?? null,
          title,
          listPrice,
          sourcePrice: data.price || '',
          amazonAsin: asin,
          competitorSku: sku,
        });
      }
    } catch (_) {}

    try {
      const DG = globalThis.CloneDuplicateGuard;
      if (DG?.rememberClonedCompetitor) {
        await DG.rememberClonedCompetitor({
          sourceItemNumber: itemNumber,
          title,
          amazonAsin: asin,
          competitorSku: sku,
          sku,
        });
      } else if (DG?.rememberListings) {
        await DG.rememberListings([
          {
            sourceItemNumber: itemNumber,
            itemNumber,
            title,
            amazonAsin: asin,
            competitorSku: sku,
            sku,
          },
        ]);
      } else if (DG?.rememberTrackerAsins && asin) {
        await DG.rememberTrackerAsins([asin]);
      }
    } catch (_) {}

    try {
      const QUEUE_KEY = 'seller_cloner_queue';
      const stored = await chrome.storage.local.get(QUEUE_KEY);
      const queue = Array.isArray(stored[QUEUE_KEY]) ? stored[QUEUE_KEY] : [];
      if (queue.length) {
        let changed = false;
        const next = [];
        for (const item of queue) {
          if (String(item?.itemNumber || '') === itemNumber) {
            changed = true;
            continue; // drop from list — already cloned
          }
          next.push(item);
        }
        if (changed) {
          await chrome.storage.local.set({
            [QUEUE_KEY]: next,
            clone_suite_queue_bump: Date.now(),
          });
        }
      }
    } catch (_) {}

    try {
      await chrome.storage.local.set({
        clone_suite_queue_bump: Date.now(),
        clone_suite_last_listed: {
          itemNumber,
          asin,
          sku,
          at: Date.now(),
        },
      });
    } catch (_) {}
  }

  global.ClonePipeline = { runOne, runFromScrapedData, recordCloneSuccess };
  global.CloneEngine = global.ClonePipeline;
})(typeof globalThis !== 'undefined' ? globalThis : self);
