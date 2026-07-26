/**
 * Scanner Results -> Amazon handoff.
 *
 * Creates the Amazon tab, opens Chrome's side panel with eBay context, marks
 * the tab as ephemeral (auto-closes after 30s idle unless kept/pinned), and
 * closes the side panel when the operator leaves Amazon.
 */

var SNIPE_PANEL_PATH = 'IMPORTANT/overlays/sidepanel/snipe.html';
var SNIPE_STORAGE_KEY = 'overlaySrAmazonSnipe';
var POPUP_PANEL_PATH = '8ec266af/popup.html';

function isAmazonUrl(url) {
  var u = String(url || '').toLowerCase();
  return (
    u.indexOf('amazon.') >= 0 &&
    (u.indexOf('http://') === 0 || u.indexOf('https://') === 0)
  );
}

function openSnipePanelForTab(tabId, windowId) {
  if (!chrome.sidePanel) return;

  try {
    if (chrome.sidePanel.setOptions) {
      chrome.sidePanel.setOptions({
        tabId: tabId,
        path: SNIPE_PANEL_PATH,
        enabled: true,
      });
    }
  } catch (err) {
    console.error('[overlay snipe-panel] setOptions', err);
  }

  try {
    if (chrome.sidePanel.open) {
      var opts = tabId != null ? { tabId: tabId } : { windowId: windowId };
      var res = chrome.sidePanel.open(opts);
      if (res && typeof res.catch === 'function') {
        res.catch(function () {
          /* Gesture may have expired — panel still opens from the toolbar. */
        });
      }
    }
  } catch (err) {
    console.error('[overlay snipe-panel] open', err);
  }
}

function closeSnipePanel(windowId, tabId) {
  if (!chrome.sidePanel) return;

  /* Disable the snipe path on this tab so it doesn't stick around */
  if (tabId != null && chrome.sidePanel.setOptions) {
    try {
      chrome.sidePanel.setOptions({
        tabId: tabId,
        enabled: false,
      });
    } catch (err) { /* ignore */ }
  }

  if (windowId == null || !chrome.sidePanel.close) return;
  try {
    var result = chrome.sidePanel.close({ windowId: windowId });
    if (result && typeof result.catch === 'function') {
      result.catch(function () { /* ignore */ });
    }
  } catch (err) { /* ignore */ }
}

function markEphemeral(tabId) {
  if (tabId == null) return;
  try {
    if (typeof self.__overlayAmazonMarkEphemeral === 'function') {
      self.__overlayAmazonMarkEphemeral(tabId);
    }
  } catch (err) { /* ignore */ }
}

function setAmazonReturnTab(amazonTabId, returnTabId, windowId) {
  try {
    if (typeof self.__overlayAmazonSetReturnTab === 'function') {
      self.__overlayAmazonSetReturnTab(amazonTabId, returnTabId, windowId);
    }
  } catch (err) { /* ignore */ }
}

