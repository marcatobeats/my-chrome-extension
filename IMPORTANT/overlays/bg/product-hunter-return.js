/**
 * Cross-tab flow: Product Hunter ↔ ChatGPT ↔ Bulk Poster.
 */
(function () {
  'use strict';

  var PH_MARKER = 'product_finder.html';
  var BP_MARKER = 'bulk_post_settings.html';

  function findTab(marker, callback) {
    try {
      chrome.tabs.query({}, function (tabs) {
        var match = null;
        for (var i = 0; i < tabs.length; i += 1) {
          var url = tabs[i].url || '';
          if (url.indexOf(marker) >= 0) {
            match = tabs[i];
            break;
          }
        }
        callback(match || null);
      });
    } catch (err) {
      callback(null);
    }
  }

  function focusTab(tab, sendResponse, mode) {
    if (!tab || tab.id == null) {
      sendResponse({ ok: false });
      return;
    }
    try {
      chrome.tabs.update(tab.id, { active: true }, function () {
        if (tab.windowId != null) {
          chrome.windows.update(tab.windowId, { focused: true });
        }
        sendResponse({ ok: true, mode: mode || 'focus' });
      });
    } catch (err) {
      sendResponse({ ok: false });
    }
  }

  function isChatGptUrl(url) {
    var u = (url || '').toLowerCase();
    return u.indexOf('chatgpt.com') >= 0 || u.indexOf('chat.openai.com') >= 0;
  }

  function isChatGptUrl(url) {
    var u = (url || '').toLowerCase();
    return u.indexOf('chatgpt.com') >= 0 || u.indexOf('chat.openai.com') >= 0;
  }

  function closeChatGptTab(sender, sendResponse) {
    if (sender && sender.tab && sender.tab.id != null && isChatGptUrl(sender.tab.url)) {
      try {
        chrome.tabs.remove(sender.tab.id, function () {
          sendResponse({ ok: !chrome.runtime.lastError });
        });
        return;
      } catch (err) { /* ignore */ }
    }
    sendResponse({ ok: false });
  }

  function maybeCloseSender(sender, closeSender) {
    if (!closeSender || !sender || !sender.tab || sender.tab.id == null) return;
    if (!isChatGptUrl(sender.tab.url)) return;
    window.setTimeout(function () {
      try {
        chrome.tabs.remove(sender.tab.id);
      } catch (err) { /* ignore */ }
    }, 900);
  }

  function focusProductHunter(url, sender, closeSender, sendResponse) {
    findTab(PH_MARKER, function (tab) {
      if (tab) {
        focusTab(tab, sendResponse, 'focus');
        maybeCloseSender(sender, closeSender);
        return;
      }
      if (!url) {
        sendResponse({ ok: false });
        return;
      }
      try {
        chrome.tabs.create({ url: url, active: true }, function () {
          sendResponse({ ok: true, mode: 'open' });
          maybeCloseSender(sender, closeSender);
        });
      } catch (err) {
        sendResponse({ ok: false });
      }
    });
  }

  function openBulkPoster(url, sendResponse) {
    findTab(BP_MARKER, function (tab) {
      if (tab) {
        focusTab(tab, sendResponse, 'focus');
        return;
      }
      if (!url) {
        sendResponse({ ok: false });
        return;
      }
      try {
        chrome.tabs.create({ url: url, active: true }, function () {
          sendResponse({ ok: true, mode: 'open' });
        });
      } catch (err) {
        sendResponse({ ok: false });
      }
    });
  }

  try {
    chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
      if (!msg || !msg.type) return false;
      if (msg.type === 'overlay-focus-product-hunter') {
        focusProductHunter(msg.url || '', sender, !!msg.closeSender, sendResponse);
        return true;
      }
      if (msg.type === 'overlay-close-chatgpt-tab') {
        closeChatGptTab(sender, sendResponse);
        return true;
      }
      if (msg.type === 'overlay-open-bulk-poster') {
        openBulkPoster(msg.url || '', sendResponse);
        return true;
      }
      return false;
    });
  } catch (err) { /* ignore */ }
})();
