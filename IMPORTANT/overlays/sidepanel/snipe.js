/**
 * Side panel: eBay listing context for the Amazon tab that Scanner Results opened.
 * Splash spinner while Amazon opens / product price loads, then fade-in + count-up.
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'overlaySrAmazonSnipe';
  var root = document.getElementById('snipe-root');
  var lastFingerprint = '';
  var countAnimToken = 0;

  function el(tag, className) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    return node;
  }

  function parseMoney(text) {
    var raw = String(text || '').replace(/,/g, '');
    var m = raw.match(/(\d+(?:\.\d{1,2})?)/);
    if (!m) return null;
    var n = parseFloat(m[1]);
    return isFinite(n) ? n : null;
  }

  function formatMoney(n) {
    if (n == null || !isFinite(n)) return '—';
    var sign = n < 0 ? '-' : '';
    return sign + '$' + Math.abs(n).toFixed(2);
  }

  function spinnerSvg(size) {
    var s = size || 22;
    var wrap = el('span', 'snipe-spinner');
    wrap.setAttribute('aria-hidden', 'true');
    wrap.innerHTML =
      '<svg viewBox="0 0 24 24" width="' +
      s +
      '" height="' +
      s +
      '" focusable="false">' +
      '<circle class="snipe-spinner-track" cx="12" cy="12" r="9" fill="none" stroke-width="2.5"/>' +
      '<circle class="snipe-spinner-arc" cx="12" cy="12" r="9" fill="none" stroke-width="2.5" ' +
      'stroke-linecap="round" stroke-dasharray="40 20"/>' +
      '</svg>';
    return wrap;
  }

  function renderSplash(title, subtitle) {
    root.innerHTML = '';
    var wrap = el('div', 'snipe-splash');
    wrap.appendChild(spinnerSvg(36));
    var t = el('div', 'snipe-splash-title');
    t.textContent = title || 'Loading…';
    wrap.appendChild(t);
    if (subtitle) {
      var s = el('p', 'snipe-splash-text');
      s.textContent = subtitle;
      wrap.appendChild(s);
    }
    root.appendChild(wrap);
  }

  function renderEmpty() {
    root.innerHTML = '';
    var wrap = el('div', 'snipe-empty');
    var title = el('div', 'snipe-empty-title');
    title.textContent = 'No listing selected';
    var text = el('p', 'snipe-empty-text');
    text.textContent = 'Click a card in Scanner results to load its eBay context here.';
    wrap.appendChild(title);
    wrap.appendChild(text);
    root.appendChild(wrap);
  }

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  function countUpMoney(node, target, durationMs, token) {
    if (!node || target == null || !isFinite(target)) {
      if (node) node.textContent = formatMoney(target);
      return;
    }
    var start = performance.now();
    var from = 0;
    function frame(now) {
      if (token !== countAnimToken) return;
      var p = Math.min(1, (now - start) / durationMs);
      var v = from + (target - from) * easeOutCubic(p);
      node.textContent = formatMoney(v);
      if (p < 1) requestAnimationFrame(frame);
      else node.textContent = formatMoney(target);
    }
    requestAnimationFrame(frame);
  }

  function countUpPct(node, target, durationMs, token) {
    if (!node || target == null || !isFinite(target)) return;
    var start = performance.now();
    function frame(now) {
      if (token !== countAnimToken) return;
      var p = Math.min(1, (now - start) / durationMs);
      var v = target * easeOutCubic(p);
      node.textContent = (v >= 0 ? '+' : '') + v.toFixed(0) + '%';
      if (p < 1) requestAnimationFrame(frame);
      else node.textContent = (target >= 0 ? '+' : '') + target.toFixed(0) + '%';
    }
    requestAnimationFrame(frame);
  }

  function renderHistory(rows) {
    var filtered = (rows || []).filter(function (r) {
      var days = parseInt(String(r.days || '').replace(/[^\d]/g, ''), 10);
      return days !== 60 && days !== 90;
    });
    if (!filtered.length) return el('div');

    var wrap = el('div', 'snipe-history');
    var label = el('div', 'snipe-history-label');
    label.textContent = 'Sold history';
    wrap.appendChild(label);

    var table = document.createElement('table');
    var thead = document.createElement('thead');
    var headRow = document.createElement('tr');
    ['Last X days', 'Total sold'].forEach(function (h) {
      var th = document.createElement('th');
      th.textContent = h;
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);
    table.appendChild(thead);

    var tbody = document.createElement('tbody');
    filtered.forEach(function (r) {
      var tr = document.createElement('tr');
      var d = document.createElement('td');
      d.textContent = r.days;
      var s = document.createElement('td');
      s.textContent = r.sold;
      tr.appendChild(d);
      tr.appendChild(s);
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    return wrap;
  }

  function renderCompare(payload, animate) {
    var ebayAmount = parseMoney(payload.price);
    var amazonAmount =
      payload.amazonPrice != null && isFinite(payload.amazonPrice)
        ? payload.amazonPrice
        : null;
    var loading = payload.amazonStatus === 'loading';
    var ready = !loading && ebayAmount != null && amazonAmount != null;
    var token = countAnimToken;

    var wrap = el('div', 'snipe-compare');
    if (animate) wrap.classList.add('snipe-fade-in');

    var head = el('div', 'snipe-compare-head');
    head.textContent = 'Price compare';
    wrap.appendChild(head);

    var stack = el('div', 'snipe-compare-stack');

    var ebayRow = el('div', 'snipe-compare-row snipe-compare-ebay');
    var ebayLbl = el('div', 'snipe-compare-label');
    ebayLbl.textContent = 'eBay sell';
    var ebayVal = el('div', 'snipe-compare-value');
    ebayVal.textContent = animate && ebayAmount != null ? formatMoney(0) : payload.price || formatMoney(ebayAmount);
    ebayRow.appendChild(ebayLbl);
    ebayRow.appendChild(ebayVal);
    stack.appendChild(ebayRow);

    var amzRow = el('div', 'snipe-compare-row snipe-compare-amazon');
    var amzLbl = el('div', 'snipe-compare-label');
    amzLbl.textContent = 'Amazon buy';
    var amzVal = el('div', 'snipe-compare-value');
    if (loading) {
      amzVal.classList.add('is-pending');
      amzVal.appendChild(spinnerSvg(18));
      var amzWait = el('span');
      amzWait.textContent = 'Reading price…';
      amzVal.appendChild(amzWait);
    } else if (amazonAmount != null) {
      amzVal.textContent = animate ? formatMoney(0) : payload.amazonPriceText || formatMoney(amazonAmount);
    } else {
      amzVal.textContent = 'Open a product';
      amzVal.classList.add('is-pending');
    }
    amzRow.appendChild(amzLbl);
    amzRow.appendChild(amzVal);
    stack.appendChild(amzRow);

    wrap.appendChild(stack);

    var profitSlot = el('div', 'snipe-profit-slot');
    var profitVal = null;
    var profitPct = null;
    var profitTarget = null;
    var pctTarget = null;

    if (loading) {
      var wait = el('div', 'snipe-profit snipe-profit-waiting');
      wait.appendChild(spinnerSvg(22));
      var waitText = el('div', 'snipe-profit-waiting-text');
      waitText.textContent = 'Calculating spread…';
      wait.appendChild(waitText);
      profitSlot.appendChild(wait);
    } else if (ready) {
      profitTarget = ebayAmount - amazonAmount;
      pctTarget = amazonAmount > 0 ? (profitTarget / amazonAmount) * 100 : 0;
      var tone = profitTarget > 0 ? 'is-strong' : profitTarget === 0 ? 'is-thin' : 'is-loss';

      var profitBlock = el('div', 'snipe-profit-block ' + tone);
      var profitLbl = el('div', 'snipe-profit-label');
      profitLbl.textContent = profitTarget >= 0 ? 'Raw profit' : 'Loss';
      var profitRight = el('div', 'snipe-profit-right');
      profitVal = el('div', 'snipe-profit-value');
      profitVal.textContent = animate ? formatMoney(0) : formatMoney(profitTarget);
      profitPct = el('div', 'snipe-profit-pct');
      profitPct.textContent = animate ? '+0%' : (pctTarget >= 0 ? '+' : '') + pctTarget.toFixed(0) + '%';
      profitRight.appendChild(profitVal);
      profitRight.appendChild(profitPct);
      profitBlock.appendChild(profitLbl);
      profitBlock.appendChild(profitRight);
      profitSlot.appendChild(profitBlock);

      var hint = el('div', 'snipe-profit-hint');
      hint.textContent = 'Before fees & shipping';
      profitSlot.appendChild(hint);
    } else {
      var tip = el('div', 'snipe-profit-hint snipe-profit-hint-idle');
      tip.textContent = 'Open a product page to read its buy price.';
      profitSlot.appendChild(tip);
    }

    wrap.appendChild(profitSlot);

    var fees = el('details', 'snipe-fees');
    var sum = el('summary', 'snipe-fees-summary');
    sum.textContent = 'Fees & options';
    fees.appendChild(sum);
    var feesBody = el('div', 'snipe-fees-body');
    feesBody.textContent =
      'Coming soon: eBay fees, shipping, and custom cost so profit is take-home.';
    fees.appendChild(feesBody);
    wrap.appendChild(fees);

    if (animate) {
      window.setTimeout(function () {
        if (token !== countAnimToken) return;
        if (ebayAmount != null) countUpMoney(ebayVal, ebayAmount, 700, token);
        if (amazonAmount != null && !loading) countUpMoney(amzVal, amazonAmount, 750, token);
        if (profitVal && profitTarget != null) countUpMoney(profitVal, profitTarget, 800, token);
        if (profitPct && pctTarget != null) countUpPct(profitPct, pctTarget, 800, token);
      }, 40);
    }

    return wrap;
  }

  function render(payload) {
    if (!payload || !payload.title) {
      lastFingerprint = '';
      renderEmpty();
      return;
    }

    var status = payload.amazonStatus || 'idle';

    if (status === 'booting') {
      lastFingerprint = 'boot:' + (payload.itemNumber || payload.title);
      renderSplash('Opening Amazon…', 'Loading search results for this listing.');
      return;
    }

    if (status === 'loading') {
      lastFingerprint = 'load:' + (payload.amazonAsin || '') + ':' + (payload.amazonLoadGen || '');
      renderSplash('Reading product…', 'Pulling Amazon buy price and calculating spread.');
      return;
    }

    var fingerprint =
      status +
      '|' +
      (payload.itemNumber || '') +
      '|' +
      (payload.amazonPrice != null ? payload.amazonPrice : '') +
      '|' +
      (payload.amazonAsin || '');
    var shouldAnimate = fingerprint !== lastFingerprint;
    lastFingerprint = fingerprint;
    if (shouldAnimate) countAnimToken += 1;

    root.innerHTML = '';
    var card = el('article', 'snipe-card' + (shouldAnimate ? ' snipe-fade-in' : ''));

    var media = el('div', 'snipe-media');
    if (payload.imgSrc) {
      var img = document.createElement('img');
      img.src = payload.imgSrc;
      img.alt = '';
      img.referrerPolicy = 'no-referrer';
      media.appendChild(img);
    }
    if (payload.soldLabel) {
      var badge = el('div', 'snipe-badge');
      badge.textContent = payload.soldLabel;
      media.appendChild(badge);
    }
    card.appendChild(media);

    var body = el('div', 'snipe-body');

    var identity = el('div', 'snipe-identity');
    var title = el('h1', 'snipe-title');
    title.textContent = payload.title;
    identity.appendChild(title);

    if (payload.seller) {
      var seller = el('div', 'snipe-seller');
      var dot = el('span', 'snipe-seller-dot');
      var name = el('span');
      name.textContent = payload.seller;
      seller.appendChild(dot);
      seller.appendChild(name);
      identity.appendChild(seller);
    }
    body.appendChild(identity);

    body.appendChild(renderCompare(payload, shouldAnimate));

    if (payload.soldRows && payload.soldRows.length) {
      body.appendChild(renderHistory(payload.soldRows));
    }

    var actions = el('div', 'snipe-actions');
    if (payload.ebayHref) {
      var ebay = el('a', 'snipe-btn');
      ebay.href = payload.ebayHref;
      ebay.target = '_blank';
      ebay.rel = 'noopener';
      ebay.textContent = 'Open eBay listing';
      actions.appendChild(ebay);
    }
    if (payload.itemNumber) {
      var copy = el('button', 'snipe-btn snipe-btn-ghost');
      copy.type = 'button';
      copy.textContent = 'Copy item number';
      copy.addEventListener('click', function () {
        try {
          navigator.clipboard.writeText(String(payload.itemNumber));
          copy.textContent = 'Copied';
          window.setTimeout(function () {
            copy.textContent = 'Copy item number';
          }, 1200);
        } catch (err) {}
      });
      actions.appendChild(copy);
    }

    var keepWrap = el('div', 'snipe-keep-wrap');
    var keepHint = el('p', 'snipe-keep-hint');
    keepHint.textContent =
      'Scanner snipes close ~30s after you leave the tab (unless kept or pinned).';
    var keep = el('button', 'snipe-btn snipe-btn-ghost');
    keep.type = 'button';
    keep.textContent = 'Keep this Amazon tab open';
    keep.title = 'Stops the 30s idle auto-close for this tab';
    keep.addEventListener('click', function () {
      try {
        chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
          var tab = tabs && tabs[0];
          if (!tab || tab.id == null) return;
          chrome.runtime.sendMessage(
            { type: 'overlay-amazon-keep-tab', tabId: tab.id, keep: true },
            function () {
              void chrome.runtime.lastError;
              keep.textContent = 'Kept open';
              keep.disabled = true;
              keepHint.textContent = 'This tab will stay open until you close it.';
            }
          );
        });
      } catch (err) {}
    });
    keepWrap.appendChild(keepHint);
    keepWrap.appendChild(keep);
    actions.appendChild(keepWrap);

    try {
      chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
        var tab = tabs && tabs[0];
        if (!tab || tab.id == null) return;
        chrome.runtime.sendMessage(
          { type: 'overlay-amazon-is-kept', tabId: tab.id },
          function (res) {
            if (chrome.runtime.lastError || !res) return;
            if (res.kept) {
              keep.textContent = 'Kept open';
              keep.disabled = true;
              keepHint.textContent = 'This tab will stay open until you close it.';
            } else if (!res.ephemeral) {
              keepHint.textContent =
                'Idle auto-close is off for this tab (not a Scanner snipe).';
            }
          }
        );
      });
    } catch (err) {}

    if (actions.childNodes.length) body.appendChild(actions);

    card.appendChild(body);
    root.appendChild(card);
  }

  function load() {
    try {
      chrome.storage.local.get(STORAGE_KEY, function (data) {
        if (chrome.runtime && chrome.runtime.lastError) {
          renderEmpty();
          return;
        }
        render(data && data[STORAGE_KEY]);
      });
    } catch (err) {
      renderEmpty();
    }
  }

  try {
    chrome.storage.onChanged.addListener(function (changes, area) {
      if (area === 'local' && changes[STORAGE_KEY]) {
        render(changes[STORAGE_KEY].newValue);
      }
    });
  } catch (err) {}

  load();
})();
