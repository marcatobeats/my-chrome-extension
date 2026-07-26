/**
 * Competitor extract scan — live toasts + end-of-scan intelligence report.
 * Watches vendor keys `_k491f1015` (running) and `_k243b915c` (items).
 * Does not touch vendor scan logic.
 */
(function () {
  'use strict';

  if (globalThis.__overlayExtractScanIntel) return;
  globalThis.__overlayExtractScanIntel = true;

  var RUN_KEY = '_k491f1015';
  var ITEMS_KEY = '_k243b915c';
  var TOAST_HOST_ID = 'overlay-esi-toasts';
  var MODAL_ID = 'overlay-esi-report';

  var wasRunning = false;
  var lastCount = 0;
  var scanStartedAt = 0;
  var lastPhase = '';
  var lastPulledKey = '';
  /** Only true after the user clicks Extract All Titles — never auto-arm from storage */
  var armed = false;
  var LIVE_MIRROR_KEY = '_overlay_sr_live_mirror';
  /**
   * Vendor only dumps `_k243b915c` when the scan finishes. We accumulate
   * listings here as each purchase-history hop opens so Filter Titles can
   * mirror mid-scan.
   */
  var LIVE_ITEMS_KEY = '_overlay_sr_live_items';
  var liveItemCount = 0;

  var CATEGORY_RULES = [
    { name: 'Home', re: /\b(storage|bin|organizer|shelf|kitchen|bath|home|decor|candle|towel|bedding|pillow)\b/i },
    { name: 'Tools', re: /\b(tool|screwdriver|wrench|drill|hammer|pliers|socket|bit set|hex key)\b/i },
    { name: 'Electronics', re: /\b(led|usb|cable|charger|battery|phone|tablet|hdmi|adapter|speaker|earbud|pico|raspberry|ssd|hdd)\b/i },
    { name: 'Auto', re: /\b(car|auto|truck|gasket|oil|filter|brake|wiper|vehicle)\b/i },
    { name: 'Phone accessories', re: /\b(screen protector|tempered glass|case for|iphone|galaxy|pixel|moto)\b/i },
    { name: 'Fashion', re: /\b(shirt|dress|shoe|sneaker|jacket|watch|jewelry|ring|necklace)\b/i },
  ];

  function el(tag, className) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    return node;
  }

  function spinnerSvg() {
    return (
      '<span class="overlay-esi-spinner" aria-hidden="true">' +
      '<svg viewBox="0 0 24 24" width="18" height="18" focusable="false">' +
      '<circle class="overlay-esi-spinner-track" cx="12" cy="12" r="9" fill="none" stroke-width="2.5"/>' +
      '<circle class="overlay-esi-spinner-arc" cx="12" cy="12" r="9" fill="none" stroke-width="2.5" ' +
      'stroke-linecap="round" stroke-dasharray="40 20"/>' +
      '</svg></span>'
    );
  }

  function ensureToastHost() {
    var host = document.getElementById(TOAST_HOST_ID);
    if (host) return host;
    host = el('div', 'overlay-esi-toasts');
    host.id = TOAST_HOST_ID;
    host.setAttribute('aria-live', 'polite');
    document.documentElement.appendChild(host);
    return host;
  }

  function upsertToast(id, opts) {
    var host = ensureToastHost();
    var node = document.getElementById(id);
    if (!node) {
      node = el('div', 'overlay-esi-toast');
      node.id = id;
      host.appendChild(node);
    }
    var loading = opts && opts.loading;
    var title = (opts && opts.title) || '';
    var text = (opts && opts.text) || '';
    var thumb = (opts && opts.thumb) || '';
    node.classList.toggle('is-done', !loading && !!(opts && opts.done));
    node.classList.toggle('is-loading', !!loading);
    node.classList.toggle('has-thumb', !!thumb);
    var lead = '';
    if (thumb) {
      lead =
        '<img class="overlay-esi-toast-thumb" src="' +
        String(thumb).replace(/"/g, '') +
        '" alt="" width="44" height="44" decoding="async" />';
    } else if (loading) {
      lead = spinnerSvg();
    } else {
      lead = '<span class="overlay-esi-toast-dot" aria-hidden="true"></span>';
    }
    node.innerHTML =
      lead +
      '<div class="overlay-esi-toast-body">' +
      '<div class="overlay-esi-toast-title"></div>' +
      '<div class="overlay-esi-toast-text"></div>' +
      '</div>';
    var t = node.querySelector('.overlay-esi-toast-title');
    var s = node.querySelector('.overlay-esi-toast-text');
    if (t) t.textContent = title;
    if (s) {
      s.textContent = text;
      s.hidden = !text;
    }
    return node;
  }

  function clearToastsSoon() {
    window.setTimeout(function () {
      var host = document.getElementById(TOAST_HOST_ID);
      if (!host) return;
      host.querySelectorAll('.overlay-esi-toast').forEach(function (n) {
        n.classList.add('is-out');
      });
      window.setTimeout(function () {
        if (host.parentNode) host.innerHTML = '';
      }, 380);
    }, 2200);
  }

  function parsePrice(raw) {
    var n = parseFloat(String(raw || '').replace(/[^0-9.]/g, ''));
    return isFinite(n) ? n : 0;
  }

  function soldScore(item) {
    var s =
      Number(item.totalSoldIn30) ||
      Number(item.totalSold) ||
      Number(item.totalSoldIn14) ||
      Number(item.totalSoldIn7) ||
      0;
    return isFinite(s) ? s : 0;
  }

  function guessCategory(title) {
    var t = String(title || '');
    for (var i = 0; i < CATEGORY_RULES.length; i++) {
      if (CATEGORY_RULES[i].re.test(t)) return CATEGORY_RULES[i].name;
    }
    return 'Other';
  }

  function sellerFromItems(items) {
    for (var i = 0; i < items.length; i++) {
      var u = items[i] && (items[i].username || items[i].seller);
      if (u) return String(u).trim();
    }
    try {
      var m = String(location.href || '').match(/[?&]_ssn=([^&]+)/i);
      if (m) return decodeURIComponent(m[1]);
    } catch (err) { /* ignore */ }
    return 'Seller';
  }

  function buildReport(items) {
    var list = Array.isArray(items) ? items : [];
    var n = list.length;
    var priceSum = 0;
    var priceN = 0;
    var cats = Object.create(null);
    var ranked = [];

    list.forEach(function (item) {
      if (!item) return;
      var p = parsePrice(item.price);
      if (p > 0) {
        priceSum += p;
        priceN += 1;
      }
      var cat = guessCategory(item.title);
      cats[cat] = (cats[cat] || 0) + 1;
      var sold = soldScore(item);
      ranked.push({
        title: String(item.title || 'Listing').trim(),
        sold: sold,
        price: p,
        revenue: sold * p,
      });
    });

    ranked.sort(function (a, b) {
      return b.revenue - a.revenue || b.sold - a.sold;
    });

    var catRows = Object.keys(cats)
      .map(function (name) {
        return { name: name, count: cats[name] };
      })
      .sort(function (a, b) {
        return b.count - a.count;
      });

    return {
      seller: sellerFromItems(list),
      listings: n,
      avgPrice: priceN ? priceSum / priceN : 0,
      categories: catRows.slice(0, 6),
      topItems: ranked.slice(0, 8),
      durationMs: scanStartedAt ? Date.now() - scanStartedAt : 0,
    };
  }

  function formatMoney(n) {
    if (!isFinite(n) || n <= 0) return '—';
    return '$' + n.toFixed(2);
  }

  function formatCount(n) {
    return String(n || 0).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function closeReport() {
    var modal = document.getElementById(MODAL_ID);
    if (modal && modal.parentNode) modal.parentNode.removeChild(modal);
    document.body.classList.remove('overlay-esi-report-open');
  }

  function showReport(report) {
    closeReport();
    var maxRev = 1;
    report.topItems.forEach(function (row) {
      if (row.revenue > maxRev) maxRev = row.revenue;
    });

    var root = el('div', 'overlay-esi-report');
    root.id = MODAL_ID;
    root.innerHTML =
      '<div class="overlay-esi-report-backdrop" data-esi-close="1"></div>' +
      '<div class="overlay-esi-report-panel" role="dialog" aria-modal="true" aria-label="Scan report">' +
      '<button type="button" class="overlay-esi-report-close" data-esi-close="1" aria-label="Close">×</button>' +
      '<div class="overlay-esi-report-kicker">Scan complete</div>' +
      '<h2 class="overlay-esi-report-seller"></h2>' +
      '<div class="overlay-esi-report-stats"></div>' +
      '<div class="overlay-esi-report-grid">' +
      '<section class="overlay-esi-report-card">' +
      '<h3>Top categories</h3>' +
      '<ul class="overlay-esi-cat-list"></ul>' +
      '</section>' +
      '<section class="overlay-esi-report-card">' +
      '<h3>Most profitable items</h3>' +
      '<ol class="overlay-esi-top-list"></ol>' +
      '</section>' +
      '</div>' +
      '<section class="overlay-esi-report-card overlay-esi-report-chart-wrap">' +
      '<h3>Revenue signal by listing</h3>' +
      '<div class="overlay-esi-chart" role="img" aria-label="Bar chart of top listings"></div>' +
      '</section>' +
      '</div>';

    var sellerEl = root.querySelector('.overlay-esi-report-seller');
    if (sellerEl) sellerEl.textContent = report.seller;

    var stats = root.querySelector('.overlay-esi-report-stats');
    if (stats) {
      stats.innerHTML =
        '<div><span class="overlay-esi-stat-label">Listings analyzed</span>' +
        '<strong class="overlay-esi-stat-value"></strong></div>' +
        '<div><span class="overlay-esi-stat-label">Average price</span>' +
        '<strong class="overlay-esi-stat-value"></strong></div>' +
        '<div><span class="overlay-esi-stat-label">Scan time</span>' +
        '<strong class="overlay-esi-stat-value"></strong></div>';
      var vals = stats.querySelectorAll('.overlay-esi-stat-value');
      if (vals[0]) vals[0].textContent = formatCount(report.listings);
      if (vals[1]) vals[1].textContent = formatMoney(report.avgPrice);
      if (vals[2]) {
        var sec = Math.max(1, Math.round((report.durationMs || 0) / 1000));
        vals[2].textContent = sec < 60 ? sec + 's' : Math.round(sec / 60) + 'm';
      }
    }

    var catList = root.querySelector('.overlay-esi-cat-list');
    if (catList) {
      if (!report.categories.length) {
        catList.innerHTML = '<li class="overlay-esi-empty">No category signal yet</li>';
      } else {
        catList.innerHTML = report.categories
          .map(function (c) {
            return (
              '<li><span></span><em></em></li>'
            );
          })
          .join('');
        var lis = catList.querySelectorAll('li');
        report.categories.forEach(function (c, i) {
          if (!lis[i]) return;
          var span = lis[i].querySelector('span');
          var em = lis[i].querySelector('em');
          if (span) span.textContent = c.name;
          if (em) em.textContent = formatCount(c.count);
        });
      }
    }

    var topList = root.querySelector('.overlay-esi-top-list');
    if (topList) {
      var top = report.topItems.slice(0, 5);
      if (!top.length) {
        topList.innerHTML = '<li class="overlay-esi-empty">No listings yet</li>';
      } else {
        topList.innerHTML = top.map(function () {
          return '<li><span class="overlay-esi-top-title"></span></li>';
        }).join('');
        var items = topList.querySelectorAll('.overlay-esi-top-title');
        top.forEach(function (row, i) {
          if (items[i]) items[i].textContent = row.title;
        });
      }
    }

    var chart = root.querySelector('.overlay-esi-chart');
    if (chart) {
      var bars = report.topItems.slice(0, 6);
      if (!bars.length) {
        chart.innerHTML = '<div class="overlay-esi-empty">Not enough sold data for a chart</div>';
      } else {
        chart.innerHTML = bars
          .map(function () {
            return (
              '<div class="overlay-esi-bar-row">' +
              '<div class="overlay-esi-bar-label"></div>' +
              '<div class="overlay-esi-bar-track"><div class="overlay-esi-bar-fill"></div></div>' +
              '<div class="overlay-esi-bar-meta"></div>' +
              '</div>'
            );
          })
          .join('');
        var rows = chart.querySelectorAll('.overlay-esi-bar-row');
        bars.forEach(function (row, i) {
          var node = rows[i];
          if (!node) return;
          var label = node.querySelector('.overlay-esi-bar-label');
          var fill = node.querySelector('.overlay-esi-bar-fill');
          var meta = node.querySelector('.overlay-esi-bar-meta');
          var short = row.title.length > 28 ? row.title.slice(0, 28) + '…' : row.title;
          if (label) label.textContent = short;
          if (fill) fill.style.width = Math.max(4, Math.round((row.revenue / maxRev) * 100)) + '%';
          if (meta) {
            meta.textContent =
              (row.sold ? row.sold + ' sold' : '—') +
              (row.price ? ' · ' + formatMoney(row.price) : '');
          }
        });
      }
    }

    root.addEventListener('click', function (e) {
      var t = e.target;
      if (t && t.getAttribute && t.getAttribute('data-esi-close') === '1') closeReport();
    });

    document.body.appendChild(root);
    document.body.classList.add('overlay-esi-report-open');
  }

  function notifyComplete(report) {
    try {
      chrome.runtime.sendMessage(
        {
          type: 'overlay-extract-scan-done',
          seller: report.seller,
          listings: report.listings,
          avgPrice: report.avgPrice,
        },
        function () {
          void chrome.runtime.lastError;
        }
      );
    } catch (err) { /* ignore */ }
  }

  function phaseFromDom(count) {
    var title = String(document.title || '');
    if (/sold|history/i.test(title)) return 'Pulling sold history…';
    if (/extract/i.test(title)) return 'Extracting titles from this page…';
    if (count > lastCount) return 'Scraped ' + formatCount(count) + ' listings…';
    return 'Scanning competitor pages…';
  }

  function itemKey(item) {
    if (!item) return '';
    return String(
      item.itemNumber ||
        item.itemId ||
        item.id ||
        item.title ||
        ''
    ).trim();
  }

  function soldFingerprint(item) {
    if (!item) return '';
    return [
      item.totalSoldIn1,
      item.totalSoldIn3,
      item.totalSoldIn7,
      item.totalSoldIn14,
      item.totalSoldIn30,
      item.totalSold,
      item.dateSold,
    ].join('|');
  }

  function itemTitle(item) {
    if (!item || typeof item !== 'object') return '';
    var keys = [
      'title',
      'Title',
      'name',
      'Name',
      'itemTitle',
      'listingTitle',
      'productTitle',
      'item_title',
      'listing_title',
    ];
    for (var i = 0; i < keys.length; i++) {
      var v = item[keys[i]];
      if (v != null && String(v).trim()) {
        return String(v).replace(/\s+/g, ' ').trim();
      }
    }
    return '';
  }

  function cleanTitle(raw) {
    return String(raw || '')
      .replace(/\s+/g, ' ')
      .replace(/Opens in a new window or tab/gi, '')
      .replace(/Opens in a new window/gi, '')
      .replace(/\bor tab\b\s*$/i, '')
      .replace(/New Listing/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /** Second toast — always separate from the live status toast */
  function toastGrabbed(titleText, count, thumb) {
    var full = cleanTitle(titleText);
    if (!full || full.length < 4) return;
    if (/^shop on ebay$/i.test(full)) return;
    var key = full.toLowerCase();
    if (key === lastPulledKey) return;
    lastPulledKey = key;
    var bag = count > 0 ? count : liveItemCount;
    upsertToast('overlay-esi-toast-grabbed', {
      loading: !thumb,
      thumb: thumb || '',
      title: 'Grabbed ' + full,
      text: bag > 0 ? formatCount(bag) + ' listings in the bag' : 'Reading its sold history…',
    });
  }

  /**
   * Pull title / image / price for an item number from the live search grid.
   * Card markup nests those under the /itm/<id> anchor.
   */
  function cardMetaForItemId(itemId) {
    var id = String(itemId || '').replace(/\D/g, '');
    var out = { id: id, title: '', image: '', price: '' };
    if (!id) return out;
    var links = document.querySelectorAll('a[href*="/itm/' + id + '"]');
    var titleSel =
      '.s-card__title .su-styled-text, .s-card__title, .s-item__title span, .s-item__title';
    var priceSel =
      '.s-card__price, .s-item__price, [class*="s-card__price"], .su-card-container__attributes .su-styled-text.primary';
    for (var i = 0; i < links.length; i++) {
      var node = links[i];
      for (var depth = 0; depth < 8 && node; depth++) {
        if (!out.title && node.querySelector) {
          var hit = node.querySelector(titleSel);
          if (hit) {
            var txt = cleanTitle(hit.textContent);
            if (txt && txt.length > 3 && !/^shop on ebay$/i.test(txt)) out.title = txt;
          }
        }
        if (!out.image && node.querySelector) {
          var img = node.querySelector('img[src*="ebayimg"], img[src*="i.ebay"], img');
          if (img) {
            var src =
              img.currentSrc ||
              img.src ||
              img.getAttribute('data-src') ||
              img.getAttribute('src') ||
              '';
            if (src && src.indexOf('data:') !== 0) out.image = src;
          }
        }
        if (!out.price && node.querySelector) {
          var p = node.querySelector(priceSel);
          if (p) {
            var pr = String(p.textContent || '').replace(/\s+/g, ' ').trim();
            if (pr && /\$|\d/.test(pr)) out.price = pr;
          }
        }
        if (out.title && out.image) break;
        node = node.parentElement;
      }
      if (out.title && out.image) break;
    }
    return out;
  }

  function clearLiveItems(done) {
    liveItemCount = 0;
    try {
      chrome.storage.local.set({ [LIVE_ITEMS_KEY]: [] }, function () {
        void chrome.runtime.lastError;
        if (done) done();
      });
    } catch (err) {
      if (done) done();
    }
  }

  /** Upsert one listing into the mid-scan mirror bag */
  function pushLiveItem(meta, done) {
    if (!meta || !meta.id) {
      if (done) done(0);
      return;
    }
    try {
      chrome.storage.local.get([LIVE_ITEMS_KEY], function (data) {
        if (chrome.runtime.lastError) {
          if (done) done(0);
          return;
        }
        var items = (data && data[LIVE_ITEMS_KEY]) || [];
        if (!Array.isArray(items)) items = [];
        var id = String(meta.id).replace(/\D/g, '');
        var idx = -1;
        for (var i = 0; i < items.length; i++) {
          if (String(itemKey(items[i])).replace(/\D/g, '') === id) {
            idx = i;
            break;
          }
        }
        var row =
          idx >= 0 && items[idx] && typeof items[idx] === 'object'
            ? items[idx]
            : { itemNumber: id };
        if (meta.title) row.title = meta.title;
        if (meta.image) row.image = meta.image;
        if (meta.price) row.price = meta.price;
        if (!row.itemNumber) row.itemNumber = id;
        if (idx >= 0) items[idx] = row;
        else items.push(row);
        liveItemCount = items.length;
        chrome.storage.local.set({ [LIVE_ITEMS_KEY]: items }, function () {
          void chrome.runtime.lastError;
          if (done) done(items.length);
        });
      });
    } catch (err) {
      if (done) done(0);
    }
  }

  /** When vendor finally dumps the full bag, merge it into the live mirror */
  function mergeVendorItemsIntoLive(vendorItems, done) {
    if (!Array.isArray(vendorItems) || !vendorItems.length) {
      if (done) done(0);
      return;
    }
    try {
      chrome.storage.local.get([LIVE_ITEMS_KEY], function (data) {
        if (chrome.runtime.lastError) {
          if (done) done(0);
          return;
        }
        var live = (data && data[LIVE_ITEMS_KEY]) || [];
        if (!Array.isArray(live)) live = [];
        var byId = Object.create(null);
        live.forEach(function (it, i) {
          var id = String(itemKey(it)).replace(/\D/g, '');
          if (id) byId[id] = i;
        });
        vendorItems.forEach(function (it) {
          if (!it) return;
          var id = String(itemKey(it)).replace(/\D/g, '');
          if (!id) {
            live.push(it);
            return;
          }
          if (byId[id] == null) {
            byId[id] = live.length;
            live.push(it);
          } else {
            var merged = {};
            var cur = live[byId[id]] || {};
            Object.keys(cur).forEach(function (k) {
              merged[k] = cur[k];
            });
            Object.keys(it).forEach(function (k) {
              merged[k] = it[k];
            });
            live[byId[id]] = merged;
          }
        });
        liveItemCount = live.length;
        chrome.storage.local.set({ [LIVE_ITEMS_KEY]: live }, function () {
          void chrome.runtime.lastError;
          if (done) done(live.length);
        });
      });
    } catch (err) {
      if (done) done(0);
    }
  }

  /** Storage holds the untruncated title; the grid card often clips it */
  function storedTitleForItemId(itemId, cb) {
    var id = String(itemId || '').replace(/\D/g, '');
    if (!id) {
      cb('');
      return;
    }
    try {
      chrome.storage.local.get([ITEMS_KEY, LIVE_ITEMS_KEY], function (data) {
        if (chrome.runtime.lastError) {
          cb('');
          return;
        }
        var bags = [(data && data[LIVE_ITEMS_KEY]) || [], (data && data[ITEMS_KEY]) || []];
        for (var b = 0; b < bags.length; b++) {
          var items = bags[b];
          if (!Array.isArray(items)) continue;
          for (var i = 0; i < items.length; i++) {
            if (String(itemKey(items[i])).replace(/\D/g, '') === id) {
              cb(itemTitle(items[i]));
              return;
            }
          }
        }
        cb('');
      });
    } catch (err) {
      cb('');
    }
  }

  /** Name the listing the moment its purchase-history tab opens */
  function announceItem(itemId) {
    var meta = cardMetaForItemId(itemId);
    storedTitleForItemId(itemId, function (stored) {
      if (stored && stored.length >= (meta.title || '').length) meta.title = stored;
      pushLiveItem(meta, function (count) {
        if (meta.title) toastGrabbed(meta.title, count, meta.image);
      });
    });
  }

  /** Arm live-mirror + open Scanner Results (real extension id only). */
  function armLiveMirrorAndOpen() {
    function finishArm(thenOpen) {
      try {
        chrome.storage.local.set({ [LIVE_MIRROR_KEY]: true }, function () {
          void chrome.runtime.lastError;
          if (thenOpen) thenOpen();
        });
      } catch (err) {
        if (thenOpen) thenOpen();
      }
    }

    function openResults() {
      try {
        chrome.runtime.sendMessage(
          { type: 'overlay-open-scanner-results', live: true },
          function () {
            void chrome.runtime.lastError;
          }
        );
      } catch (err) { /* ignore */ }
    }

    try {
      chrome.storage.local.get([ITEMS_KEY, LIVE_ITEMS_KEY], function (data) {
        var vendor = (data && data[ITEMS_KEY]) || [];
        var live = (data && data[LIVE_ITEMS_KEY]) || [];
        var needsMerge =
          Array.isArray(vendor) &&
          vendor.length &&
          (!Array.isArray(live) || live.length < vendor.length);
        if (needsMerge) {
          mergeVendorItemsIntoLive(vendor, function () {
            finishArm(openResults);
          });
          return;
        }
        finishArm(openResults);
      });
    } catch (err) {
      finishArm(openResults);
    }
  }

  var seenItemPrints = Object.create(null);

  function onRunning(items) {
    var count = Array.isArray(items) ? items.length : 0;
    var phase = phaseFromDom(count);

    /* Status toast stays on the main slot */
    upsertToast('overlay-esi-toast-main', {
      loading: true,
      title: 'Competitor scan live',
      text: phase,
    });
    lastPhase = phase;

    /* Second toast: Grabbed … from storage items */
    var grabbed = '';
    var grabbedThumb = '';
    if (Array.isArray(items)) {
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        if (!it) continue;
        var id = itemKey(it) || String(i);
        var title = itemTitle(it);
        var print = soldFingerprint(it) + '::' + title;
        if (seenItemPrints[id] === print) continue;
        var isNew = seenItemPrints[id] === undefined;
        seenItemPrints[id] = print;
        if (title && (isNew || count > lastCount)) {
          grabbed = title;
          grabbedThumb = String(it.image || it.imageUrl || it.img || '').trim();
        }
      }
    }

    /*
     * Only announce from storage here when the vendor finally dumps items.
     * Per-listing Grabbed toasts are driven by the purchase-history hop.
     */
    if (grabbed) toastGrabbed(grabbed, count, grabbedThumb);
    if (count > 0) mergeVendorItemsIntoLive(items);

    if (count > 0) {
      upsertToast('overlay-esi-toast-count', {
        loading: true,
        title: formatCount(count) + ' listings',
        text: 'Building sold history + dates as pages finish',
      });
    }
    lastCount = count;
  }

  function onComplete(items) {
    var report = buildReport(items);
    upsertToast('overlay-esi-toast-main', {
      loading: false,
      done: true,
      title: 'Scan complete',
      text: formatCount(report.listings) + ' listings analyzed for ' + report.seller,
    });
    var countToast = document.getElementById('overlay-esi-toast-count');
    if (countToast) countToast.classList.add('is-out');
    notifyComplete(report);
    showReport(report);
    clearToastsSoon();
    lastPhase = '';
    lastCount = report.listings;
  }

  function readState(cb) {
    try {
      chrome.storage.local.get([RUN_KEY, ITEMS_KEY], function (data) {
        if (chrome.runtime.lastError) {
          cb(false, []);
          return;
        }
        var running = !!(data && data[RUN_KEY]);
        var items = (data && data[ITEMS_KEY]) || [];
        if (!Array.isArray(items)) items = [];
        cb(running, items);
      });
    } catch (err) {
      cb(false, []);
    }
  }

  function clearToastsNow() {
    var host = document.getElementById(TOAST_HOST_ID);
    if (host) host.innerHTML = '';
  }

  function tick(running, items) {
    if (!armed) return;

    var count = items.length;
    if (running && !wasRunning) {
      wasRunning = true;
      scanStartedAt = Date.now();
      lastCount = count;
      lastPhase = '';
      upsertToast('overlay-esi-toast-main', {
        loading: true,
        title: 'Competitor scan started',
        text: 'Extracting titles and walking pages…',
      });
    }

    if (running) {
      onRunning(items);
    }

    if (!running && wasRunning) {
      wasRunning = false;
      armed = false;
      lastPulledKey = '';
      seenItemPrints = Object.create(null);
      try {
        chrome.storage.local.set({ [LIVE_MIRROR_KEY]: false }, function () {
          void chrome.runtime.lastError;
        });
      } catch (err) { /* ignore */ }
      /* Full report modal belongs on the store/search tab, not every /itm/ hop */
      if (/\/itm\//i.test(location.pathname)) {
        upsertToast('overlay-esi-toast-main', {
          loading: false,
          done: true,
          title: 'Scan complete',
          text: formatCount(items.length) + ' listings analyzed',
        });
        var grab = document.getElementById('overlay-esi-toast-grabbed');
        if (grab) grab.classList.add('is-out');
        var countToast = document.getElementById('overlay-esi-toast-count');
        if (countToast) countToast.classList.add('is-out');
        clearToastsSoon();
      } else {
        onComplete(items);
      }
    }
  }

  function boot() {
    document.documentElement.classList.add('overlay-extract-scan-intel');
    clearToastsNow();
    closeReport();

    /* Sync counts quietly — do NOT show toasts from a stale run flag */
    readState(function (running, items) {
      wasRunning = false;
      armed = false;
      lastCount = items.length;
    });

    try {
      chrome.storage.onChanged.addListener(function (changes, area) {
        if (area !== 'local') return;
        if (!armed) return;
        if (!changes[RUN_KEY] && !changes[ITEMS_KEY]) return;
        readState(tick);
      });
    } catch (err) { /* ignore */ }

    /*
     * The background watcher tells us the moment a purchase-history tab opens
     * for a given item, which is the safe point to name the listing.
     */
    try {
      chrome.runtime.onMessage.addListener(function (msg) {
        if (!msg || msg.type !== 'overlay-scan-item-open') return;
        /* Toast only — never flip the run-state machine from a tab event */
        announceItem(msg.itemId);
      });
    } catch (err) { /* ignore */ }

    window.setInterval(function () {
      if (!armed || !wasRunning) return;
      readState(tick);
    }, 1200);

    /* Bubble phase only — never capture, never block vendor Extract / Filter Titles */
    document.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;

      /* Filter Titles → arm live mirror + open Scanner Results */
      var filterBtn = t.closest('.btn-show-all-titles');
      if (filterBtn) {
        armLiveMirrorAndOpen();
        return;
      }

      var btn = t.closest('.btn-extract-all');
      if (!btn) return;
      armed = true;
      wasRunning = false;
      scanStartedAt = Date.now();
      lastPhase = '';
      lastPulledKey = '';
      seenItemPrints = Object.create(null);
      clearLiveItems();
      try {
        chrome.storage.local.set({ [LIVE_MIRROR_KEY]: true }, function () {
          void chrome.runtime.lastError;
        });
      } catch (err) { /* ignore */ }
      upsertToast('overlay-esi-toast-main', {
        loading: true,
        title: 'Competitor scan started',
        text: 'Extracting titles and walking pages…',
      });
      window.setTimeout(function () {
        readState(tick);
      }, 200);
    });

    document.addEventListener(
      'keydown',
      function (e) {
        if (e.key === 'Escape' && document.getElementById(MODAL_ID)) {
          closeReport();
        }
      },
      true
    );
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
