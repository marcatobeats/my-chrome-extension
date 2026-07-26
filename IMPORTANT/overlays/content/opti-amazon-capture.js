/**
 * Opti-List / Amazon DP — capture product snapshot so the eBay draft page
 * can show an Amazon preview iframe + price check.
 */
(function () {
  'use strict';

  if (globalThis.__ecomOptiAmazonCapture) return;
  globalThis.__ecomOptiAmazonCapture = true;

  const STORE_KEY = 'opti_amazon_source_hud';
  /** Per-ASIN meta for Bulk Poster queue previews */
  const BP_META_KEY = 'bp_queue_meta';
  const ASIN_RE = /\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})/i;

  function asinFromUrl(href) {
    const m = String(href || location.href).match(ASIN_RE);
    return m ? m[1].toUpperCase() : '';
  }

  function text(el) {
    return (el?.textContent || '').replace(/\s+/g, ' ').trim();
  }

  function bestImgSrc(el) {
    if (!el) return '';
    const hi =
      el.getAttribute('data-old-hires') ||
      el.getAttribute('data-a-dynamic-image') ||
      '';
    if (hi && hi.indexOf('http') === 0) return hi.split('"')[0];
    if (hi && hi.charAt(0) === '{') {
      try {
        const keys = Object.keys(JSON.parse(hi));
        if (keys.length) return keys[0];
      } catch (_) {}
    }
    const srcset = el.getAttribute('srcset') || '';
    if (srcset) {
      const parts = srcset.split(',').map((p) => p.trim().split(/\s+/)[0]).filter(Boolean);
      if (parts.length) return parts[parts.length - 1];
    }
    return el.currentSrc || el.src || '';
  }

  function scrapeDom() {
    const asin = asinFromUrl(location.href);
    const title =
      text(document.querySelector('#productTitle')) ||
      text(document.querySelector('#title')) ||
      document.title.replace(/\s*:\s*Amazon\..*$/i, '').trim();

    const priceEl =
      document.querySelector('#corePrice_feature_div .a-price .a-offscreen') ||
      document.querySelector('#corePriceDisplay_desktop_feature_div .a-price .a-offscreen') ||
      document.querySelector('.a-price .a-offscreen') ||
      document.querySelector('#priceblock_ourprice') ||
      document.querySelector('#priceblock_dealprice');

    const price = text(priceEl);
    const imgEl =
      document.querySelector('#landingImage') ||
      document.querySelector('#imgTagWrapperId img') ||
      document.querySelector('#main-image') ||
      document.querySelector('#imageBlock img');
    const img = bestImgSrc(imgEl);

    const host = location.hostname.replace(/^www\./, '') || 'amazon.com';
    const amazonUrl = asin
      ? `https://www.${host.includes('amazon.') ? host : 'amazon.com'}/dp/${asin}`
      : location.href.split('?')[0];

    return {
      source: 'opti',
      asin,
      amazonUrl,
      title,
      price,
      image: img,
      capturedAt: Date.now(),
    };
  }

  function fromProductData(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const asin =
      String(raw.asin || raw.ASIN || raw.sku || '').trim().toUpperCase() ||
      asinFromUrl(raw.amazonUrl || raw.url || '') ||
      asinFromUrl(location.href);

    const price =
      raw.custom_price ||
      raw.price ||
      raw.amazonPrice ||
      raw.buyBoxPrice ||
      '';

    const title =
      raw.custom_title ||
      raw.filteredTitle ||
      raw.title ||
      raw.productTitle ||
      '';

    const images = raw.main_hd_images || raw.main_sd_images || raw.images || [];
    const image = Array.isArray(images) ? images[0] : images || raw.image || '';

    const host = String(raw.domain_host || location.hostname || 'amazon.com').replace(/^www\./, '');
    const amazonUrl =
      raw.amazonUrl ||
      (asin ? `https://www.${host}/dp/${asin}` : location.href.split('?')[0]);

    if (!asin && !title && !price) return null;

    return {
      source: 'opti',
      asin: asin || '',
      amazonUrl,
      title: String(title || '').trim(),
      price: String(price || '').trim(),
      image: String(image || '').trim(),
      capturedAt: Date.now(),
    };
  }

  function extractFromMessage(message) {
    if (!message || typeof message !== 'object') return null;
    const candidates = [
      message.product_data,
      message.productData,
      message.amazonData,
      message.autoListing?.product_data,
      message.autoListing?.productData,
      message.data?.product_data,
      message.data?.productData,
      message.payload?.product_data,
    ];
    for (const c of candidates) {
      const hit = fromProductData(c);
      if (hit) return hit;
    }
    // Message itself may be the product object
    if (message.title || message.price || message.main_hd_images) {
      return fromProductData(message);
    }
    return null;
  }

  async function save(snapshot) {
    if (!snapshot) return;
    const merged = { ...scrapeDom(), ...snapshot };
    if (!merged.asin && !merged.amazonUrl) return;
    try {
      await chrome.storage.local.set({ [STORE_KEY]: merged });
    } catch (_) {}

    /* Bulk Poster queue: title + image for this ASIN as soon as the DP tab is open */
    if (merged.asin && (merged.title || merged.image)) {
      try {
        const bag = await chrome.storage.local.get(BP_META_KEY);
        const map = bag && bag[BP_META_KEY] && typeof bag[BP_META_KEY] === 'object'
          ? { ...bag[BP_META_KEY] }
          : {};
        map[merged.asin] = {
          title: String(merged.title || '').trim(),
          image: String(merged.image || '').trim(),
          price: String(merged.price || '').trim(),
          fetched: true,
          capturedAt: Date.now(),
        };
        await chrome.storage.local.set({ [BP_META_KEY]: map });
      } catch (_) {}
    }

    try {
      chrome.runtime.sendMessage({ type: 'opti_amazon_source_captured', payload: merged });
    } catch (_) {}
    console.log('[OptiAmazon] captured', merged.asin || merged.amazonUrl, merged.price);
  }

  function hookSendMessage() {
    if (!chrome?.runtime?.sendMessage || chrome.runtime.sendMessage.__ecomOptiHooked) return;
    const original = chrome.runtime.sendMessage.bind(chrome.runtime);
    function wrapped(message, options, responseCallback) {
      try {
        const snap = extractFromMessage(message);
        if (snap) save(snap);
      } catch (_) {}
      if (typeof options === 'function') {
        return original(message, options);
      }
      return original(message, options, responseCallback);
    }
    wrapped.__ecomOptiHooked = true;
    try {
      chrome.runtime.sendMessage = wrapped;
    } catch (_) {}
  }

  function onLikelyListClick(ev) {
    const t = ev.target?.closest?.('button, a, [role="button"], .a-button');
    if (!t) return;
    const label = `${t.innerText || ''} ${t.getAttribute('aria-label') || ''} ${t.title || ''}`.toLowerCase();
    if (!/opti|list\s*to\s*e\s*bay|list\s*it|list\s*on\s*ebay|ebay/.test(label)) return;
    save(scrapeDom());
  }

  /** When Bulk Poster opens this DP, capture as soon as the title/image exist */
  function scheduleDomCapture() {
    let tries = 0;
    function tick() {
      tries += 1;
      const snap = scrapeDom();
      if (snap.asin && (snap.title || snap.image)) {
        save(snap);
        return;
      }
      if (tries < 20) window.setTimeout(tick, 400);
    }
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () {
        window.setTimeout(tick, 200);
      });
    } else {
      window.setTimeout(tick, 200);
    }
  }

  hookSendMessage();
  document.addEventListener('click', onLikelyListClick, true);
  scheduleDomCapture();

  console.log('[OptiAmazon] capture ready on', location.pathname);
})();
