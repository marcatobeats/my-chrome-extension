(function () {
  const MAX_SPEC_VALUE_LEN = 250;

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  function parsePrice(raw) {
    if (raw == null) return 0;
    if (globalThis.EcomPriceParse?.parseLivePrice) {
      const n = globalThis.EcomPriceParse.parseLivePrice(raw);
      return Number.isFinite(n) ? n : 0;
    }
    const s = String(raw).replace(/[^\d.,]/g, '').replace(',', '.');
    const n = parseFloat(s);
    return Number.isFinite(n) ? n : 0;
  }

  function getTitle() {
    const el =
      document.querySelector('#mainContent [class*="item-title"] span') ||
      document.querySelector('h1.x-item-title__mainTitle') ||
      document.querySelector('h1.it-ttl');
    return (el?.textContent || '').trim();
  }

  function getPrice() {
    // Prefer the primary BIN only — never "Was", break-even, or shipping
    const candidates = [
      document.querySelector('.x-price-primary span[itemprop="price"]'),
      document.querySelector('.x-price-primary span'),
      document.querySelector('.x-price-primary'),
      document.querySelector('#mainContent [class*="price-primary"] span'),
      document.querySelector('#prcIsum'),
      document.querySelector('[data-testid="x-price-primary"]'),
    ].filter(Boolean);

    for (const el of candidates) {
      const label = `${el.textContent || ''} ${el.getAttribute?.('aria-label') || ''}`.toLowerCase();
      if (/break\s*-?\s*even|was\s+us|% off/.test(label) && !/\$|us\s*\$/i.test(el.textContent || '')) {
        continue;
      }
      // Skip pure "was" nodes
      if (/^\s*was\b/i.test((el.textContent || '').trim())) continue;

      if (globalThis.EcomPriceParse?.parsePriceFromElement) {
        const n = globalThis.EcomPriceParse.parsePriceFromElement(el);
        if (Number.isFinite(n) && n > 0) return n;
      }
      const n = parsePrice(el.textContent || '');
      if (n > 0) return n;
    }
    return 0;
  }

  function getPriceRaw() {
    const el =
      document.querySelector('#mainContent [class*="price-primary"] span') ||
      document.querySelector('.x-price-primary') ||
      document.querySelector('#prcIsum');
    return (el?.textContent || '').trim();
  }

  function isListingUnavailable() {
    const text = (document.body?.innerText || '').toLowerCase();
    const ended =
      text.includes('this listing has ended') ||
      text.includes('listing has been removed') ||
      text.includes('no longer available') ||
      text.includes('looks like this page is missing') ||
      text.includes('page you requested cannot be found');
    const title = getTitle().toLowerCase();
    if (title.includes('error') && !getPrice()) return true;
    return ended;
  }

  function upgradeImageUrl(url) {
    if (!url) return url;
    return url
      .replace(/\/s-l\d+\./, '/s-l1600.')
      .replace(/\$_\d+\.JPG/i, '$_57.JPG')
      .replace(/\$_\d+\.jpg/i, '$_57.jpg');
  }

  function canonicalEbayImageKey(url) {
    const u = String(url || '').split('?')[0].trim();
    if (!u) return '';
    const g = u.match(/\/images\/g\/([^/]+)\//i);
    if (g) return `g:${g[1].toLowerCase()}`;
    return u.replace(/\/s-l\d+\./gi, '/s-l1600.').toLowerCase();
  }

  function dedupeImageUrls(urls) {
    const out = [];
    const seen = new Set();
    for (const raw of urls || []) {
      const src = upgradeImageUrl(String(raw || '').trim());
      if (!src || src.startsWith('data:')) continue;
      const key = canonicalEbayImageKey(src);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(src);
    }
    return out;
  }

  function getImageUrls() {
    const raw = [];

    document
      .querySelectorAll('.ux-image-carousel-container img, .ux-image-carousel img')
      .forEach((img) => {
        raw.push(img.getAttribute('data-zoom-src') || img.getAttribute('data-src') || img.src || '');
      });

    if (!raw.length) {
      document
        .querySelectorAll('[data-testid="ux-image-carousel"] img, .ux-image-filmstrip img')
        .forEach((img) => {
          raw.push(img.getAttribute('data-zoom-src') || img.getAttribute('data-src') || img.src || '');
        });
    }

    return dedupeImageUrls(raw).slice(0, 12);
  }

  function getCategoryId() {
    const wrapper = document.querySelector('.x-breadcrumb__wrapper');
    if (!wrapper) return null;
    const links = wrapper.querySelectorAll('a');
    for (let i = links.length - 1; i >= 0; i--) {
      const m = (links[i].href || '').match(/\/b\/[^/]+\/(\d+)/);
      if (m) return m[1];
    }
    return null;
  }

  function getCategoryName() {
    const links = document.querySelectorAll('.x-breadcrumb__wrapper a');
    if (!links.length) return '';
    return (links[links.length - 1].textContent || '').trim();
  }

  function findItemSpecificsRoot() {
    const candidates = document.querySelectorAll(
      'h2, h3, h4, [class*="section-title"], [class*="title"], span'
    );
    for (const el of candidates) {
      const text = (el.textContent || '').trim();
      if (!/^item specifics$/i.test(text) && !/^about this item$/i.test(text)) continue;

      const section =
        el.closest('section') ||
        el.closest('[data-testid="x-about-this-item"]') ||
        el.closest('[data-testid*="item-details"]') ||
        el.closest('.ux-layout-section-evo') ||
        el.closest('.vim') ||
        el.parentElement?.parentElement?.parentElement;

      if (section) return section;
    }

    return (
      document.querySelector('[data-testid="x-about-this-item"]') ||
      document.querySelector('#viTabs_0_is') ||
      null
    );
  }

  async function scrollToItemSpecifics() {
    const root = findItemSpecificsRoot();
    if (!root) return;
    try {
      root.scrollIntoView({ block: 'center', behavior: 'instant' });
    } catch (_) {}
    await sleep(200);
  }

  function isInsideConditionRow(el) {
    const row =
      el.closest('.ux-labels-values') ||
      el.closest('.ux-layout-section-evo__col') ||
      el.closest('.ux-layout-section-evo__item') ||
      el.closest('dl') ||
      el.closest('tr');
    if (!row) return false;
    const label = (
      row.querySelector('.ux-labels-values__labels')?.textContent ||
      row.querySelector('dt')?.textContent ||
      row.querySelector('th')?.textContent ||
      ''
    )
      .toLowerCase()
      .trim();
    return label.startsWith('condition');
  }

  /**
   * Do NOT click "Read more" / condition links — that trapped us on the item page.
   * Only click a real Item-specifics "Show more" once if present.
   */
  function clickExpandButtons(scope) {
    const root = scope || findItemSpecificsRoot();
    if (!root || root === document.body) return 0;

    let clicked = 0;
    const nodes = root.querySelectorAll('button, a[role="button"], button.fake-link');
    for (const el of nodes) {
      if (clicked >= 1) break;
      if (el.dataset?.ecomExpandClicked === '1') continue;
      if (isInsideConditionRow(el)) continue;

      const text = (el.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
      if (text !== 'show more' && text !== 'see more' && text !== 'see all') continue;
      if (text.includes('condition') || text.includes('read more')) continue;

      try {
        el.dataset.ecomExpandClicked = '1';
        el.click();
        clicked += 1;
      } catch (_) {}
    }
    return clicked;
  }

  async function expandItemSpecificsSection() {
    await scrollToItemSpecifics();
    clickExpandButtons(findItemSpecificsRoot());
  }

  function withTimeout(promise, ms, fallback) {
    return new Promise((resolve) => {
      let done = false;
      const timer = setTimeout(() => {
        if (!done) {
          done = true;
          resolve(fallback);
        }
      }, ms);
      Promise.resolve(promise)
        .then((v) => {
          if (!done) {
            done = true;
            clearTimeout(timer);
            resolve(v);
          }
        })
        .catch(() => {
          if (!done) {
            done = true;
            clearTimeout(timer);
            resolve(fallback);
          }
        });
    });
  }

  function normalizeSpecValue(value) {
    if (Array.isArray(value)) {
      return value
        .map((v) => String(v).trim())
        .filter(Boolean)
        .join(', ')
        .slice(0, MAX_SPEC_VALUE_LEN);
    }

    let text = String(value || '')
      .replace(/\s+/g, ' ')
      .trim();

    // Strip eBay's long condition blurbs — keep the short label only
    text = text.replace(/\s*see all condition definitions.*$/i, '').trim();
    if (/^new with tags\b/i.test(text)) return 'New with tags';
    if (/^new without tags\b/i.test(text)) return 'New without tags';
    if (/^new\b/i.test(text) && text.length > 20) return 'New';
    if (/^used:/i.test(text) || (/^used\b/i.test(text) && text.includes(':'))) return 'Used';
    if (/^open box\b/i.test(text)) return 'Open box';
    if (/^certified refurbished\b/i.test(text)) return 'Certified - Refurbished';
    if (/^seller refurbished\b/i.test(text)) return 'Seller refurbished';
    if (/^for parts/i.test(text)) return 'For parts or not working';
    if (/^does not apply$/i.test(text)) return 'Does Not Apply';
    if (/^unbranded$/i.test(text)) return 'Unbranded';
    if (/^details in description$/i.test(text)) return '';

    return text.slice(0, MAX_SPEC_VALUE_LEN);
  }

  function shouldSkipSpec(label, value) {
    const labelLower = label.toLowerCase().trim();
    const valueLower = value.toLowerCase().trim();

    if (!label || !value) return true;
    if (labelLower.includes('custom label') || labelLower === 'sku') return true;
    if (labelLower === 'item number' || labelLower === 'ebay item number') return true;
    if (labelLower === 'category') return true;
    if (labelLower === 'condition') return true;
    if (valueLower.startsWith('http')) return true;
    return false;
  }

  function readLabelValuePair(labelEl, valueEl) {
    if (!labelEl || !valueEl) return null;

    let label = (labelEl.innerText || labelEl.textContent || '').replace(/\*/g, '').trim();
    let value = (valueEl.innerText || valueEl.textContent || '').trim();

    if (!label || !value) return null;
    if (label.includes(value) && label.length > value.length + 5) return null;

    value = normalizeSpecValue(value);
    if (shouldSkipSpec(label, value)) return null;

    return { label, value };
  }

  function getItemSpecifics() {
    const specs = [];
    const seen = new Set();

    function addSpec(rawLabel, rawValue) {
      const label = String(rawLabel || '').replace(/\*/g, '').trim();
      let value = rawValue;
      if (Array.isArray(value)) {
        value = value.map((v) => String(v).trim()).filter(Boolean).join(', ');
      }
      value = normalizeSpecValue(value);
      if (shouldSkipSpec(label, value)) return;

      const key = label.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      specs.push({ label, value });
    }

    function scrapeScope(root) {
      if (!root) return;

      root.querySelectorAll('.ux-layout-section-evo__col').forEach((col) => {
        const pair = readLabelValuePair(
          col.querySelector('.ux-labels-values__labels-content') ||
            col.querySelector('.ux-labels-values__labels'),
          col.querySelector('.ux-labels-values__values-content') ||
            col.querySelector('.ux-labels-values__values')
        );
        if (pair) addSpec(pair.label, pair.value);
      });

      root.querySelectorAll('.ux-layout-section-evo__item').forEach((item) => {
        const pair = readLabelValuePair(
          item.querySelector('.ux-labels-values__labels-content') ||
            item.querySelector('.ux-labels-values__labels') ||
            item.querySelector('dt'),
          item.querySelector('.ux-labels-values__values-content') ||
            item.querySelector('.ux-labels-values__values') ||
            item.querySelector('dd')
        );
        if (pair) addSpec(pair.label, pair.value);
      });

      root.querySelectorAll('[data-testid="ux-labels-values"], .ux-labels-values').forEach((node) => {
        const pair = readLabelValuePair(
          node.querySelector('.ux-labels-values__labels-content') ||
            node.querySelector('.ux-labels-values__labels') ||
            node.querySelector('dt'),
          node.querySelector('.ux-labels-values__values-content') ||
            node.querySelector('.ux-labels-values__values') ||
            node.querySelector('dd')
        );
        if (pair) addSpec(pair.label, pair.value);
      });

      root.querySelectorAll('.ux-layout-section__row').forEach((row) => {
        const pair = readLabelValuePair(
          row.querySelector('.ux-labels-values__labels-content') ||
            row.querySelector('.ux-labels-values__labels'),
          row.querySelector('.ux-labels-values__values-content') ||
            row.querySelector('.ux-labels-values__values')
        );
        if (pair) addSpec(pair.label, pair.value);
      });
    }

    scrapeScope(findItemSpecificsRoot());
    scrapeScope(document.querySelector('#mainContent'));
    scrapeScope(document.querySelector('[data-testid="x-about-this-item"]'));

    document.querySelectorAll('.itemAttr').forEach((row) => {
      const cells = row.querySelectorAll('td');
      if (cells.length >= 2) {
        addSpec(cells[0].innerText || cells[0].textContent, cells[1].innerText || cells[1].textContent);
      }
    });

    return specs;
  }

  async function getDescriptionFallback() {
    const iframe = document.querySelector('#desc_ifr');
    if (iframe?.src && iframe.src.includes('itm.ebaydesc.com')) {
      try {
        return await fetch(iframe.src).then((r) => r.text());
      } catch (_) {}
    }

    const section = document.querySelector('[data-testid="x-item-description-child"]');
    if (section) return section.innerHTML || '';

    const legacy = document.querySelector('#viTabs_0_is');
    if (legacy) return legacy.innerHTML || '';

    return '';
  }

  async function getDescriptionHtml() {
    const iframe = document.querySelector('#desc_ifr');
    if (!iframe) {
      return getDescriptionFallback();
    }

    return new Promise((resolve) => {
      let done = false;
      const timer = setTimeout(async () => {
        if (!done) {
          done = true;
          resolve(await getDescriptionFallback());
        }
      }, 8000);

      function onMessage(ev) {
        if (ev.data && ev.data.action === 'sendDescription') {
          if (!done) {
            done = true;
            clearTimeout(timer);
            window.removeEventListener('message', onMessage);
            resolve(ev.data.descriptionHTML || '');
          }
        }
      }

      window.addEventListener('message', onMessage);
      try {
        iframe.contentWindow.postMessage({ action: 'getDescription' }, '*');
      } catch (_) {
        clearTimeout(timer);
        getDescriptionFallback().then(resolve);
      }
    });
  }

  async function urlToDataUrl(url) {
    const res = await fetch(url, {
      credentials: 'omit',
      headers: {
        Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
        Referer: location.href,
      },
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const blob = await res.blob();
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  function itemNumberFromUrl() {
    return (location.href.match(/\/itm\/(\d+)/) || [])[1] || '';
  }

  function scrapeSkuFromPageJson() {
    const html = document.documentElement.innerHTML;
    const isTrackerSku = globalThis.EcomTrackerSku?.isTrackerSku || (() => false);
    const patterns = [
      /"customLabel"\s*:\s*"([^"\\]{1,50})"/i,
      /"custom_label"\s*:\s*"([^"\\]{1,50})"/i,
      /"sellerProvidedSku"\s*:\s*"([^"\\]{1,50})"/i,
    ];
    for (const re of patterns) {
      const m = html.match(re);
      if (m?.[1] && isTrackerSku(m[1])) return m[1].trim();
    }
    return '';
  }

  function scrapeSkuFromItemSpecifics() {
    const isTrackerSku = globalThis.EcomTrackerSku?.isTrackerSku || (() => false);
    const root = findItemSpecificsRoot();
    const scopes = [root, document.querySelector('#mainContent')].filter(Boolean);

    for (const scope of scopes) {
      for (const col of scope.querySelectorAll('.ux-layout-section-evo__col, .ux-labels-values, dl')) {
        const label = (col.querySelector('.ux-labels-values__labels, dt')?.textContent || '')
          .toLowerCase()
          .trim();
        if (!label.includes('custom label') && label !== 'sku' && !label.includes('asin')) continue;
        const val = (col.querySelector('.ux-labels-values__values, dd')?.textContent || '').trim();
        if (isTrackerSku(val)) return val;
      }
    }

    return '';
  }

  /** EcomSniper `_a70343d07` — visible value cells ending with == / Custom Label row. */
  function scrapeSkuFromDomBase64() {
    return globalThis.EcomTrackerSku?.findEncodedSkuInDocument?.(document) || '';
  }

  function finalizeSkuResolve(resolved, itemNumber) {
    const TS = globalThis.EcomTrackerSku || {};
    let sku = resolved?.ok ? String(resolved.sku || '').trim() : '';
    let asin = String(resolved?.asin || '').trim();
    if (asin && TS.encodeSku) {
      sku = TS.encodeSku(asin);
    } else if (sku && TS.decodeAsin) {
      asin = TS.decodeAsin(sku) || asin;
      if (asin && TS.encodeSku) sku = TS.encodeSku(asin);
    }
    return {
      ok: !!(sku && asin),
      sku,
      asin,
      itemNumber,
      source: resolved?.source || 'none',
      amazonUrl: asin ? `https://www.amazon.com/dp/${asin}` : '',
    };
  }

  async function scrapeItemSpecificsQuick() {
    // Read what's on the page — no expand spam
    await scrollToItemSpecifics();
    return getItemSpecifics();
  }

  async function getCompetitorSku(options = {}) {
    const skipDescription = options.skipDescription === true;
    const itemNumber = itemNumberFromUrl();
    const providedDesc =
      typeof options.descriptionHtml === 'string' ? options.descriptionHtml : null;

    const pageJsonSku = scrapeSkuFromPageJson();
    const specSku = scrapeSkuFromItemSpecifics();
    const domSku = scrapeSkuFromDomBase64();
    const itemSpecifics = getItemSpecifics();
    const specsText = itemSpecifics.map((r) => `${r.label || r.name}: ${r.value}`).join('\n');
    const description = skipDescription
      ? providedDesc || ''
      : providedDesc != null
        ? providedDesc
        : await withTimeout(getDescriptionHtml(), 4000, '');

    const hints = {
      itemNumber,
      pageJsonSku,
      specSku,
      domSku,
      encodedSku: pageJsonSku || specSku || domSku || '',
      descriptionHtml: description,
      itemSpecifics,
      specsText,
    };

    // Resolve locally first — never hang waiting on a background message
    let resolved = globalThis.EcomTrackerSku?.resolveFromHints?.(hints) || { ok: false };
    if (!resolved?.ok && !resolved?.needsUpcLookup) {
      resolved = await withTimeout(
        new Promise((resolve) => {
          try {
            chrome.runtime.sendMessage({ type: 'resolve_tracker_sku', hints }, (res) => {
              if (chrome.runtime.lastError) {
                resolve(globalThis.EcomTrackerSku?.resolveFromHints?.(hints) || { ok: false });
                return;
              }
              resolve(res || { ok: false });
            });
          } catch (_) {
            resolve({ ok: false });
          }
        }),
        1500,
        globalThis.EcomTrackerSku?.resolveFromHints?.(hints) || { ok: false }
      );
    }

    return {
      ...finalizeSkuResolve(resolved, itemNumber),
      itemSpecifics,
      specsText,
    };
  }

  async function imagesToBase64(urls) {
    const uniqueUrls = dedupeImageUrls(urls).slice(0, 12);
    const results = await Promise.all(
      uniqueUrls.map((url) =>
        withTimeout(urlToDataUrl(url), 8000, null).catch(() => null)
      )
    );
    const seen = new Set();
    const out = [];
    for (const dataUrl of results) {
      if (!dataUrl || typeof dataUrl !== 'string') continue;
      const sig = dataUrl.slice(0, 120) + ':' + dataUrl.length;
      if (seen.has(sig)) continue;
      seen.add(sig);
      out.push(dataUrl);
    }
    return out;
  }

  async function scrapeForPipeline() {
    await sleep(400);
    await scrollToItemSpecifics();
    // Optional single "Show more" — never Condition "Read more"
    clickExpandButtons(findItemSpecificsRoot());
    await sleep(200);

    const itemNumber = (location.href.match(/\/itm\/(\d+)/) || [])[1] || '';
    const imageUrls = getImageUrls().slice(0, 12);
    const itemSpecifics = getItemSpecifics();

    // Photos + description first; ASIN resolve WITH description (data-label) + DOM == SKU
    const [images, description] = await Promise.all([
      imagesToBase64(imageUrls),
      withTimeout(getDescriptionHtml(), 5000, ''),
    ]);

    const skuInfo = await getCompetitorSku({
      skipDescription: false,
      descriptionHtml: description,
    });

    return {
      itemNumber,
      title: getTitle(),
      price: getPrice(),
      description,
      imageUrls,
      images,
      itemSpecifics: skuInfo.itemSpecifics?.length ? skuInfo.itemSpecifics : itemSpecifics,
      sku: skuInfo.sku || '',
      asin: skuInfo.asin || '',
      skuSource: skuInfo.source || 'none',
      amazonUrl: skuInfo.amazonUrl || '',
    };
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.type === 'fetch_item_price_quick') {
      (async () => {
        await sleep(800);
        const ended = isListingUnavailable();
        const price = getPrice();
        sendResponse({
          itemNumber: (location.href.match(/\/itm\/(\d+)/) || [])[1] || '',
          price,
          priceRaw: getPriceRaw(),
          ended,
          unavailable: ended || (!price && ended),
          title: getTitle(),
        });
      })().catch((err) => sendResponse({ error: err.message, ended: true }));
      return true;
    }

    if (message.type === 'get_item_image_urls') {
      sendResponse({ ok: true, urls: getImageUrls() });
      return false;
    }

    if (message.type === 'fetch_item_images_base64') {
      (async () => {
        const urls = Array.isArray(message.urls) && message.urls.length ? message.urls : getImageUrls();
        const images = await imagesToBase64(urls.slice(0, 12));
        sendResponse({ ok: true, urls, images, count: images.length });
      })().catch((err) => sendResponse({ ok: false, error: err.message, images: [] }));
      return true;
    }

    if (message.type === 'get_item_specifics_quick') {
      scrapeItemSpecificsQuick()
        .then((itemSpecifics) => sendResponse({ ok: true, itemSpecifics }))
        .catch((err) => sendResponse({ ok: false, error: err.message, itemSpecifics: [] }));
      return true;
    }

    if (message.type === 'get_competitor_sku') {
      getCompetitorSku({ skipDescription: message.skipDescription === true })
        .then((res) => sendResponse(res))
        .catch((err) => sendResponse({ ok: false, error: err.message }));
      return true;
    }

    if (message.type === 'clone_pipeline_scrape') {
      (async () => {
        const data = await withTimeout(scrapeForPipeline(), 45000, null);
        if (!data) {
          sendResponse({ ok: false, error: 'Scrape timed out' });
          return;
        }
        sendResponse({ ok: true, data });
      })().catch((err) => sendResponse({ ok: false, error: err.message }));
      return true;
    }

    if (message.type !== 'scrape_item_for_clone') return false;

    (async () => {
      const data = await withTimeout(scrapeForPipeline(), 45000, null);
      if (!data) {
        sendResponse({ error: 'Scrape timed out' });
        return;
      }
      console.log('[StoreCloner] scraped item specifics:', data.itemSpecifics?.length, data.itemSpecifics);
      sendResponse({
        ebayData: {
          title: data.title,
          price: data.price,
          description: data.description,
          category: getCategoryName(),
          categoryId: getCategoryId(),
          images: data.images,
          itemSpecifics: data.itemSpecifics,
          listingType: 'EbayRelist',
          keepTabOpen: true,
          itemNumber: data.itemNumber,
          imageUrls: data.imageUrls,
          competitorSku: data.sku || '',
          amazonAsin: data.asin || '',
          skuSource: data.skuSource || 'none',
        },
      });
    })().catch((err) => {
      console.error('[StoreCloner] scrape failed', err);
      sendResponse({ error: err.message });
    });

    return true;
  });

  console.log('[StoreCloner] item_scrape.js ready');
})();