try {
  chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
    if (!msg || msg.type !== 'overlay-sr-open-snipe') return false;

    var windowId = sender && sender.tab ? sender.tab.windowId : undefined;

    try {
      if (msg.snipe) {
        /* Boot splash in the side panel while Amazon search opens */
        var fresh = Object.assign({}, msg.snipe);
        delete fresh.amazonPrice;
        delete fresh.amazonPriceText;
        delete fresh.amazonAsin;
        delete fresh.amazonUrl;
        delete fresh.amazonAt;
        fresh.amazonStatus = 'booting';
        fresh.amazonLoadGen = Date.now();
        var store = {};
        store[SNIPE_STORAGE_KEY] = fresh;
        chrome.storage.local.set(store);
      }
    } catch (err) {
      console.error('[overlay snipe-panel] storage', err);
    }

    /* Open against the current tab first so the click gesture is still live */
    if (sender && sender.tab && sender.tab.id != null) {
      openSnipePanelForTab(sender.tab.id, windowId);
    }

    chrome.tabs.create({ url: msg.url, active: true }, function (tab) {
      if (chrome.runtime.lastError || !tab) {
        sendResponse({ ok: false });
        return;
      }
      markEphemeral(tab.id);
      if (sender && sender.tab && sender.tab.id != null) {
        setAmazonReturnTab(tab.id, sender.tab.id, sender.tab.windowId);
      }
      openSnipePanelForTab(tab.id, tab.windowId);

      /* After Amazon search settles, drop booting → idle (unless a product already loaded) */
      var bootTabId = tab.id;
      var finishBoot = function () {
        try {
          chrome.storage.local.get(SNIPE_STORAGE_KEY, function (data) {
            var payload = data && data[SNIPE_STORAGE_KEY];
            if (!payload || payload.amazonStatus !== 'booting') return;
            payload.amazonStatus = 'idle';
            var next = {};
            next[SNIPE_STORAGE_KEY] = payload;
            chrome.storage.local.set(next);
          });
        } catch (err) { /* ignore */ }
      };

      var onUpdated = function (updatedTabId, info) {
        if (updatedTabId !== bootTabId) return;
        if (info.status !== 'complete') return;
        try {
          chrome.tabs.onUpdated.removeListener(onUpdated);
        } catch (err) { /* ignore */ }
        setTimeout(finishBoot, 280);
      };
      try {
        chrome.tabs.onUpdated.addListener(onUpdated);
      } catch (err) { /* ignore */ }
      setTimeout(function () {
        try {
          chrome.tabs.onUpdated.removeListener(onUpdated);
        } catch (err) { /* ignore */ }
        finishBoot();
      }, 2500);

      /* Disable snipe panel on the Scanner Results tab so leaving Amazon
         doesn't leave a stale panel path behind there. */
      if (sender && sender.tab && sender.tab.id != null && chrome.sidePanel.setOptions) {
        try {
          chrome.sidePanel.setOptions({
            tabId: sender.tab.id,
            path: POPUP_PANEL_PATH,
            enabled: true,
          });
        } catch (err) { /* ignore */ }
      }

      sendResponse({ ok: true, tabId: tab.id });
    });

    return true;
  });
} catch (err) {
  console.error('[overlay snipe-panel] listener', err);
}

/* Auto-close the snipe side panel when the operator leaves Amazon */
try {
  chrome.tabs.onActivated.addListener(function (info) {
    if (!info || info.tabId == null) return;
    chrome.tabs.get(info.tabId, function (tab) {
      if (chrome.runtime.lastError || !tab) return;
      if (isAmazonUrl(tab.url || tab.pendingUrl)) return;
      closeSnipePanel(tab.windowId, tab.id);
    });
  });
} catch (err) {
  console.error('[overlay snipe-panel] activate listener', err);
}

function isAmazonProductUrl(url) {
  return /amazon\.[^/]+/i.test(String(url || '')) && /\/(?:dp|gp\/product|gp\/aw\/d)\//i.test(String(url || ''));
}

function asinFromUrl(url) {
  var m = String(url || '').match(/\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})/i);
  return m ? m[1].toUpperCase() : '';
}

/* Instant product splash — fire as soon as the tab URL becomes a product page */
try {
  chrome.tabs.onUpdated.addListener(function (tabId, changeInfo, tab) {
    var url = changeInfo.url || (changeInfo.status === 'loading' ? tab && tab.url : '') || '';
    if (!url || !isAmazonProductUrl(url)) return;

    try {
      chrome.storage.local.get(SNIPE_STORAGE_KEY, function (data) {
        if (chrome.runtime.lastError) return;
        var payload = data && data[SNIPE_STORAGE_KEY];
        if (!payload || !payload.title) return;
        if (payload.at && Date.now() - payload.at > 2 * 60 * 60 * 1000) return;

        var asin = asinFromUrl(url);
        if (payload.amazonStatus === 'loading' && payload.amazonAsin === asin) return;
        if (payload.amazonStatus === 'ready' && payload.amazonAsin === asin && payload.amazonPrice != null) {
          return;
        }

        var next = Object.assign({}, payload, {
          amazonStatus: 'loading',
          amazonAsin: asin || null,
          amazonPrice: null,
          amazonPriceText: null,
          amazonUrl: url.split('?')[0],
          amazonLoadGen: Date.now(),
          amazonAt: Date.now(),
        });
        var store = {};
        store[SNIPE_STORAGE_KEY] = next;
        chrome.storage.local.set(store);
      });
    } catch (err) { /* ignore */ }
  });
} catch (err) {
  console.error('[overlay snipe-panel] product nav listener', err);
}
