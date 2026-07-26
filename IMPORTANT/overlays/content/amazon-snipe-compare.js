/**
 * On Amazon product pages, scrape the live price and push it into the
 * Scanner snipe payload so the side panel can show eBay vs Amazon + profit.
 *
 * Always publishes amazonStatus: 'loading' first so the side panel can show
 * the spinner, then 'ready' after the price is read (with a short minimum
 * loading window so the spinner is actually visible).
 */
(function () {
  'use strict';

  if (globalThis.__overlaySrAmazonCompare) return;
  globalThis.__overlaySrAmazonCompare = true;

  if (/[?&]ecomPriceOnly=1(?:&|$)/.test(location.search)) return;

  var STORAGE_KEY = 'overlaySrAmazonSnipe';
  var lastSent = '';
  var loadGen = 0;
  var loadingSince = 0;
  var MIN_LOADING_MS = 450;

  function isProductPage() {
    var path = String(location.pathname || '');
    return /\/(dp|gp\/product|gp\/aw\/d)\//i.test(path) || /\/dp\//i.test(path);
  }

  function extractAsin() {
    var m = String(location.pathname || '').match(
      /\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})/i
    );
    if (m) return m[1].toUpperCase();
    var input = document.querySelector('#ASIN, input[name="ASIN"]');
    if (input && input.value) return String(input.value).toUpperCase();
    return '';
  }

  function parseMoney(text) {
    var raw = String(text || '').replace(/,/g, '');
    var m = raw.match(/(\d+(?:\.\d{1,2})?)/);
    if (!m) return null;
    var n = parseFloat(m[1]);
    return isFinite(n) ? n : null;
  }

  function formatMoney(n) {
    if (n == null || !isFinite(n)) return '';
    return '$' + n.toFixed(2);
  }

  function scrapeAmazonPrice() {
    var selectors = [
      '#corePrice_feature_div .a-price .a-offscreen',
      '#corePriceDisplay_desktop_feature_div .a-price .a-offscreen',
      '#apex_desktop .a-price .a-offscreen',
      '#apex_desktop_newAccordionRow .a-price .a-offscreen',
      '#priceblock_ourprice',
      '#priceblock_dealprice',
      '#priceblock_saleprice',
      '#price_inside_buybox',
      '.a-price.priceToPay .a-offscreen',
      '.a-price[data-a-size="xl"] .a-offscreen',
      '#corePrice_feature_div .a-offscreen',
      '.a-price .a-offscreen',
    ];

    for (var i = 0; i < selectors.length; i += 1) {
      var node = document.querySelector(selectors[i]);
      if (!node) continue;
      var text = String(node.textContent || '').replace(/\s+/g, ' ').trim();
      var amount = parseMoney(text);
      if (amount != null) {
        return { text: text.indexOf('$') >= 0 ? text : formatMoney(amount), amount: amount };
      }
    }

    var whole = document.querySelector(
      '#corePrice_feature_div .a-price-whole, .a-price .a-price-whole'
    );
    var frac = document.querySelector(
      '#corePrice_feature_div .a-price-fraction, .a-price .a-price-fraction'
    );
    if (whole) {
      var w = String(whole.textContent || '').replace(/[^\d]/g, '');
      var f = frac ? String(frac.textContent || '').replace(/[^\d]/g, '') : '00';
      var amount2 = parseMoney(w + '.' + f);
      if (amount2 != null) {
        return { text: formatMoney(amount2), amount: amount2 };
      }
    }

    return null;
  }

  function publishStatus(patch) {
    try {
      chrome.storage.local.get(STORAGE_KEY, function (data) {
        if (chrome.runtime && chrome.runtime.lastError) return;
        var payload = (data && data[STORAGE_KEY]) || null;
        if (!payload || !payload.title) return;
        if (payload.at && Date.now() - payload.at > 2 * 60 * 60 * 1000) return;

        var next = Object.assign({}, payload, patch);
        var store = {};
        store[STORAGE_KEY] = next;
        chrome.storage.local.set(store);
      });
    } catch (err) { /* ignore */ }
  }

  function beginLoading() {
    if (!isProductPage()) return;
    loadGen += 1;
    loadingSince = Date.now();
    lastSent = '';
    publishStatus({
      amazonStatus: 'loading',
      amazonAsin: extractAsin(),
      amazonPrice: null,
      amazonPriceText: null,
      amazonLoadGen: loadGen,
      amazonAt: Date.now(),
    });
  }

  function publishReady(price) {
    if (!price) return;
    var gen = loadGen;
    var fingerprint = price.amount + '|' + extractAsin() + '|' + gen;
    if (fingerprint === lastSent) return;

    function commit() {
      if (gen !== loadGen) return;
      lastSent = fingerprint;
      publishStatus({
        amazonPrice: price.amount,
        amazonPriceText: price.text,
        amazonAsin: extractAsin(),
        amazonUrl: location.href.split('?')[0],
        amazonAt: Date.now(),
        amazonStatus: 'ready',
        amazonLoadGen: Date.now(),
      });
    }

    var waited = Date.now() - loadingSince;
    var remain = Math.max(0, MIN_LOADING_MS - waited);
    if (remain > 0) {
      window.setTimeout(commit, remain);
    } else {
      commit();
    }
  }

  function tick() {
    if (!isProductPage()) return;
    publishReady(scrapeAmazonPrice());
  }

  if (isProductPage()) {
    beginLoading();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      window.setTimeout(tick, 300);
    });
  } else {
    window.setTimeout(tick, 300);
  }

  window.setTimeout(tick, 1200);
  window.setTimeout(tick, 2500);
  window.setTimeout(tick, 4500);

  /* Never leave the panel spinning forever — bail out if no price after 10s */
  window.setTimeout(function () {
    if (!isProductPage()) return;
    tick();
    window.setTimeout(function () {
      if (lastSent) return;
      publishStatus({ amazonStatus: 'idle', amazonAt: Date.now() });
    }, 500);
  }, 10000);

  try {
    var observer = new MutationObserver(function () {
      tick();
    });
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    window.setTimeout(function () {
      try {
        observer.disconnect();
      } catch (err) { /* ignore */ }
    }, 8000);
  } catch (err) { /* ignore */ }
})();
