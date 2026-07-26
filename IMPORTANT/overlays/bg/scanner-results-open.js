/**
 * Open / focus Scanner Results when Filter Titles is pressed.
 *
 * Never build chrome-extension:// URLs from the placeholder manifest key.
 * Always use chrome.runtime.id (a–p only) via getURL.
 */
(function () {
  'use strict';

  var RESULTS_PATH = '60016765/index.html';

  function resultsUrl() {
    try {
      var url = chrome.runtime.getURL(RESULTS_PATH);
      var id = chrome.runtime.id || '';
      /* Real Chrome extension ids are 32 chars from a–p only */
      if (!/^[a-p]{32}$/.test(id)) return '';
      if (url.indexOf('abcdefghijklmnopqrstuvwxyz') !== -1) return '';
      return url;
    } catch (err) {
      return '';
    }
  }

  function openOrFocusResults(sendResponse) {
    var url = resultsUrl();
    if (!url) {
      if (sendResponse) sendResponse({ ok: false, reason: 'bad-extension-id' });
      return;
    }

    try {
      chrome.tabs.query({}, function (tabs) {
        void chrome.runtime.lastError;
        var existing = (tabs || []).filter(function (t) {
          return t && t.url && t.url.indexOf('/60016765/') !== -1;
        })[0];

        if (existing) {
          chrome.tabs.update(existing.id, { active: true }, function () {
            void chrome.runtime.lastError;
            if (existing.windowId != null) {
              chrome.windows.update(existing.windowId, { focused: true }, function () {
                void chrome.runtime.lastError;
              });
            }
            if (sendResponse) sendResponse({ ok: true, focused: true });
          });
          return;
        }

        chrome.tabs.create({ url: url, active: true }, function (tab) {
          void chrome.runtime.lastError;
          if (sendResponse) sendResponse({ ok: !!tab, created: true });
        });
      });
    } catch (err) {
      if (sendResponse) sendResponse({ ok: false });
    }
  }

  try {
    chrome.runtime.onMessage.addListener(function (msg, _sender, sendResponse) {
      if (!msg || msg.type !== 'overlay-open-scanner-results') return false;
      openOrFocusResults(sendResponse);
      return true;
    });
  } catch (err) { /* ignore */ }
})();
