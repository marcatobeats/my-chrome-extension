/**
 * Competitor scan tab hygiene.
 *
 * Two jobs, both strictly observational so the vendor scan pipeline is never
 * touched:
 *   1. Collect the tabs a scan spawns (item purchase-history hops plus the
 *      search tab that launched them) into one collapsed-friendly tab group.
 *   2. Tell the launching tab which item just opened, so the overlay can name
 *      the listing in its "Grabbed …" toast only after the hop really happened.
 *
 * We never create, close, move across windows, or navigate a tab here.
 */
(function () {
  'use strict';

  var GROUP_TITLE = 'Competitor scan';
  var GROUP_COLOR = 'blue';
  /* Drop the group after this long with no new scan tab */
  var GROUP_IDLE_MS = 5 * 60 * 1000;

  var group = { id: null, windowId: null, touched: 0 };
  var seenTabs = Object.create(null);

  function purchaseItemId(url) {
    if (!url) return '';
    var m = /^https:\/\/[^/]*\bebay\.[^/]+\/bin\/purchaseHistory\?[^#]*\bitem=(\d+)/i.exec(url);
    return m ? m[1] : '';
  }

  function isScanDriver(tab) {
    if (!tab) return false;
    var url = tab.url || tab.pendingUrl || '';
    if (!/ebay\.[^/]+\/(sch|str)\//i.test(url)) return false;
    var title = String(tab.title || '');
    /* Vendor renames the launching tab while Extract is live */
    return /Extracting Titles/i.test(title);
  }

  function quiet() {
    void chrome.runtime.lastError;
  }

  function labelGroup(groupId) {
    if (!chrome.tabGroups || !chrome.tabGroups.update) return;
    try {
      chrome.tabGroups.update(groupId, { title: GROUP_TITLE, color: GROUP_COLOR }, quiet);
    } catch (err) { /* ignore */ }
  }

  function groupIsUsable(windowId) {
    if (group.id == null) return false;
    if (group.windowId !== windowId) return false;
    return Date.now() - group.touched <= GROUP_IDLE_MS;
  }

  function addToGroup(tabIds, windowId) {
    if (!chrome.tabs.group || !tabIds.length) return;
    /* Deduplicate while preserving order */
    var seen = Object.create(null);
    var uniq = [];
    for (var i = 0; i < tabIds.length; i++) {
      var id = tabIds[i];
      if (id == null || id < 0 || seen[id]) continue;
      seen[id] = true;
      uniq.push(id);
    }
    if (!uniq.length) return;

    function commit(groupId) {
      if (groupId == null) return;
      group = { id: groupId, windowId: windowId, touched: Date.now() };
      labelGroup(groupId);
    }

    function createFresh() {
      try {
        chrome.tabs.group(
          { tabIds: uniq, createProperties: { windowId: windowId } },
          function (groupId) {
            quiet();
            commit(groupId);
          }
        );
      } catch (err) { /* ignore */ }
    }

    if (!groupIsUsable(windowId)) {
      createFresh();
      return;
    }

    try {
      chrome.tabs.group({ tabIds: uniq, groupId: group.id }, function (groupId) {
        /* Group was closed by the user between hops — start a new one */
        if (chrome.runtime.lastError || groupId == null) {
          quiet();
          group = { id: null, windowId: null, touched: 0 };
          createFresh();
          return;
        }
        commit(groupId);
      });
    } catch (err) {
      createFresh();
    }
  }

  function announce(tabId, itemId) {
    if (!tabId || tabId < 0) return;
    try {
      chrome.tabs.sendMessage(tabId, { type: 'overlay-scan-item-open', itemId: itemId }, quiet);
    } catch (err) { /* ignore */ }
  }

  function companionsInWindow(windowId, extraIds, done) {
    var ids = (extraIds || []).slice();
    try {
      chrome.tabs.query({ windowId: windowId }, function (tabs) {
        quiet();
        (tabs || []).forEach(function (t) {
          if (!t || t.id == null) return;
          /* Launching "Extracting Titles" tab, plus hops we already tracked */
          if (isScanDriver(t) || seenTabs[t.id]) ids.push(t.id);
        });
        done(ids);
      });
    } catch (err) {
      done(ids);
    }
  }

  function handle(tab) {
    if (!tab || tab.id == null) return;
    var itemId = purchaseItemId(tab.url || tab.pendingUrl || '');
    if (!itemId) return;
    if (seenTabs[tab.id] === itemId) return;
    seenTabs[tab.id] = itemId;

    var seed = [tab.id];
    var opener = tab.openerTabId;
    if (opener != null && opener >= 0) seed.push(opener);

    companionsInWindow(tab.windowId, seed, function (ids) {
      addToGroup(ids, tab.windowId);
    });

    if (opener != null && opener >= 0) {
      announce(opener, itemId);
    } else {
      broadcast(itemId);
    }
  }

  /** Fall back to any eBay seller page that might be driving the scan */
  function broadcast(itemId) {
    try {
      chrome.tabs.query({ url: ['*://*.ebay.com/sch/*', '*://*.ebay.com/str/*'] }, function (tabs) {
        quiet();
        (tabs || []).forEach(function (t) {
          if (t && t.id != null) announce(t.id, itemId);
        });
      });
    } catch (err) { /* ignore */ }
  }

  try {
    chrome.tabs.onCreated.addListener(handle);
    chrome.tabs.onUpdated.addListener(function (tabId, info, tab) {
      if (!info || (!info.url && info.status !== 'loading')) return;
      handle(tab);
    });
    chrome.tabs.onRemoved.addListener(function (tabId) {
      delete seenTabs[tabId];
    });
  } catch (err) { /* ignore */ }
})();
