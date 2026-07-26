/**
 * Mouse Back — instant toggle via live Port (keeps SW warm, no wake predelay).
 * One press = one flip. Release never toggles.
 */
(function () {
  'use strict';

  if (globalThis.__overlayAmazonMouseBack) return;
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
})();
