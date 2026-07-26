/**
 * Full-page splash spinner for tool page handoffs.
 * Exposes: window.__overlayPageSplash.show / .hide
 */
(function () {
  'use strict';

  var ROOT_ID = 'overlay-page-splash';
  var hideTimer = null;

  function ensure() {
    var root = document.getElementById(ROOT_ID);
    if (root) return root;

    root = document.createElement('div');
    root.id = ROOT_ID;
    root.className = 'overlay-page-splash';
    root.setAttribute('role', 'status');
    root.setAttribute('aria-live', 'polite');
    root.innerHTML =
      '<span class="overlay-page-splash-spinner" aria-hidden="true">' +
      '<svg viewBox="0 0 24 24" width="36" height="36" focusable="false">' +
      '<circle class="overlay-page-splash-track" cx="12" cy="12" r="9" fill="none" stroke-width="2.5"/>' +
      '<circle class="overlay-page-splash-arc" cx="12" cy="12" r="9" fill="none" stroke-width="2.5" ' +
      'stroke-linecap="round" stroke-dasharray="40 20"/>' +
      '</svg></span>' +
      '<div class="overlay-page-splash-title"></div>' +
      '<p class="overlay-page-splash-text"></p>';

    var host = document.documentElement || document.body;
    if (document.body) host = document.body;
    host.appendChild(root);
    return root;
  }

  function show(title, text) {
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }
    var root = ensure();
    root.classList.remove('is-out');
    var t = root.querySelector('.overlay-page-splash-title');
    var s = root.querySelector('.overlay-page-splash-text');
    if (t) t.textContent = title || 'Loading…';
    if (s) {
      s.textContent = text || '';
      s.hidden = !text;
    }
    return root;
  }

  function hide(delayMs) {
    var root = document.getElementById(ROOT_ID);
    if (!root) return;
    var wait = typeof delayMs === 'number' ? delayMs : 0;
    if (hideTimer) clearTimeout(hideTimer);
    hideTimer = setTimeout(function () {
      root.classList.add('is-out');
      setTimeout(function () {
        if (root.parentNode) root.parentNode.removeChild(root);
      }, 380);
      hideTimer = null;
    }, wait);
  }

  window.__overlayPageSplash = {
    show: show,
    hide: hide,
  };

  /* Mouse Back — live Port, same as amazon-mouse-back.js */
  try {
    if (!globalThis.__overlayAmazonMouseBack) {
      globalThis.__overlayAmazonMouseBack = true;
      var opts = { capture: true, passive: false };
      var port = null;
      var lockId = null;
      function connect() {
        try {
          if (port) return;
          port = chrome.runtime.connect({ name: 'overlay-mouse-back' });
          port.onDisconnect.addListener(function () {
            port = null;
            void chrome.runtime.lastError;
            window.setTimeout(connect, 50);
          });
        } catch (err) {
          port = null;
        }
      }
      function toggle() {
        connect();
        try {
          if (port) {
            port.postMessage({ type: 'toggle' });
            return;
          }
        } catch (err) {
          port = null;
        }
        try {
          chrome.runtime.sendMessage({ type: 'overlay-amazon-mouse-back' });
        } catch (err2) { /* ignore */ }
      }
      function isBack(e) {
        return !!(e && e.button === 3);
      }
      function block(e) {
        try {
          e.preventDefault();
          e.stopImmediatePropagation();
        } catch (err) { /* ignore */ }
      }
      function onPress(e) {
        if (!isBack(e)) return;
        var id = e.pointerId != null ? e.pointerId : 'mouse';
        if (lockId === id) {
          block(e);
          return;
        }
        lockId = id;
        toggle();
        block(e);
      }
      function onRelease(e) {
        if (!isBack(e)) return;
        lockId = null;
        block(e);
      }
      function clearLock() {
        lockId = null;
      }
      connect();
      window.setInterval(connect, 20000);
      document.addEventListener('visibilitychange', clearLock, true);
      window.addEventListener('pagehide', clearLock, true);
      window.addEventListener('pageshow', clearLock, true);
      var press =
        typeof window.PointerEvent === 'function' ? 'pointerdown' : 'mousedown';
      window.addEventListener(press, onPress, opts);
      window.addEventListener('pointerup', onRelease, opts);
      window.addEventListener('mouseup', onRelease, opts);
      window.addEventListener('pointercancel', onRelease, opts);
      window.addEventListener('auxclick', onRelease, opts);
    }
  } catch (err) { /* ignore */ }

  /* Brief toast when an ephemeral Amazon tab auto-closes after idle */
  try {
    if (chrome && chrome.runtime && chrome.runtime.onMessage) {
      chrome.runtime.onMessage.addListener(function (msg) {
        if (!msg || msg.type !== 'overlay-amazon-auto-closed') return;
        var tip = document.createElement('div');
        tip.className = 'overlay-page-splash-toast';
        tip.textContent =
          'Amazon tab closed after 30s idle — Keep open or pin to stop this';
        (document.body || document.documentElement).appendChild(tip);
        window.setTimeout(function () {
          tip.classList.add('is-out');
        }, 4200);
        window.setTimeout(function () {
          if (tip.parentNode) tip.parentNode.removeChild(tip);
        }, 4800);
      });
    }
  } catch (err) { /* ignore */ }
})();
