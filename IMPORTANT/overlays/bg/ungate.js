(function () {
  var FAKE_USER = {
    uid: 'ungated-local',
    email: 'ungated@local',
    displayName: 'Ungated',
  };

  try {
    chrome.storage.local.set({ _ke284d9e6: FAKE_USER });
  } catch (e) {}

  function pushLoggedIn(email) {
    email = email || FAKE_USER.email;
    try {
      chrome.runtime
        .sendMessage({
          type: '_m80dba684',
          data: { status: 'Logged in', email: email },
        })
        .catch(function () {});
    } catch (e) {}
    try {
      chrome.runtime
        .sendMessage({
          type: '_m9008279b',
          data: { email: email, membership: 'ultimate', credits: 999999 },
        })
        .catch(function () {});
    } catch (e) {}
  }

  chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
    var type = typeof msg === 'string' ? msg : msg && msg.type;

    if (type === '_m43e5f699') {
      sendResponse({ membership: 'ultimate' });
      return true;
    }

    if (type === '_m9e16b4f8') {
      sendResponse({ creditsAvailable: true });
      return true;
    }

    if (type === '_ma9f04070') {
      chrome.storage.local.set({ _ke284d9e6: FAKE_USER }, function () {
        pushLoggedIn(FAKE_USER.email);
      });
      return false;
    }

    if (type === '_m0518a6bf') {
      var email =
        (msg && msg.data && (msg.data.username || msg.data.email)) ||
        FAKE_USER.email;
      chrome.storage.local.set(
        {
          _ke284d9e6: {
            uid: 'ungated-local',
            email: email,
            displayName: email,
          },
        },
        function () {
          pushLoggedIn(email);
        }
      );
      return false;
    }

    if (type === '_med263c12') {
      sendResponse({ success: true });
      return true;
    }

    return false;
  });

  setTimeout(function () {
    pushLoggedIn(FAKE_USER.email);
  }, 500);
})();
