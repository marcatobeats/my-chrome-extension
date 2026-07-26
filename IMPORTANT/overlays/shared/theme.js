/**
 * DropSync global theme — one dark-mode preference for the popup and
 * every tool page. Stored in chrome.storage.local so all extension
 * surfaces flip together (and live-update via onChanged).
 *
 * Applies:
 *   - overlay-theme-dark  everywhere (token overrides, generic dark)
 *   - overlay-ph-dark     on Product Hunter (its existing dark styles)
 *   - overlay-bp-dark     on Bulk Poster (its existing dark styles)
 */
(function () {
  'use strict';

  var KEY = '_overlay_theme_dark';

  function pageClasses() {
    var classes = ['overlay-theme-dark'];
    if (document.getElementById('productTable')) classes.push('overlay-ph-dark');
    if (document.getElementById('amazon-links')) classes.push('overlay-bp-dark');
    return classes;
  }

  function apply(dark) {
    dark = !!dark;
    pageClasses().forEach(function (cls) {
      document.body.classList.toggle(cls, dark);
    });
    try {
      localStorage.setItem(KEY, dark ? '1' : '0');
    } catch (err) { /* ignore */ }
    try {
      document.dispatchEvent(
        new CustomEvent('overlay-theme', { detail: { dark: dark } })
      );
    } catch (err) { /* ignore */ }
  }

  function read(cb) {
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.get(KEY, function (data) {
          cb(!!(data && data[KEY]));
        });
        return;
      }
    } catch (err) { /* fall through */ }
    try {
      cb(localStorage.getItem(KEY) === '1');
    } catch (err) {
      cb(false);
    }
  }

  function set(dark) {
    apply(dark);
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        var store = {};
        store[KEY] = !!dark;
        chrome.storage.local.set(store);
      }
    } catch (err) { /* ignore */ }
  }

  function isDark() {
    return document.body.classList.contains('overlay-theme-dark');
  }

  function boot() {
    read(apply);
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
        chrome.storage.onChanged.addListener(function (changes, area) {
          if (area !== 'local' || !changes[KEY]) return;
          apply(!!changes[KEY].newValue);
        });
      }
    } catch (err) { /* ignore */ }
  }

  window.OverlayTheme = { set: set, isDark: isDark, key: KEY };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
