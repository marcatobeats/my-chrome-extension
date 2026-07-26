/**

 * Competitor Cloner — clicks green .list-button on /itm/ (stock List To Ebay).

 */

(function (global) {

  function sleep(ms) {

    return new Promise((r) => setTimeout(r, ms));

  }

  function coerceSkuString(val) {
    if (val == null) return '';
    if (typeof val === 'string') return val.trim().slice(0, 50);
    if (typeof val === 'object') {
      if (typeof val.sku === 'string') return val.sku.trim().slice(0, 50);
      if (typeof val.customLabel === 'string') return val.customLabel.trim().slice(0, 50);
    }
    const s = String(val).trim();
    return s === '[object Object]' || /^\[object/i.test(s) ? '' : s.slice(0, 50);
  }



  /** Real draft only — NOT prelist/identify (wrong flow). */

  function isListingDraftUrl(url) {

    if (!url) return false;

    const u = String(url);

    if (/prelist\/identify|prelist\/suggest/i.test(u)) return false;

    if (/SellLikeItem|mode=SellLikeItem/i.test(u)) return true;

    if (u.includes('lstng')) return true;

    if (u.includes('/sl/list') && !u.includes('prelist')) return true;

    if (u.includes('smart/create')) return true;

    return false;

  }



  function waitTabComplete(tabId, timeoutMs = 120000) {

    return new Promise((resolve, reject) => {

      const timer = setTimeout(() => {

        chrome.tabs.onUpdated.removeListener(listener);

        reject(new Error('Item page load timeout'));

      }, timeoutMs);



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



  function waitForDraftTab(seedTabId, isAborted, opts = {}, timeoutMs = 240000) {
    installDraftTabRouter();

    return new Promise((resolve, reject) => {
      const waiter = {
        seq: ++draftWaitSeq,
        seedTabId,
        windowId: null,
        claimedTabId: null,
        trackIds: new Set([seedTabId]),
        onDraft: typeof opts.onDraft === 'function' ? opts.onDraft : null,
        done: false,
        resolve,
        reject,
        timer: null,
        abortPoll: null,
      };

      function finish(draftTabId) {
        if (waiter.done) return;
        waiter.done = true;
        clearTimeout(waiter.timer);
        if (waiter.abortPoll) clearInterval(waiter.abortPoll);
        const idx = draftWaitQueue.indexOf(waiter);
        if (idx >= 0) draftWaitQueue.splice(idx, 1);
        try {
          waiter.onDraft?.(draftTabId);
        } catch (_) {}
        waiter.resolve(draftTabId);
      }

      function fail(err) {
        if (waiter.done) return;
        waiter.done = true;
        clearTimeout(waiter.timer);
        if (waiter.abortPoll) clearInterval(waiter.abortPoll);
        const idx = draftWaitQueue.indexOf(waiter);
        if (idx >= 0) draftWaitQueue.splice(idx, 1);
        waiter.reject(err);
      }

      waiter.timer = setTimeout(() => {
        fail(new Error('Timed out waiting for listing draft after List To Ebay click'));
      }, timeoutMs);

      waiter.abortPoll = setInterval(() => {
        if (isAborted?.()) fail(new Error('Cancelled'));
      }, 200);

      chrome.tabs.get(seedTabId, (seed) => {
        if (waiter.done) return;
        if (chrome.runtime.lastError) {
          fail(new Error(chrome.runtime.lastError.message));
          return;
        }
        waiter.windowId = seed.windowId;
        draftWaitQueue.push(waiter);
        draftWaitQueue.sort((a, b) => a.seq - b.seq);

        if (seed.url && isListingDraftUrl(seed.url)) {
          finish(seedTabId);
        }
      });
    });
  }

  const draftWaitQueue = [];
  let draftWaitSeq = 0;
  let draftRouterInstalled = false;

  function installDraftTabRouter() {
    if (draftRouterInstalled) return;
    draftRouterInstalled = true;

    function completeFromQueue(tabId, tab) {
      if (!isListingDraftUrl(tab?.url)) return false;
      for (const waiter of draftWaitQueue) {
        if (waiter.done) continue;
        if (!waiter.trackIds.has(tabId)) continue;
        if (waiter.claimedTabId && tabId !== waiter.claimedTabId && tabId !== waiter.seedTabId) {
          continue;
        }
        waiter.done = true;
        clearTimeout(waiter.timer);
        if (waiter.abortPoll) clearInterval(waiter.abortPoll);
        const idx = draftWaitQueue.indexOf(waiter);
        if (idx >= 0) draftWaitQueue.splice(idx, 1);
        try {
          waiter.onDraft?.(tabId);
        } catch (_) {}
        waiter.resolve(tabId);
        return true;
      }
      return false;
    }

    chrome.tabs.onCreated.addListener((tab) => {
      if (!tab?.id) return;
      const waiting = draftWaitQueue.filter(
        (w) => !w.done && !w.claimedTabId && w.windowId === tab.windowId
      );
      if (!waiting.length) return;
      waiting.sort((a, b) => a.seq - b.seq);
      const waiter = waiting[0];
      if (tab.id === waiter.seedTabId) return;
      waiter.claimedTabId = tab.id;
      waiter.trackIds.add(tab.id);
      chrome.tabs.get(tab.id, (t) => {
        if (t) completeFromQueue(tab.id, t);
      });
    });

    chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
      if (!info.url && info.status !== 'complete') return;
      completeFromQueue(tabId, tab);
    });
  }



  function sendTabMessage(tabId, message) {
    return new Promise((resolve) => {
      chrome.tabs.sendMessage(tabId, message, (res) => {
        if (chrome.runtime.lastError) resolve({ ok: false, error: chrome.runtime.lastError.message });
        else resolve(res || { ok: false });
      });
    });
  }

  function sendItemTabMessage(itemTabId, message) {
    return sendTabMessage(itemTabId, message).then((res) => {
      if (res?.error) return { ok: false, waiting: true };
      return res;
    });
  }

  function bgMessage(payload) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage(payload, (res) => {
        if (chrome.runtime.lastError) resolve({ ok: false });
        else resolve(res || { ok: false });
      });
    });
  }

  async function registerCloneSku(itemNumber, sku, asin, imageUrl) {
    return bgMessage({
      type: 'clone_suite_set_item_sku',
      itemNumber,
      sku,
      asin,
      imageUrl,
    });
  }

  async function bindDraftSku(draftTabId, itemNumber, sku, asin, imageUrl) {
    return bgMessage({
      type: 'clone_suite_bind_draft_sku',
      draftTabId,
      itemNumber,
      sku,
      asin,
      imageUrl,
    });
  }

  async function seedDraftTabSession(tabId, sku, asin, itemNumber) {
    const payload = {
      sku: String(sku || '').trim().slice(0, 50),
      asin: String(asin || '').trim().toUpperCase(),
      itemNumber: String(itemNumber || '').trim(),
    };
    if (!payload.sku || !payload.asin) return;
    try {
      await chrome.scripting.executeScript({
        target: { tabId: Number(tabId) },
        func: (p) => {
          try {
            sessionStorage.setItem('ecom_clone_own_photos', '1');
            sessionStorage.removeItem('ecom_clone_photos_injected');
            sessionStorage.removeItem('ecom_clone_photo_target');
            sessionStorage.setItem('ecom_clone_draft_sku', JSON.stringify(p));
          } catch (_) {}
          globalThis.__ecomCloneDraftSku = p;
        },
        args: [payload],
      });
    } catch (_) {}
  }

  async function pushSkuToDraft(tabId, sku, asin, itemNumber, imageUrl, maxAttempts = 10) {
    const label = String(sku || '').trim().slice(0, 50);
    const amazonAsin = String(asin || '').trim();
    const previewImage = String(imageUrl || '').trim();
    if (!label) return;

    for (let i = 0; i < maxAttempts; i++) {
      const res = await sendTabMessage(tabId, {
        type: 'store_cloner_init_sku',
        sku: label,
        asin: amazonAsin,
        itemNumber: String(itemNumber || '').trim(),
        imageUrl: previewImage,
      });
      if (res?.ok) return;
      await sleep(200);
    }
  }



  /** Wait for green .list-button then native click (stock handler). */

  async function waitAndClickGreenButton(itemTabId, setStatus, isAborted) {

    const deadline = Date.now() + 120000;

    while (Date.now() < deadline) {

      if (isAborted?.()) throw new Error('Cancelled');

      const res = await sendItemTabMessage(itemTabId, {

        type: 'clone_suite_click_list_to_ebay',

      });

      if (res?.ok) return res;

      setStatus('Waiting for green List To Ebay button on item page…');

      await sleep(350);

    }

    throw new Error(

      'Green List To Ebay button never appeared — reload extension and try item 318551233403'

    );

  }



  async function readDraftState(tabId) {

    const [{ result }] = await chrome.scripting.executeScript({

      target: { tabId },

      func: () => {

        const imgs = document.querySelectorAll(

          '.uploader-thumbnails img, .summary__photos img, [class*="photo"] img[src*="ebayimg"], img[src*="i.ebayimg.com"]'

        ).length;

        const titleEl = document.querySelector(

          'input[name="title"], textarea[name="title"], .smry.summary__title input'

        );

        const titleLen = (titleEl?.value || '').trim().length;

        const attrs = document.querySelectorAll(

          '.summary__attributes fieldset, .smry.summary__attributes fieldset'

        ).length;

        return { imgs, titleLen, attrs };

      },

    });

    return result || { imgs: 0, titleLen: 0, attrs: 0 };

  }



  async function waitForDraftTitle(tabId, setStatus, isAborted, timeoutMs = 90000) {
    setStatus('Waiting for draft title…');
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (isAborted?.()) throw new Error('Cancelled');
      const s = await readDraftState(tabId);
      setStatus(`Draft: title=${s.titleLen || 0} · photos=${s.imgs}`);
      if (s.titleLen > 8) return s;
      await sleep(250);
    }
    throw new Error('Draft title timed out');
  }

  async function fetchItemImagesBase64(itemTabId, setStatus, cachedImages) {
    if (Array.isArray(cachedImages) && cachedImages.length) {
      return cachedImages;
    }
    setStatus('Fetching competitor photos…');
    const urlsRes = await sendItemTabMessage(itemTabId, { type: 'get_item_image_urls' });
    const urls = Array.isArray(urlsRes?.urls) ? urlsRes.urls : [];
    if (!urls.length) return [];
    setStatus(`Downloading ${urls.length} photos…`);
    const res = await sendItemTabMessage(itemTabId, {
      type: 'fetch_item_images_base64',
      urls,
    });
    return Array.isArray(res?.images) ? res.images : [];
  }

  async function instantInjectPhotos(tabId, images, setStatus) {
    if (!Array.isArray(images) || !images.length) {
      return { ok: false, reason: 'no images' };
    }
    setStatus(`Instant inject — ${images.length} photos…`);
    const res = await sendTabMessage(tabId, {
      type: 'store_cloner_instant_photos',
      images,
    });
    if (res?.ok) {
      setStatus(`Photos injected (${res.count}/${res.target})`);
    } else {
      setStatus(`Photo inject failed — ${res?.reason || 'unknown'}`);
    }
    return res || { ok: false };
  }



  async function waitForDraftAttributes(tabId, setStatus, isAborted, minCount = 1, timeoutMs = 45000) {

    const start = Date.now();
    const useFullPrepare = minCount >= 3;

    while (Date.now() - start < timeoutMs) {

      if (isAborted?.()) throw new Error('Cancelled');

      const res = await sendTabMessage(tabId, {
        type: 'store_cloner_wait_attributes',
        light: !useFullPrepare,
        fast: useFullPrepare,
        minCount,
      });

      const count = Number(res?.count) || 0;

      if (count >= minCount) return count;

      setStatus?.(`Waiting for item specifics fields… (${count}/${minCount})`);

      await sleep(useFullPrepare ? 450 : 300);

    }

    return 0;

  }



  async function fetchItemSpecificsFromTab(itemTabId, setStatus) {
    setStatus('Scraping item specifics…');
    for (let i = 0; i < 8; i++) {
      const res = await sendItemTabMessage(itemTabId, { type: 'get_item_specifics_quick' });
      const specs = Array.isArray(res?.itemSpecifics) ? res.itemSpecifics : [];
      if (specs.length) {
        setStatus(`Scraped ${specs.length} item specifics`);
        return specs;
      }
      await sleep(450);
    }
    setStatus('WARNING: No item specifics scraped from competitor page');
    return [];
  }



  async function fillDraftItemSpecifics(tabId, itemSpecifics, setStatus, isAborted, opts = {}) {

    if (!Array.isArray(itemSpecifics) || !itemSpecifics.length) {

      return { ok: false, reason: 'none scraped' };

    }



    setStatus(`Filling ${itemSpecifics.length} item specifics…`);

    if (!opts.skipWait) {

      await waitForDraftAttributes(tabId, setStatus, isAborted, 1, 45000);

    }



    const res = await sendTabMessage(tabId, {

      type: 'store_cloner_fill_item_specifics',

      itemSpecifics,

      cloneFast: true,

    });



    if (res?.ok) {

      setStatus(

        `Item specifics filled (${res.filled || 0}/${res.total || itemSpecifics.length})`

      );

    } else {

      setStatus(`Item specifics fill incomplete — ${res?.reason || res?.missed || 'retry on draft'}`);

    }



    return res || { ok: false };

  }



  async function ensureDraftSku(tabId, sku, asin, itemNumber, previewImage, maxMs = 3500) {

    const label = String(sku || '').trim().slice(0, 50);

    if (!label) return;

    const start = Date.now();

    while (Date.now() - start < maxMs) {

      await applySkuFix(tabId, label, asin, itemNumber);

      const res = await sendTabMessage(tabId, {

        type: 'store_cloner_init_sku',

        sku: label,

        asin: String(asin || '').trim(),

        itemNumber: String(itemNumber || '').trim(),

        imageUrl: String(previewImage || '').trim(),

      });

      if (res?.ok) return;

      await sleep(200);

    }

  }



  async function applyUndercutPrice(tabId, price) {

    const val = String(price);

    const [{ result }] = await chrome.scripting.executeScript({

      target: { tabId },

      func: (p) => {

        const input = document.querySelector(

          'input[name="price"], [data-testid="price"] input, .summary__price input, .smry.summary__price input'

        );

        if (!input) return { ok: false, reason: 'price field not found' };

        input.focus();

        input.value = p;

        input.dispatchEvent(new Event('input', { bubbles: true }));

        input.dispatchEvent(new Event('change', { bubbles: true }));

        return { ok: true, value: p };

      },

      args: [val],

    });

    if (!result?.ok) throw new Error(result?.reason || 'Could not set undercut price');

  }



  async function applySkuFix(tabId, sku, asin, itemNumber) {

    const val = String(sku || '').trim().slice(0, 50);

    const expectedAsin = String(asin || '').trim().toUpperCase();

    if (!val || !expectedAsin) return;



    const msgRes = await new Promise((resolve) => {

      chrome.tabs.sendMessage(
        tabId,
        {
          type: 'store_cloner_init_sku',
          sku: val,
          asin: expectedAsin,
          itemNumber: String(itemNumber || '').trim(),
        },
        (res) => {

        if (chrome.runtime.lastError) resolve(null);

        else resolve(res);

      });

    });

    if (msgRes?.ok) return;



    await chrome.scripting.executeScript({

      target: { tabId },

      func: (p, wantAsin) => {

        const input = document.querySelector(

          'input[name="customLabel"], input[aria-label*="Custom label" i], input[id*="customLabel" i]'

        );

        if (!input) return { ok: false, reason: 'sku field not found' };

        const cur = String(input.value || '').trim();

        const isBad = !cur || cur === '[object Object]' || /^\[object/i.test(cur);

        let curAsin = '';

        try {

          curAsin = atob(cur).toUpperCase();

        } catch (_) {}

        if (!isBad && cur === p) return { ok: true, skipped: true, value: cur };

        if (!isBad && wantAsin && curAsin === wantAsin) return { ok: true, skipped: true, value: cur };



        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;

        if (setter) setter.call(input, p);

        else input.value = p;

        input.dispatchEvent(new Event('input', { bubbles: true }));

        input.dispatchEvent(new Event('change', { bubbles: true }));

        input.dispatchEvent(new Event('blur', { bubbles: true }));

        return { ok: true, value: p };

      },

      args: [val, expectedAsin],

    });

  }



  function seedListingSku(itemNumber, sku, asin, imageUrl) {
    return registerCloneSku(itemNumber, sku, asin, imageUrl);
  }



  async function closeItemTab(itemTab, untrackTab) {
    if (!itemTab?.id || itemTab._ecomClosed) return;
    itemTab._ecomClosed = true;
    untrackTab(itemTab.id);
    chrome.tabs.remove(itemTab.id, () => void chrome.runtime.lastError);
  }



  async function runOne(opts) {

    const item = opts.item;

    const itemNumber = String(item?.itemNumber || '').trim();

    if (!itemNumber) throw new Error('Missing eBay item number');



    const setStatus = opts.setStatus || (() => {});

    const isAborted = opts.isAborted || (() => false);

    const trackTab = opts.trackTab || (() => {});

    const untrackTab = opts.untrackTab || (() => {});

    const listPrice = opts.listPrice;

    const itemUrl = opts.itemUrl(item);

    const previewImage = String(item?.image || '').trim();



    setStatus(`Opening item ${itemNumber}…`);

    const itemTab = await chrome.tabs.create({ url: itemUrl, active: false });

    trackTab(itemTab.id);



    try {

      await waitTabComplete(itemTab.id);

      await sleep(item.skuResolved && item.amazonAsin ? 250 : 700);



      if (isAborted()) throw new Error('Cancelled');



      setStatus('Reading competitor SKU…');

      let competitorSku = '';
      let amazonAsin = '';
      let itemSpecifics = Array.isArray(item.itemSpecifics) ? item.itemSpecifics : [];

      if (item.skuResolved && item.amazonAsin) {
        amazonAsin = String(item.amazonAsin).trim().toUpperCase();
        competitorSku =
          globalThis.EcomTrackerSku?.encodeSku?.(amazonAsin) ||
          coerceSkuString(item.competitorSku);
        setStatus(`Using prefetched Amazon ASIN ${amazonAsin}…`);
        if (!itemSpecifics.length) {
          itemSpecifics = await fetchItemSpecificsFromTab(itemTab.id, setStatus);
        }
      } else {
        const skuRes = await sendItemTabMessage(itemTab.id, {
          type: 'get_competitor_sku',
          skipDescription: true,
        });
        itemSpecifics = Array.isArray(skuRes?.itemSpecifics) ? skuRes.itemSpecifics : itemSpecifics;
        if (!itemSpecifics.length) {
          itemSpecifics = await fetchItemSpecificsFromTab(itemTab.id, setStatus);
        }
        amazonAsin = String(skuRes?.asin || '').trim().toUpperCase();
        competitorSku =
          (amazonAsin && globalThis.EcomTrackerSku?.encodeSku?.(amazonAsin)) ||
          coerceSkuString(skuRes?.sku);
        item.competitorSku = competitorSku;
        item.amazonAsin = amazonAsin;
        item.skuSource = skuRes?.source || 'none';
        item.skuResolved = true;
      }

      item.itemSpecifics = itemSpecifics;

      if (!competitorSku || !amazonAsin) {
        setStatus('WARNING: No Amazon SKU found — Tracker/Auto Order need encoded ASIN');
      }

      await registerCloneSku(itemNumber, competitorSku, amazonAsin, previewImage);

      if (globalThis.EcomFastListing?.ensureNormalListingMode) {
        await globalThis.EcomFastListing.ensureNormalListingMode();
      } else {
        await chrome.storage.local.set({ fastListingEnabled: false });
      }

      const emptyImages = {
        images: [],
        main_hd_images: [],
        main_sd_images: [],
        processedImages: [],
        imageUrls: [],
        selected_image: '',
      };
      await chrome.storage.local.set({
        ecom_clone_own_photos: true,
        ecom_clone_skip_stock_photos: true,
        last_listing_product_data: {
          sku: competitorSku,
          customLabel: competitorSku,
          amazonAsin,
          itemNumber,
          listingType: 'snipe_item',
          ...emptyImages,
        },
        listedProductData: {
          sku: competitorSku,
          customLabel: competitorSku,
          amazonAsin,
          itemNumber,
          listingType: 'snipe_item',
          ...emptyImages,
        },
      });

      await bgMessage({
        type: 'clone_suite_reserve_draft_sku',
        seedTabId: itemTab.id,
        itemNumber,
        sku: competitorSku,
        asin: amazonAsin,
        imageUrl: previewImage,
      });

      const imagesPromise = fetchItemImagesBase64(
        itemTab.id,
        setStatus,
        item.imagesBase64
      );

      setStatus(`Clicking green List To Ebay…`);

      await waitAndClickGreenButton(itemTab.id, setStatus, isAborted);

      const draftTabId = await waitForDraftTab(itemTab.id, isAborted, {
        onDraft: (tabId) => {
          seedDraftTabSession(tabId, competitorSku, amazonAsin, itemNumber).catch(() => {});
          bindDraftSku(tabId, itemNumber, competitorSku, amazonAsin, previewImage).catch(() => {});
        },
      });

      trackTab(draftTabId);

      const images = await imagesPromise;
      item.imagesBase64 = images;

      await closeItemTab(itemTab, untrackTab);

      await bindDraftSku(draftTabId, itemNumber, competitorSku, amazonAsin, previewImage);
      await seedDraftTabSession(draftTabId, competitorSku, amazonAsin, itemNumber);
      await pushSkuToDraft(draftTabId, competitorSku, amazonAsin, itemNumber, previewImage, 8);

      setStatus(`Draft open for ${itemNumber}`);

      await Promise.all([
        waitForDraftTitle(draftTabId, setStatus, isAborted),
        ensureDraftSku(
          draftTabId,
          competitorSku,
          amazonAsin,
          itemNumber,
          previewImage,
          3500
        ),
      ]);

      if (isAborted()) throw new Error('Cancelled');

      await instantInjectPhotos(draftTabId, images, setStatus);

      if (isAborted()) throw new Error('Cancelled');

      if (itemSpecifics.length) {
        setStatus(`Waiting for item specifics fields (${itemSpecifics.length} scraped)…`);
        const attrCount = await waitForDraftAttributes(draftTabId, setStatus, isAborted, 3, 90000);
        if (attrCount >= 1) {
          await fillDraftItemSpecifics(
            draftTabId,
            itemSpecifics,
            setStatus,
            isAborted,
            { skipWait: true }
          );
        } else {
          setStatus('Item specifics fields never appeared — fill manually on draft');
        }
      } else {
        setStatus('No item specifics scraped — fill manually on draft');
      }

      if (isAborted()) throw new Error('Cancelled');

      setStatus(`Undercut → $${listPrice}`);

      await applyUndercutPrice(draftTabId, listPrice);

      return draftTabId;

    } finally {

      await closeItemTab(itemTab, untrackTab);

    }

  }



  global.CloneEngine = { runOne };

})(typeof window !== 'undefined' ? window : globalThis);


