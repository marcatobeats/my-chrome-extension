/**
 * Amazon listing chrome — style + one gentle wrap. Never peel labels/inputs apart.
 */
(function () {
  'use strict';

  if (globalThis.__overlayAmazonListChrome) return;
  globalThis.__overlayAmazonListChrome = true;

  var MARKER =
    '.styled-table, #clean-title-button, #snipe-listing-button, .list-button, .create-title-v4, .imagesContainer';

  function looksLikeListChrome() {
    return !!document.querySelector(MARKER);
  }

  function isAmazonNative(el) {
    if (!el || el.nodeType !== 1) return false;
    if (
      el.matches(
        '#dp, #ppd, #navbar, #nav-belt, #nav-main, #nav-subnav, #navFooter, #rhf, #a-page, header, nav, #skipLink'
      )
    ) {
      return true;
    }
    var id = el.id || '';
    return /^(dp|ppd|navbar|nav-|rhf|gateway|navFooter|a-page)/i.test(id);
  }

  function isToolChunk(el) {
    if (!el) return false;
    if (el.nodeType === 3) {
      var t = String(el.textContent || '').replace(/\s+/g, ' ').trim();
      return (
        !!t &&
        (/^\d+\s*\/\s*\d+$/.test(t) ||
          /sell it for|similar item|promoted listing|percentage/i.test(t))
      );
    }
    if (el.nodeType !== 1) return false;
    if (el.classList && el.classList.contains('overlay-alc-dock')) return false;
    if (isAmazonNative(el)) return false;
    if (el.matches(MARKER)) return true;
    if (el.matches('textarea, input, button, label, br, hr, table, select, img')) return true;
    if (el.querySelector && el.querySelector(MARKER)) return true;
    if (
      el.querySelector &&
      el.querySelector(
        'button.list-button, .create-title-v4, #clean-title-button, #snipe-listing-button, textarea'
      )
    ) {
      return true;
    }
    var text = String(el.textContent || '')
      .replace(/\s+/g, ' ')
      .trim();
    if (text.length < 100 && /sell it for|similar item|promoted|^\d+\s*\/\s*\d+$/i.test(text)) {
      return true;
    }
    return false;
  }

  /** Undo any previous dock / field wrappers — put real nodes back, intact. */
  function dissolveDock() {
    var dock = document.querySelector('.overlay-alc-dock');
    if (!dock || !dock.parentNode) return;

    var host = dock.parentNode;
    var stash = document.createDocumentFragment();

    /* Prefer the body contents; fall back to everything except chrome chrome */
    var body = dock.querySelector('.overlay-alc-body');
    var source = body || dock;
    Array.prototype.slice.call(source.childNodes).forEach(function (n) {
      if (n.nodeType === 1 && n.matches && n.matches('.overlay-alc-head')) return;
      stash.appendChild(n);
    });

    /* Unwrap leftover field shells from older builds */
    host.insertBefore(stash, dock);
    host.removeChild(dock);

    document.querySelectorAll('.overlay-alc-field, .overlay-alc-toolbar, .overlay-alc-meta').forEach(function (shell) {
      var parent = shell.parentNode;
      if (!parent) return;
      while (shell.firstChild) parent.insertBefore(shell.firstChild, shell);
      parent.removeChild(shell);
    });
  }

  function wrapOnce() {
    if (document.querySelector('.overlay-alc-dock')) return true;

    var markers = Array.prototype.slice.call(document.querySelectorAll(MARKER));
    if (!markers.length) return false;

    var parent = markers[0].parentNode;
    if (!parent || isAmazonNative(parent)) return false;

    var children = Array.prototype.slice.call(parent.childNodes);
    var firstIdx = -1;
    var lastIdx = -1;
    children.forEach(function (child, idx) {
      if (isToolChunk(child)) {
        if (firstIdx < 0) firstIdx = idx;
        lastIdx = idx;
      }
    });
    if (firstIdx < 0) return false;

    /* Take a contiguous range — keep every node between first and last tool chunk
       so labels stay glued to their inputs in original order. */
    var slice = children.slice(firstIdx, lastIdx + 1).filter(function (n) {
      if (n.nodeType === 1 && isAmazonNative(n)) return false;
      return true;
    });
    if (!slice.length) return false;

    var dock = document.createElement('div');
    dock.className = 'overlay-alc-dock';
    var panel = document.createElement('div');
    panel.className = 'overlay-alc-panel';
    var head = document.createElement('div');
    head.className = 'overlay-alc-head';
    head.textContent = 'Listing tools';
    var body = document.createElement('div');
    body.className = 'overlay-alc-body';
    panel.appendChild(head);
    panel.appendChild(body);
    dock.appendChild(panel);

    parent.insertBefore(dock, slice[0]);
    slice.forEach(function (n) {
      body.appendChild(n);
    });
    return true;
  }

  /** Only pull whole trailing siblings into the dock — never individual fields. */
  function absorbTrailingSiblings() {
    var dock = document.querySelector('.overlay-alc-dock');
    var body = dock && dock.querySelector('.overlay-alc-body');
    if (!dock || !body) return;

    var node = dock.nextSibling;
    var guard = 0;
    while (node && guard < 60) {
      guard += 1;
      var next = node.nextSibling;
      if (node.nodeType === 1 && isAmazonNative(node)) break;
      if (!isToolChunk(node)) {
        if (node.nodeType === 3 && !String(node.textContent || '').trim()) {
          node = next;
          continue;
        }
        break;
      }
      body.appendChild(node);
      node = next;
    }
  }

  var didDissolve = false;

  function boot() {
    if (!looksLikeListChrome()) return;
    document.body.classList.add('overlay-amazon-list-chrome');

    if (!didDissolve && document.querySelector('.overlay-alc-dock')) {
      /* Rebuild once cleanly — old scoops left labels without inputs */
      dissolveDock();
      didDissolve = true;
    }

    if (!document.querySelector('.overlay-alc-dock')) {
      wrapOnce();
    }
    absorbTrailingSiblings();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      window.setTimeout(boot, 350);
    });
  } else {
    window.setTimeout(boot, 350);
  }

  [1000, 2200, 4000].forEach(function (ms) {
    window.setTimeout(boot, ms);
  });

  try {
    var scheduled = false;
    var mo = new MutationObserver(function () {
      if (scheduled) return;
      scheduled = true;
      window.setTimeout(function () {
        scheduled = false;
        if (looksLikeListChrome()) boot();
      }, 180);
    });
    mo.observe(document.documentElement, { childList: true, subtree: true });
    window.setTimeout(function () {
      try {
        mo.disconnect();
      } catch (err) {}
    }, 12000);
  } catch (err) {}
})();
