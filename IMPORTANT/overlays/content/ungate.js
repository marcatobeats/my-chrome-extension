(function () {
  if (globalThis.__ecomsniper_ungated) return;
  globalThis.__ecomsniper_ungated = true;

  var FAKE = {
    membership: 'ultimate',
    creditsAvailable: true,
    credits: 999999,
    email: 'ungated@local',
    status: 'Logged in',
  };

  function unlockDom() {
    try {
      var login = document.getElementById('login_container');
      var features = document.getElementById('user_features_containers');
      var ultimate = document.getElementById('ultimate-features');
      var bulk = document.getElementById('bulk-list');
      var status = document.getElementById('status_text');
      var sub = document.getElementById('subscription_text');
      var credits = document.getElementById('credits_text');

      if (login) login.style.display = 'none';
      if (features) features.style.display = 'block';
      if (ultimate) ultimate.style.display = 'block';
      if (bulk) bulk.style.display = 'block';
      if (status) status.textContent = 'Ready';
      if (sub) {
        sub.textContent = 'ultimate';
        sub.style.display = 'inline';
      }
      if (credits) {
        credits.textContent = 'Credits: 999999';
        credits.style.display = 'inline';
      }

      unlockButtons(document);
    } catch (e) {}
  }

  function unlockButtons(root) {
    if (!root || !root.querySelectorAll) return;
    var nodes = root.querySelectorAll('button, a, input[type="button"], [role="button"]');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var text = (el.innerText || el.textContent || el.value || '').trim();
      if (
        /No Membership|Purchase Membership|Upgrade for access|Please Purchase|contact support|not a member/i.test(
          text
        )
      ) {
        el.disabled = false;
        el.removeAttribute('disabled');
        var cleaned = text
          .replace(/\s*\((?:No Membership|Please Purchase Membership|Upgrade for access)\)\s*/gi, '')
          .replace(/\s*Please Purchase Membership\s*/gi, '')
          .replace(/\s*Upgrade for access\s*/gi, '')
          .replace(/\s*No Membership\s*/gi, '')
          .trim();
        if (cleaned) {
          if (el.tagName === 'INPUT') el.value = cleaned;
          else el.innerHTML = cleaned;
        }
        try {
          el.classList.remove('disabled');
          el.style.pointerEvents = 'auto';
          el.style.opacity = '1';
        } catch (e) {}
      }
    }
  }

  function observeLocks() {
    if (!document.documentElement) return;
    try {
      var obs = new MutationObserver(function (mutations) {
        for (var i = 0; i < mutations.length; i++) {
          var m = mutations[i];
          if (m.type === 'childList') {
            for (var j = 0; j < m.addedNodes.length; j++) {
              var n = m.addedNodes[j];
              if (n.nodeType === 1) unlockButtons(n);
            }
          } else if (m.type === 'characterData' || m.type === 'attributes') {
            var t = m.target;
            if (t && t.nodeType === 1) unlockButtons(t);
            else if (t && t.parentElement) unlockButtons(t.parentElement);
          }
        }
      });
      obs.observe(document.documentElement, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ['disabled', 'class', 'style'],
      });
    } catch (e) {}
  }

  function patchSendMessage() {
    if (!chrome || !chrome.runtime || !chrome.runtime.sendMessage) return;
    if (chrome.runtime.sendMessage.__ungated) return;

    var original = chrome.runtime.sendMessage.bind(chrome.runtime);

    function handle(msg, options, callback) {
      var cb = callback;
      var opts = options;
      if (typeof options === 'function') {
        cb = options;
        opts = undefined;
      }

      var type = typeof msg === 'string' ? msg : msg && msg.type;

      if (type === '_m43e5f699') {
        var r1 = { membership: FAKE.membership };
        if (cb) cb(r1);
        return Promise.resolve(r1);
      }
      if (type === '_m9e16b4f8') {
        var r2 = { creditsAvailable: FAKE.creditsAvailable };
        if (cb) cb(r2);
        return Promise.resolve(r2);
      }
      if (type === '_med263c12') {
        var r3 = { success: true };
        if (cb) cb(r3);
        return Promise.resolve(r3);
      }

      if (opts === undefined) {
        return cb ? original(msg, cb) : original(msg);
      }
      return cb ? original(msg, opts, cb) : original(msg, opts);
    }

    handle.__ungated = true;
    try {
      chrome.runtime.sendMessage = handle;
    } catch (e) {
      try {
        Object.defineProperty(chrome.runtime, 'sendMessage', {
          configurable: true,
          writable: true,
          value: handle,
        });
      } catch (e2) {}
    }
  }

  function patchMembershipFns() {
    try {
      if (typeof globalThis._3e83d1b8b === 'function') {
        globalThis._3e83d1b8b = async function () {
          return 'ultimate';
        };
      }
      if (typeof globalThis._8c9851201 === 'function') {
        globalThis._8c9851201 = async function () {
          return true;
        };
      }
      if (typeof globalThis._9cda36d40 === 'function') {
        globalThis._9cda36d40 = function () {};
      }
      if (typeof globalThis._5e0c7c996 === 'function') {
        globalThis._5e0c7c996 = async function () {
          return { success: true, message: 'ok' };
        };
      }
    } catch (e) {}
  }

  var realAlert = globalThis.alert;
  globalThis.alert = function (msg) {
    try {
      var s = String(msg || '');
      if (
        /member|membership|purchase|upgrade|sniper list|contact support|credits/i.test(
          s
        )
      ) {
        return;
      }
    } catch (e) {}
    return realAlert.apply(this, arguments);
  };

  patchSendMessage();
  patchMembershipFns();
  unlockDom();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      unlockDom();
      observeLocks();
    });
  } else {
    observeLocks();
  }

  var tries = 0;
  var timer = setInterval(function () {
    patchSendMessage();
    patchMembershipFns();
    unlockDom();
    tries += 1;
    if (tries > 80) clearInterval(timer);
  }, 250);

  try {
    chrome.storage.local.set({
      _ke284d9e6: {
        uid: 'ungated-local',
        email: FAKE.email,
        displayName: 'Ungated',
      },
    });
  } catch (e) {}
})();
