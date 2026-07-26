/**
 * Chrome polish for the DropSync tool pages:
 *  - Action badge on the extension icon (count / … / pause / done linger)
 *  - Tab grouping while a run is live:
 *      Product Hunter → Amazon tabs into "DropSync Hunt" (blue)
 *      Bulk Poster    → eBay tabs into "DropSync Poster" (green)
 *
 * Pages push run state here via `overlay-hunt-state` messages with a
 * `source` field ('hunter' | 'poster').
 */
(function () {
  'use strict';

  var STATE_KEY = '_overlay_hunt_chrome_state';
  var BADGE_BLUE = '#0e7cf2';
  var BADGE_GREEN = '#16a34a';
  var BADGE_GRAY = '#71717a';

  /* How long the final count lingers on the icon after a run ends */
  var DONE_BADGE_TTL = 45000;

  function isAmazonUrl(url) {
    var u = String(url || '').toLowerCase();
    return (
      u.indexOf('amazon.') >= 0 &&
      (u.indexOf('http') === 0 || u.indexOf('https') === 0)
    );
  }

  function isEbayUrl(url) {
    var u = String(url || '').toLowerCase();
    return (
      u.indexOf('ebay.') >= 0 &&
      (u.indexOf('http') === 0 || u.indexOf('https') === 0)
    );
  }

  var SOURCES = {
    hunter: {
      groupTitle: 'DropSync Hunt',
      groupColor: 'blue',
      badgeColor: BADGE_BLUE,
      matchesUrl: isAmazonUrl,
    },
    poster: {
      groupTitle: 'DropSync Poster',
      groupColor: 'green',
      badgeColor: BADGE_GREEN,
      matchesUrl: isEbayUrl,
    },
  };

  var states = {
    hunter: { active: false, paused: false, products: 0, doneAt: 0, updatedAt: 0 },
    poster: { active: false, paused: false, products: 0, doneAt: 0, updatedAt: 0 },
  };

  var groupIds = { hunter: null, poster: null };
  var lastBadge = null;
  var doneBadgeTimer = null;

  function persistState() {
    try {
      var store = {};
      store[STATE_KEY] = states;
      chrome.storage.local.set(store);
    } catch (err) { /* ignore */ }
  }

  function setBadge(text, color) {
    var next = (text || '') + '|' + (color || '');
    if (next === lastBadge) return;
    lastBadge = next;
    try {
      chrome.action.setBadgeBackgroundColor({ color: color || BADGE_BLUE });
      chrome.action.setBadgeText({ text: text || '' });
      if (chrome.action.setBadgeTextColor) {
        chrome.action.setBadgeTextColor({ color: '#ffffff' });
      }
    } catch (err) { /* ignore */ }
  }

  function clearBadge() {
    setBadge('', BADGE_BLUE);
  }

  function badgeForSource(name) {
    var s = states[name];
    var meta = SOURCES[name];
    if (s.paused) return { text: 'II', color: BADGE_GRAY };
    if (s.products > 0) {
      return { text: String(Math.min(s.products, 999)), color: meta.badgeColor };
    }
    return { text: '\u2026', color: meta.badgeColor };
  }

  function updateBadgeFromState() {
    if (doneBadgeTimer) {
      clearTimeout(doneBadgeTimer);
      doneBadgeTimer = null;
    }

    /* An active run always wins the icon; hunter takes priority if both */
    var activeName = states.hunter.active
      ? 'hunter'
      : states.poster.active
        ? 'poster'
        : null;
    if (activeName) {
      var b = badgeForSource(activeName);
      setBadge(b.text, b.color);
      return;
    }

    /* Idle: the most recent finished run's count lingers, then fades */
    var bestName = null;
    var bestAt = 0;
    ['hunter', 'poster'].forEach(function (name) {
      var s = states[name];
      if (s.products > 0 && s.doneAt > bestAt) {
        bestAt = s.doneAt;
        bestName = name;
      }
    });
    var age = bestAt ? Date.now() - bestAt : Infinity;
    if (bestName && age < DONE_BADGE_TTL) {
      setBadge(
        String(Math.min(states[bestName].products, 999)),
        SOURCES[bestName].badgeColor
      );
      doneBadgeTimer = setTimeout(function () {
        doneBadgeTimer = null;
        updateBadgeFromState();
      }, DONE_BADGE_TTL - age + 50);
    } else {
      states.hunter.doneAt = 0;
      states.poster.doneAt = 0;
      clearBadge();
    }
  }

  /* —— Tab grouping —— */

  function moveGroupRight(gid) {
    if (gid == null) return;
    try {
      /* index -1 = far right of the tab strip */
      chrome.tabGroups.move(gid, { index: -1 }, function () {
        void chrome.runtime.lastError;
      });
    } catch (err) { /* ignore */ }
  }

  function ensureGroup(name, cb) {
    if (groupIds[name] != null) {
      cb(groupIds[name]);
      return;
    }
    try {
      chrome.tabGroups.query({ title: SOURCES[name].groupTitle }, function (groups) {
        if (chrome.runtime.lastError) {
          cb(null);
          return;
        }
        if (groups && groups.length) {
          groupIds[name] = groups[0].id;
          cb(groupIds[name]);
          return;
        }
        cb(null);
      });
    } catch (err) {
      cb(null);
    }
  }

  function addTabToGroup(name, tabId) {
    if (!states[name].active || tabId == null) return;

    ensureGroup(name, function (gid) {
      try {
        if (gid != null) {
          chrome.tabs.group({ tabIds: [tabId], groupId: gid }, function () {
            /* ignore errors — tab may have closed */
            void chrome.runtime.lastError;
            moveGroupRight(gid);
          });
          return;
        }
        chrome.tabs.group({ tabIds: [tabId] }, function (newGid) {
          if (chrome.runtime.lastError || newGid == null) return;
          groupIds[name] = newGid;
          try {
            chrome.tabGroups.update(newGid, {
              title: SOURCES[name].groupTitle,
              color: SOURCES[name].groupColor,
              collapsed: false,
            });
          } catch (err) { /* ignore */ }
          moveGroupRight(newGid);
        });
      } catch (err) { /* ignore */ }
    });
  }

  function collapseGroup(name) {
    if (groupIds[name] == null) return;
    try {
      chrome.tabGroups.update(groupIds[name], { collapsed: true });
    } catch (err) { /* ignore */ }
  }

  function routeTabToGroups(tabId, url) {
    if (!url) return;
    ['hunter', 'poster'].forEach(function (name) {
      if (!states[name].active || states[name].paused) return;
      if (SOURCES[name].matchesUrl(url)) addTabToGroup(name, tabId);
    });
  }

  try {
    chrome.tabs.onUpdated.addListener(function (tabId, changeInfo, tab) {
      var url = (changeInfo && changeInfo.url) || (tab && tab.url) || '';
      routeTabToGroups(tabId, url);
    });

    chrome.tabs.onCreated.addListener(function (tab) {
      var url = (tab && (tab.pendingUrl || tab.url)) || '';
      routeTabToGroups(tab && tab.id, url);
    });
  } catch (err) { /* ignore */ }

  /* —— State from the tool pages —— */

  function applyHuntState(next) {
    var name = next.source === 'poster' ? 'poster' : 'hunter';
    var s = states[name];
    var wasActive = s.active;

    s.active = !!next.active;
    s.paused = !!next.paused;
    s.products = next.products | 0;
    s.updatedAt = Date.now();

    if (s.active) {
      s.doneAt = 0;
    } else if (wasActive && s.products > 0) {
      /* Run just finished — start the linger window for the count */
      s.doneAt = Date.now();
    } else if (s.products === 0) {
      /* Results cleared/reset — nothing left to show */
      s.doneAt = 0;
    }

    persistState();
    updateBadgeFromState();

    if (s.active && !wasActive) {
      groupIds[name] = null;
    }
    if (!s.active && wasActive) {
      collapseGroup(name);
    }
  }

  try {
    chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
      if (!msg || msg.type !== 'overlay-hunt-state') return false;
      applyHuntState(msg.state || msg);
      sendResponse({ ok: true });
      return false;
    });
  } catch (err) { /* ignore */ }

  /* Restore badge after service worker wake */
  try {
    chrome.storage.local.get(STATE_KEY, function (data) {
      var saved = data && data[STATE_KEY];
      if (!saved) return;
      /* Older saves were a single flat hunter state */
      if (saved.hunter || saved.poster) {
        if (saved.hunter) states.hunter = Object.assign(states.hunter, saved.hunter);
        if (saved.poster) states.poster = Object.assign(states.poster, saved.poster);
      } else {
        states.hunter = Object.assign(states.hunter, saved);
      }
      updateBadgeFromState();
    });
  } catch (err) { /* ignore */ }
})();
