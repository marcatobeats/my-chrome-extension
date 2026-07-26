/**
 * Discord reminder — native Chrome notification (bottom right) nudging
 * users to join the community.
 *
 * Cadence: first nudge ~15 minutes after the browser starts, checked
 * daily after that, but shown at most once every 3 days. Clicking the
 * notification opens the Discord invite and stops future reminders.
 */
(function () {
  'use strict';

  var ALARM = 'overlay-discord-reminder';
  var NOTIFICATION_ID = 'overlay-discord-reminder';
  var LAST_SHOWN_KEY = '_overlay_discord_reminder_last';
  var JOINED_KEY = '_overlay_discord_reminder_done';

  var DISCORD_URL = 'https://discord.com/invite/fDvnWtcXp';
  var MIN_GAP_MS = 3 * 24 * 60 * 60 * 1000;

  function scheduleAlarm() {
    try {
      chrome.alarms.create(ALARM, {
        delayInMinutes: 15,
        periodInMinutes: 24 * 60,
      });
    } catch (err) { /* ignore */ }
  }

  function showReminder(isDevTest, done) {
    /* Re-creating a notification with an ID that's still sitting in the
       notification center is silently ignored — dev tests get a fresh ID
       every time so they always re-show. */
    var id = isDevTest ? NOTIFICATION_ID + '-test-' + Date.now() : NOTIFICATION_ID;
    try {
      chrome.notifications.clear(NOTIFICATION_ID, function () {
        void chrome.runtime.lastError;
        chrome.notifications.create(id, {
          type: 'basic',
          iconUrl: chrome.runtime.getURL('b448f4c4/2a61c3e3.png'),
          title: isDevTest
            ? 'Test alert: Join the DropSync Discord'
            : 'Join the DropSync Discord',
          message:
            'Get 1-on-1 help, community assistance, and daily seller tips \u2014 we\u2019d love to have you!',
          buttons: [{ title: 'Join the Discord' }, { title: 'Maybe later' }],
          priority: 1,
        }, function (createdId) {
          var err = chrome.runtime.lastError;
          if (err) {
            console.error('[overlay discord-reminder] create failed:', err.message);
          }
          if (done) done(!err && !!createdId);
        });
      });
      /* Dev tests bypass cadence and must not delay the real reminder */
      if (!isDevTest) {
        var stamp = {};
        stamp[LAST_SHOWN_KEY] = Date.now();
        chrome.storage.local.set(stamp);
      }
      return;
    } catch (err) {
      console.error('[overlay discord-reminder]', err);
    }
    if (done) done(false);
  }

  function maybeShowReminder() {
    try {
      chrome.storage.local.get([LAST_SHOWN_KEY, JOINED_KEY], function (data) {
        if (data && data[JOINED_KEY]) return;
        var last = (data && data[LAST_SHOWN_KEY]) || 0;
        if (Date.now() - last < MIN_GAP_MS) return;
        showReminder(false);
      });
    } catch (err) { /* ignore */ }
  }

  function isReminderNotification(id) {
    return typeof id === 'string' && id.indexOf(NOTIFICATION_ID) === 0;
  }

  function openDiscord(id) {
    try {
      var done = {};
      done[JOINED_KEY] = true;
      chrome.storage.local.set(done);
      chrome.tabs.create({ url: DISCORD_URL, active: true });
      chrome.notifications.clear(id || NOTIFICATION_ID);
    } catch (err) { /* ignore */ }
  }

  try {
    chrome.runtime.onInstalled.addListener(scheduleAlarm);
    chrome.runtime.onStartup.addListener(scheduleAlarm);

    chrome.alarms.onAlarm.addListener(function (alarm) {
      if (alarm && alarm.name === ALARM) maybeShowReminder();
    });

    chrome.notifications.onClicked.addListener(function (id) {
      if (isReminderNotification(id)) openDiscord(id);
    });

    chrome.notifications.onButtonClicked.addListener(function (id, buttonIndex) {
      if (!isReminderNotification(id)) return;
      if (buttonIndex === 0) {
        openDiscord(id);
      } else {
        chrome.notifications.clear(id);
      }
    });

    /* Instant developer route from the popup. It intentionally ignores
       the 15-minute delay, 3-day cooldown, and joined flag. */
    chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
      if (!message || message.type !== 'overlay-test-discord-reminder') {
        return false;
      }
      showReminder(true, function (ok) {
        try {
          sendResponse({ ok: ok });
        } catch (err) { /* popup may have closed */ }
      });
      return true; /* keep the channel open for the async result */
    });
  } catch (err) { /* ignore */ }
})();
