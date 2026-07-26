/**
 * Store legacy jump — on eBay /str/ store pages, adds a pill next to the store
 * search box (the same control you'd spacebar → enter on) that opens the seller's
 * classic /sch storefront.
 */
(function () {
  'use strict';

  if (globalThis.__ecomStoreLegacyJump) return;
  globalThis.__ecomStoreLegacyJump = true;

  var BTN_ID = 'ecom-store-legacy-jump';
  var WRAP_CLASS = 'ecom-slj-wrap';

  function isStorePage() {
    return /\/str\/[^/?#]+/i.test(location.pathname);
  }

  function slugFromPath() {
    var m = location.pathname.match(/\/str\/([^/?#]+)/i);
    return m ? decodeURIComponent(m[1]) : '';
  }

  /** Pull _ssn + store_name off any legacy link eBay already renders on the page. */
  function identityFromPage() {
    var link = document.querySelector('a[href*="_ssn="]');
    if (link) {
      try {
        var u = new URL(link.href, location.href);
        var ssn = u.searchParams.get('_ssn');
        var store = u.searchParams.get('store_name');
        if (ssn) {
          return { ssn: ssn, store: store || ssn };
        }
      } catch (_) {}
    }
    return null;
  }

  function buildLegacyUrl() {
    var id = identityFromPage();
    var slug = slugFromPath();
    var ssn = (id && id.ssn) || slug;
    var store = (id && id.store) || slug;
    if (!ssn) return '';
    var q =
      '_dkr=1&iconV2Request=true&_blrs=recall_filtering' +
      '&_ssn=' +
      encodeURIComponent(ssn) +
      '&store_name=' +
      encodeURIComponent(store) +
      '&_oac=1&_nkw=';
    return location.origin + '/sch/i.html?' + q;
  }

  /** Prefer sticky store search; fall back to first visible .str-search row. */
  function findSearchMount() {
    var sticky = document.querySelector('#search-sticky');
    if (sticky && sticky.offsetParent !== null) {
      return sticky.closest('.str-search') || sticky.parentElement;
    }
    var inputs = document.querySelectorAll('input.str-search__input, input[name="_bkw"]');
    for (var i = 0; i < inputs.length; i++) {
      var inp = inputs[i];
      if (inp.offsetParent === null) continue;
      return inp.closest('.str-search') || inp.parentElement;
    }
    return null;
  }

  function ensureButton() {
    if (!isStorePage()) {
      var stale = document.getElementById(BTN_ID);
      if (stale) {
        var wrapStale = stale.closest('.' + WRAP_CLASS);
        if (wrapStale) wrapStale.remove();
        else stale.remove();
      }
      return;
    }

    var url = buildLegacyUrl();
    if (!url) return;

    var mount = findSearchMount();
    var btn = document.getElementById(BTN_ID);

    if (!btn) {
      btn = document.createElement('a');
      btn.id = BTN_ID;
      btn.setAttribute('role', 'button');
      btn.title = 'Open this seller\u2019s classic search storefront';
      btn.innerHTML =
        '<svg class="ecom-slj-icon" viewBox="0 0 24 24" width="15" height="15" ' +
        'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" ' +
        'stroke-linejoin="round" aria-hidden="true">' +
        '<circle cx="11" cy="11" r="7"></circle>' +
        '<line x1="21" y1="21" x2="16.65" y2="16.65"></line>' +
        '</svg>' +
        '<span class="ecom-slj-label">Legacy storefront</span>';
    }

    if (btn.getAttribute('href') !== url) {
      btn.setAttribute('href', url);
    }

    if (!mount) {
      if (!btn.isConnected) {
        (document.body || document.documentElement).appendChild(btn);
        btn.classList.add('ecom-slj-fallback');
      }
      return;
    }

    btn.classList.remove('ecom-slj-fallback');
    var row =
      mount.closest('.str-search') ||
      mount.closest('[class*="str-search"]') ||
      mount.parentElement ||
      mount;
    var wrap = btn.closest('.' + WRAP_CLASS);
    if (!wrap) {
      wrap = document.createElement('span');
      wrap.className = WRAP_CLASS;
      wrap.appendChild(btn);
    }
    if (wrap.parentElement !== row) {
      row.appendChild(wrap);
    }
  }

  function watchForSpaNav() {
    var lastPath = location.pathname;
    setInterval(function () {
      if (location.pathname !== lastPath) {
        lastPath = location.pathname;
        ensureButton();
      }
    }, 800);
  }

  function start() {
    ensureButton();
    var obs = new MutationObserver(function () {
      ensureButton();
    });
    obs.observe(document.documentElement, { childList: true, subtree: true });
    watchForSpaNav();
  }

  if (document.body) {
    start();
  } else {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  }
})();
