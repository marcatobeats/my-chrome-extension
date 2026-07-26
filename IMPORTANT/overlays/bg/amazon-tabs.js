/**
 * Always-on Amazon tab organization (independent of Product Hunter):
 *  - Puts Amazon tabs into an "Amazon" tab group
 *  - Keeps that group pinned to the FAR RIGHT of the tab strip (re-snaps if moved)
 *  - Yields to "DropSync Hunt" while Product Hunter is running
 *  - Smart idle close: Scanner-opened snipes auto-close after 30s idle;
 *    pin the tab OR hit "Keep open" to protect it. Optional global toggle
 *    (toolbar context menu) also sweeps any idle Amazon tab.
 */
(function () {
  'use strict';

  var GROUP_TITLE = 'Amazon';
  var GROUP_COLOR = 'orange';
  var HUNT_GROUP_TITLE = 'DropSync Hunt';
  var POSTER_GROUP_TITLE = 'DropSync Poster';
  var HUNT_STATE_KEY = '_overlay_hunt_chrome_state';
  var IDLE_STORE_KEY = '_overlay_amazon_idle_close';
  var MENU_ID = 'overlay-amazon-idle-close';
  var MENU_KEEP_ID = 'overlay-amazon-keep-tab';
  var ALARM_NAME = 'overlay-amazon-idle-sweep';
  var IDLE_MS = 30000;
  var SWEEP_MS = 10000;

  var amazonGroupId = null;
  var idleCloseAllOn = false;
  var lastActive = Object.create(null);
  var groupTitleCache = Object.create(null);
  var hunterActiveCache = false;
  var hunterActiveAt = 0;
  /** Tabs opened via Scanner Results snipe — auto-idle-close by default */
  var ephemeralTabs = Object.create(null);
  /** Tabs the operator explicitly wants to keep */
  var keptTabs = Object.create(null);
  var movingGroup = false;
  /** windowId → last non-Amazon tab the operator was on */
  var lastNonAmazonByWindow = Object.create(null);
  /** amazonTabId → preferred return tab (e.g. Scanner Results that opened it) */
  var returnTabForAmazon = Object.create(null);
  /** windowId → { amazonTabId, otherTabId, focus, ignoreSyncUntil } */
  var togglePairByWindow = Object.create(null);
  /** Fast path for side panel (no tabs.query) */
  var lastFocusedWindowId = null;
  var KEEP_ALIVE_ALARM = 'overlay-mouse-back-keep';

  function isAmazonUrl(url) {
    var u = String(url || '').toLowerCase();
    return (
      u.indexOf('amazon.') >= 0 &&
      (u.indexOf('http://') === 0 || u.indexOf('https://') === 0)
    );
  }

  function touchTab(tabId) {
    if (tabId == null) return;
    lastActive[tabId] = Date.now();
  }

  function markEphemeral(tabId) {
    if (tabId == null) return;
    ephemeralTabs[tabId] = true;
    touchTab(tabId);
  }

  function setAmazonReturnTab(amazonTabId, returnTabId, windowId) {
    if (amazonTabId == null || returnTabId == null) return;
    returnTabForAmazon[amazonTabId] = returnTabId;
    if (windowId != null) {
      lastNonAmazonByWindow[windowId] = returnTabId;
      lastFocusedWindowId = windowId;
      togglePairByWindow[windowId] = {
        amazonTabId: amazonTabId,
        otherTabId: returnTabId,
        focus: 'amazon',
        ignoreSyncUntil: 0,
      };
    }
  }

  function rememberNonAmazonTab(tab) {
    if (!tab || tab.id == null || tab.windowId == null) return;
    var url = tab.url || tab.pendingUrl || '';
    if (isAmazonUrl(url)) return;
    lastNonAmazonByWindow[tab.windowId] = tab.id;
    var pair = togglePairByWindow[tab.windowId];
    if (!pair) return;
    pair.otherTabId = tab.id;
    if (Date.now() >= (pair.ignoreSyncUntil || 0)) pair.focus = 'other';
  }

  function syncPairFocus(tab) {
    if (!tab || tab.windowId == null || tab.id == null) return;
    lastFocusedWindowId = tab.windowId;
    var pair = togglePairByWindow[tab.windowId];
    if (!pair) return;
    /* Don't let stale onActivated undo an in-flight rapid bounce */
    if (Date.now() < (pair.ignoreSyncUntil || 0)) return;
    if (tab.id === pair.amazonTabId) pair.focus = 'amazon';
    else if (tab.id === pair.otherTabId) pair.focus = 'other';
  }

  /** Fire tabs.update immediately — no get(), no await on hot path */
  function activateTabFast(tabId, onGone) {
    if (tabId == null) {
      if (typeof onGone === 'function') onGone();
      return;
    }
    try {
      chrome.tabs.update(tabId, { active: true }, function (tab) {
        if (chrome.runtime.lastError || !tab) {
          if (typeof onGone === 'function') onGone();
          return;
        }
        touchTab(tabId);
      });
    } catch (err) {
      if (typeof onGone === 'function') onGone();
    }
  }

  function findAmazonPairedTo(otherTabId) {
    if (otherTabId == null) return null;
    var keys = Object.keys(returnTabForAmazon);
    for (var i = 0; i < keys.length; i++) {
      var aid = Number(keys[i]);
      if (returnTabForAmazon[aid] === otherTabId) return aid;
    }
    return null;
  }

  /** Build/repair pair ids without clobbering bounce focus */
  function touchPairIds(windowId, tabId, url) {
    var pair = togglePairByWindow[windowId];
    var created = false;
    if (!pair) {
      pair = { focus: isAmazonUrl(url) ? 'amazon' : 'other', ignoreSyncUntil: 0 };
      created = true;
    }
    if (isAmazonUrl(url)) {
      pair.amazonTabId = tabId;
      if (pair.otherTabId == null) {
        pair.otherTabId =
          returnTabForAmazon[tabId] || lastNonAmazonByWindow[windowId] || null;
      }
      if (created) pair.focus = 'amazon';
    } else {
      pair.otherTabId = tabId;
      if (pair.amazonTabId == null) {
        pair.amazonTabId = findAmazonPairedTo(tabId);
      }
      if (created) pair.focus = 'other';
    }
    togglePairByWindow[windowId] = pair;
    return pair;
  }

  /**
   * Instant flip off cached focus. Never re-derive focus from the sender tab
   * (that caused predelay / skipped bounces while the previous switch was in flight).
   */
  function flipPair(windowId) {
    var pair = windowId != null ? togglePairByWindow[windowId] : null;
    if (!pair || pair.amazonTabId == null || pair.otherTabId == null) return false;

    var goingToOther = pair.focus !== 'other';
    var target = goingToOther ? pair.otherTabId : pair.amazonTabId;
    pair.focus = goingToOther ? 'other' : 'amazon';
    pair.ignoreSyncUntil = Date.now() + 250;

    activateTabFast(target, function () {
      pair.focus = goingToOther ? 'amazon' : 'other';
      if (goingToOther) delete pair.otherTabId;
      else delete pair.amazonTabId;
      var alt = goingToOther ? pair.amazonTabId : pair.otherTabId;
      if (alt == null) return;
      pair.focus = goingToOther ? 'amazon' : 'other';
      pair.ignoreSyncUntil = Date.now() + 250;
      activateTabFast(alt);
    });
    return true;
  }

  function toggleAmazonPair(senderTab) {
    if (senderTab && senderTab.id != null && senderTab.windowId != null) {
      lastFocusedWindowId = senderTab.windowId;
      touchPairIds(
        senderTab.windowId,
        senderTab.id,
        senderTab.url || senderTab.pendingUrl || ''
      );
      return flipPair(senderTab.windowId);
    }

    var winId = lastFocusedWindowId;
    if (winId != null && flipPair(winId)) return true;

    try {
      chrome.tabs.query({ active: true, lastFocusedWindow: true }, function (tabs) {
        var tab = tabs && tabs[0];
        if (!tab) return;
        lastFocusedWindowId = tab.windowId;
        touchPairIds(tab.windowId, tab.id, tab.url || tab.pendingUrl || '');
        flipPair(tab.windowId);
      });
    } catch (err) { /* ignore */ }
    return false;
  }

  function handleMouseBackMessage(sender) {
    var senderTab = sender && sender.tab ? sender.tab : null;
    if (senderTab) {
      toggleAmazonPair(senderTab);
      return;
    }
    if (lastFocusedWindowId != null && flipPair(lastFocusedWindowId)) return;
    toggleAmazonPair(null);
  }

  function scheduleMouseBackKeepAlive() {
    try {
      chrome.alarms.create(KEEP_ALIVE_ALARM, { periodInMinutes: 1 });
    } catch (err) { /* ignore */ }
  }

  function keepTab(tabId, on) {
    if (tabId == null) return;
    if (on) keptTabs[tabId] = true;
    else delete keptTabs[tabId];
  }

  function isKept(tabId) {
    return !!keptTabs[tabId];
  }

  function isEphemeral(tabId) {
    return !!ephemeralTabs[tabId];
  }

  function readHunterActive(cb) {
    var now = Date.now();
    if (now - hunterActiveAt < 2000) {
      cb(hunterActiveCache);
      return;
    }
    try {
      chrome.storage.local.get(HUNT_STATE_KEY, function (data) {
        var saved = data && data[HUNT_STATE_KEY];
        var active = !!(saved && saved.hunter && saved.hunter.active);
        hunterActiveCache = active;
        hunterActiveAt = Date.now();
        cb(active);
      });
    } catch (err) {
      cb(hunterActiveCache);
    }
  }

  function getGroupTitle(groupId, cb) {
    if (groupId == null || groupId < 0) {
      cb('');
      return;
    }
    if (groupTitleCache[groupId] != null) {
      cb(groupTitleCache[groupId]);
      return;
    }
    try {
      chrome.tabGroups.get(groupId, function (group) {
        if (chrome.runtime.lastError || !group) {
          cb('');
          return;
        }
        groupTitleCache[groupId] = String(group.title || '');
        cb(groupTitleCache[groupId]);
      });
    } catch (err) {
      cb('');
    }
  }

  function isProtectedGroupTitle(title) {
    var t = String(title || '');
    return t === HUNT_GROUP_TITLE || t === POSTER_GROUP_TITLE;
  }

  /**
   * Always park the Amazon group at the far right of the strip.
   * index: -1 = end of the window. Re-run whenever tabs/groups move.
   */
  function snapAmazonGroupRight(windowId) {
    ensureAmazonGroup(function (gid) {
      if (gid == null) return;
      movingGroup = true;
      try {
        var opts = { index: -1 };
        if (windowId != null) opts.windowId = windowId;
        chrome.tabGroups.move(gid, opts, function () {
          void chrome.runtime.lastError;
          window.setTimeout(function () {
            movingGroup = false;
          }, 250);
        });
      } catch (err) {
        movingGroup = false;
      }
    });
  }

  function ensureAmazonGroup(cb) {
    if (amazonGroupId != null) {
      cb(amazonGroupId);
      return;
    }
    try {
      chrome.tabGroups.query({ title: GROUP_TITLE }, function (groups) {
        if (chrome.runtime.lastError) {
          cb(null);
          return;
        }
        if (groups && groups.length) {
          amazonGroupId = groups[0].id;
          groupTitleCache[amazonGroupId] = GROUP_TITLE;
          cb(amazonGroupId);
          return;
        }
        cb(null);
      });
    } catch (err) {
      cb(null);
    }
  }

  function addToAmazonGroup(tabId, windowId) {
    if (tabId == null) return;
    ensureAmazonGroup(function (gid) {
      try {
        if (gid != null) {
          chrome.tabs.group({ tabIds: [tabId], groupId: gid }, function () {
            void chrome.runtime.lastError;
            snapAmazonGroupRight(windowId);
          });
          return;
        }
        chrome.tabs.group({ tabIds: [tabId] }, function (newGid) {
          if (chrome.runtime.lastError || newGid == null) return;
          amazonGroupId = newGid;
          groupTitleCache[newGid] = GROUP_TITLE;
          try {
            chrome.tabGroups.update(newGid, {
              title: GROUP_TITLE,
              color: GROUP_COLOR,
              collapsed: false,
            }, function () {
              void chrome.runtime.lastError;
              snapAmazonGroupRight(windowId);
            });
          } catch (err) {
            snapAmazonGroupRight(windowId);
          }
        });
      } catch (err) { /* ignore */ }
    });
  }

  function maybeGroupAmazonTab(tab) {
    if (!tab || tab.id == null) return;
    var url = tab.url || tab.pendingUrl || '';
    if (!isAmazonUrl(url)) return;
    if (tab.pinned) return;

    readHunterActive(function (hunterActive) {
      if (hunterActive) return;

      getGroupTitle(tab.groupId, function (title) {
        if (isProtectedGroupTitle(title)) return;
        if (title === GROUP_TITLE) {
          touchTab(tab.id);
          snapAmazonGroupRight(tab.windowId);
          return;
        }
        addToAmazonGroup(tab.id, tab.windowId);
        touchTab(tab.id);
      });
    });
  }

  function scheduleSweep() {
    try {
      chrome.alarms.create(ALARM_NAME, { when: Date.now() + SWEEP_MS });
    } catch (err) { /* ignore */ }
  }

  function shouldAutoClose(tab) {
    if (!tab || tab.id == null) return false;
    if (tab.pinned || tab.active) return false;
    if (isKept(tab.id)) return false;
    if (isEphemeral(tab.id)) return true;
    return idleCloseAllOn;
  }

  function closeIdleAmazonTabs() {
    readHunterActive(function (hunterActive) {
      if (hunterActive) {
        scheduleSweep();
        return;
      }
      try {
        chrome.tabs.query({}, function (tabs) {
          if (chrome.runtime.lastError || !tabs) {
            scheduleSweep();
            return;
          }
          var now = Date.now();
          tabs.forEach(function (tab) {
            if (!tab || tab.id == null) return;
            if (!isAmazonUrl(tab.url)) return;
            if (tab.pinned || tab.active) {
              touchTab(tab.id);
              return;
            }
            if (!shouldAutoClose(tab)) return;

            var last = lastActive[tab.id];
            if (last == null) {
              touchTab(tab.id);
              return;
            }
            if (now - last < IDLE_MS) return;

            getGroupTitle(tab.groupId, function (title) {
              if (isProtectedGroupTitle(title)) return;
              var closingId = tab.id;
              var returnId = returnTabForAmazon[closingId];
              try {
                chrome.tabs.remove(closingId, function () {
                  void chrome.runtime.lastError;
                  delete lastActive[closingId];
                  delete ephemeralTabs[closingId];
                  delete keptTabs[closingId];
                  delete returnTabForAmazon[closingId];
                  notifyAmazonIdleClosed(returnId);
                });
              } catch (err) { /* ignore */ }
            });
          });
          scheduleSweep();
        });
      } catch (err) {
        scheduleSweep();
      }
    });
  }

  function notifyAmazonIdleClosed(returnTabId) {
    try {
      chrome.notifications.create(
        'overlay-amazon-idle-' + Date.now(),
        {
          type: 'basic',
          iconUrl: 'b448f4c4/2a61c3e3.png',
          title: 'Amazon tab closed',
          message: 'Closed after 30s idle. Use Keep open or pin the tab to stop this.',
          priority: 0,
        },
        function () {
          void chrome.runtime.lastError;
        }
      );
    } catch (err) { /* ignore */ }

    if (returnTabId == null) return;
    try {
      chrome.tabs.sendMessage(
        returnTabId,
        { type: 'overlay-amazon-auto-closed' },
        function () {
          void chrome.runtime.lastError;
        }
      );
    } catch (err) { /* ignore */ }
  }

  function setIdleCloseAll(on, persist) {
    idleCloseAllOn = !!on;
    if (persist) {
      try {
        var store = {};
        store[IDLE_STORE_KEY] = idleCloseAllOn;
        chrome.storage.local.set(store);
      } catch (err) { /* ignore */ }
    }
    try {
      chrome.contextMenus.update(MENU_ID, { checked: idleCloseAllOn });
    } catch (err) { /* ignore */ }
  }

  function ensureContextMenu() {
    try {
      chrome.contextMenus.remove(MENU_ID, function () {
        void chrome.runtime.lastError;
        chrome.contextMenus.create(
          {
            id: MENU_ID,
            title: 'Auto-close ALL idle Amazon tabs (30s)',
            type: 'checkbox',
            checked: idleCloseAllOn,
            contexts: ['action'],
          },
          function () {
            void chrome.runtime.lastError;
          }
        );
      });
      chrome.contextMenus.remove(MENU_KEEP_ID, function () {
        void chrome.runtime.lastError;
        chrome.contextMenus.create(
          {
            id: MENU_KEEP_ID,
            title: 'Keep this Amazon tab open',
            type: 'normal',
            contexts: ['action', 'page'],
            documentUrlPatterns: ['*://*.amazon.com/*', '*://*.amazon.ca/*', '*://*.amazon.co.uk/*', '*://*.amazon.com.au/*', '*://*.amazon.de/*', '*://*.amazon.fr/*'],
          },
          function () {
            void chrome.runtime.lastError;
          }
        );
      });
    } catch (err) { /* ignore */ }
  }

  /* —— Listeners —— */

  try {
    chrome.tabs.onUpdated.addListener(function (tabId, changeInfo, tab) {
      if (changeInfo.url || changeInfo.status === 'complete') {
        maybeGroupAmazonTab(tab || { id: tabId, url: changeInfo.url });
      }
      if (tab && tab.active && isAmazonUrl(tab.url || changeInfo.url)) {
        touchTab(tabId);
      }
    });

    chrome.tabs.onCreated.addListener(function (tab) {
      maybeGroupAmazonTab(tab);
      if (tab && tab.id != null) touchTab(tab.id);
    });

    chrome.tabs.onActivated.addListener(function (info) {
      if (!info || info.tabId == null) return;
      touchTab(info.tabId);
      if (info.windowId != null) lastFocusedWindowId = info.windowId;
      try {
        chrome.tabs.get(info.tabId, function (tab) {
          if (chrome.runtime.lastError || !tab) return;
          syncPairFocus(tab);
          rememberNonAmazonTab(tab);
          maybeGroupAmazonTab(tab);
        });
      } catch (err) { /* ignore */ }
    });

    try {
      chrome.windows.onFocusChanged.addListener(function (windowId) {
        if (windowId !== chrome.windows.WINDOW_ID_NONE) {
          lastFocusedWindowId = windowId;
        }
      });
    } catch (err) { /* ignore */ }

    chrome.tabs.onRemoved.addListener(function (tabId) {
      delete lastActive[tabId];
      delete ephemeralTabs[tabId];
      delete keptTabs[tabId];
      delete returnTabForAmazon[tabId];
      Object.keys(lastNonAmazonByWindow).forEach(function (wid) {
        if (lastNonAmazonByWindow[wid] === tabId) delete lastNonAmazonByWindow[wid];
      });
      Object.keys(togglePairByWindow).forEach(function (wid) {
        var pair = togglePairByWindow[wid];
        if (!pair) return;
        if (pair.amazonTabId === tabId) delete pair.amazonTabId;
        if (pair.otherTabId === tabId) delete pair.otherTabId;
        if (pair.amazonTabId == null && pair.otherTabId == null) {
          delete togglePairByWindow[wid];
        }
      });
    });

    chrome.tabs.onMoved.addListener(function (tabId, moveInfo) {
      if (movingGroup) return;
      try {
        chrome.tabs.get(tabId, function (tab) {
          if (chrome.runtime.lastError || !tab) return;
          if (!isAmazonUrl(tab.url)) return;
          snapAmazonGroupRight(tab.windowId || (moveInfo && moveInfo.windowId));
        });
      } catch (err) { /* ignore */ }
    });

    if (chrome.tabGroups && chrome.tabGroups.onMoved) {
      chrome.tabGroups.onMoved.addListener(function (group) {
        if (movingGroup) return;
        if (!group || group.id == null) return;
        getGroupTitle(group.id, function (title) {
          if (title !== GROUP_TITLE) return;
          snapAmazonGroupRight(group.windowId);
        });
      });
    }

    chrome.alarms.onAlarm.addListener(function (alarm) {
      if (!alarm) return;
      if (alarm.name === KEEP_ALIVE_ALARM) {
        /* Touch SW so mouse-back stays warm — no predelay after idle */
        return;
      }
      if (alarm.name !== ALARM_NAME) return;
      closeIdleAmazonTabs();
    });

    chrome.runtime.onConnect.addListener(function (port) {
      if (!port || port.name !== 'overlay-mouse-back') return;
      port.onMessage.addListener(function (msg) {
        if (!msg || msg.type !== 'toggle') return;
        handleMouseBackMessage(port.sender || {});
      });
    });

    chrome.contextMenus.onClicked.addListener(function (info, tab) {
      if (!info) return;
      if (info.menuItemId === MENU_ID) {
        setIdleCloseAll(!!info.checked, true);
        return;
      }
      if (info.menuItemId === MENU_KEEP_ID && tab && tab.id != null) {
        keepTab(tab.id, true);
        delete ephemeralTabs[tab.id];
        touchTab(tab.id);
      }
    });

    chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
      if (!msg) return false;
      if (msg.type === 'overlay-amazon-mark-ephemeral' && msg.tabId != null) {
        markEphemeral(msg.tabId);
        sendResponse({ ok: true });
        return false;
      }
      if (msg.type === 'overlay-amazon-keep-tab') {
        var id =
          msg.tabId != null
            ? msg.tabId
            : sender && sender.tab
              ? sender.tab.id
              : null;
        if (id != null) {
          keepTab(id, msg.keep !== false);
          if (msg.keep !== false) delete ephemeralTabs[id];
          touchTab(id);
          sendResponse({ ok: true, kept: isKept(id) });
        } else {
          sendResponse({ ok: false });
        }
        return false;
      }
      if (msg.type === 'overlay-amazon-mouse-back') {
        handleMouseBackMessage(sender);
        if (sendResponse) sendResponse({ ok: true });
        return false;
      }
      if (msg.type === 'overlay-amazon-set-return-tab') {
        setAmazonReturnTab(msg.amazonTabId, msg.returnTabId, msg.windowId);
        sendResponse({ ok: true });
        return false;
      }
      if (msg.type === 'overlay-amazon-is-kept') {
        var tid = msg.tabId;
        sendResponse({ kept: isKept(tid), ephemeral: isEphemeral(tid) });
        return false;
      }
      return false;
    });

    chrome.runtime.onInstalled.addListener(function () {
      ensureContextMenu();
    });
    chrome.runtime.onStartup.addListener(function () {
      ensureContextMenu();
    });
  } catch (err) { /* ignore */ }

  try {
    chrome.storage.local.get(IDLE_STORE_KEY, function (data) {
      idleCloseAllOn = !!(data && data[IDLE_STORE_KEY]);
      ensureContextMenu();
      scheduleSweep();
      scheduleMouseBackKeepAlive();
    });
  } catch (err) {
    ensureContextMenu();
    scheduleSweep();
    scheduleMouseBackKeepAlive();
  }

  try {
    chrome.tabs.query({}, function (tabs) {
      if (chrome.runtime.lastError || !tabs) return;
      tabs.forEach(function (tab) {
        if (!isAmazonUrl(tab && tab.url)) return;
        touchTab(tab.id);
        maybeGroupAmazonTab(tab);
      });
    });
    chrome.windows.getLastFocused(function (win) {
      if (!chrome.runtime.lastError && win && win.id != null) {
        lastFocusedWindowId = win.id;
      }
    });
  } catch (err) { /* ignore */ }

  /* Shared with snipe-panel.js (same service worker) */
  self.__overlayAmazonMarkEphemeral = markEphemeral;
  self.__overlayAmazonKeepTab = keepTab;
  self.__overlayAmazonSetReturnTab = setAmazonReturnTab;
})();
