/**
 * Instant side-panel splash when the operator heads toward an Amazon product.
 * Runs at document_start on Amazon so the spinner beats page paint.
 */
(function () {
  'use strict';

  if (globalThis.__overlaySrAmazonInstant) return;
  globalThis.__overlaySrAmazonInstant = true;

  var STORAGE_KEY = 'overlaySrAmazonSnipe';

  function isProductUrl(url) {
    var u = String(url || '');
    return /\/(?:dp|gp\/product|gp\/aw\/d)\//i.test(u);
  }

  function publishLoading(asin) {
    try {
      chrome.storage.local.get(STORAGE_KEY, function (data) {
        if (chrome.runtime && chrome.runtime.lastError) return;
        var payload = (data && data[STORAGE_KEY]) || null;
        if (!payload || !payload.title) return;
        if (payload.at && Date.now() - payload.at > 2 * 60 * 60 * 1000) return;
        if (payload.amazonStatus === 'loading' && payload.amazonAsin === asin) return;

        var next = Object.assign({}, payload, {
          amazonStatus: 'loading',
          amazonAsin: asin || payload.amazonAsin || null,
          amazonPrice: null,
          amazonPriceText: null,
          amazonLoadGen: Date.now(),
          amazonAt: Date.now(),
        });
        var store = {};
        store[STORAGE_KEY] = next;
        chrome.storage.local.set(store);
      });
    } catch (err) { /* ignore */ }
  }

  function asinFromHref(href) {
    var m = String(href || '').match(/\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})/i);
    return m ? m[1].toUpperCase() : '';
  }

  /* Already on a product page — splash before idle scrape */
  if (isProductUrl(location.href)) {
    publishLoading(asinFromHref(location.href));
  }

  /* Click / middle-click a product from search — splash before navigation */
  function maybeInstant(ev) {
    var t = ev.target;
    if (!t || !t.closest) return;
    var a = t.closest('a[href]');
    if (!a) return;
    var href = a.href || a.getAttribute('href') || '';
    if (!isProductUrl(href)) return;
    publishLoading(asinFromHref(href));
  }

  document.addEventListener('click', maybeInstant, true);
  document.addEventListener('auxclick', maybeInstant, true);
})();
