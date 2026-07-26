/**
 * DropSync overlay — Product Hunter layout / chrome.
 * Nests vendor UI; does not remove controls or change vendor behavior.
 */
(function () {
  'use strict';

  /* If an older overlay build wrapped these, restore natives before anything else runs */
  var nativeApiFrame = null;

  function getNativeContentWindow() {
    try {
      if (nativeApiFrame && nativeApiFrame.contentWindow) {
        return nativeApiFrame.contentWindow;
      }
      nativeApiFrame = document.createElement('iframe');
      nativeApiFrame.setAttribute('aria-hidden', 'true');
      nativeApiFrame.setAttribute('title', '');
      nativeApiFrame.style.cssText =
        'display:none!important;width:0!important;height:0!important;border:0!important;position:fixed!important;left:-9999px!important;';
      (document.documentElement || document.body).appendChild(nativeApiFrame);
      return nativeApiFrame.contentWindow;
    } catch (err) {
      return null;
    }
  }

  function restoreNativeBrowserApis() {
    /* Pause-aware open gate over a real native open.
       Do not clear __DROPSYNC_PH_PAUSED here — pause/resume owns that flag. */
    installOpenGate();
  }

  var nativeOpenFn = null;

  function captureNativeOpen() {
    if (nativeOpenFn) return nativeOpenFn;
    try {
      var openSrc = Function.prototype.toString.call(window.open);
      if (openSrc.indexOf('[native code]') !== -1) {
        nativeOpenFn = window.open;
        return nativeOpenFn;
      }
    } catch (err) { /* ignore */ }

    var iw = getNativeContentWindow();
    if (iw && typeof iw.open === 'function') {
      nativeOpenFn = function (url, target, features) {
        return iw.open.call(window, url, target, features);
      };
      return nativeOpenFn;
    }
    return null;
  }

  /* Timestamps of tabs opened during a hunt — feeds the smart pause suggestion */
  var huntOpenLog = [];

  function gatedWindowOpen(url, target, features) {
    try {
      if (window.__DROPSYNC_PH_PAUSED) {
        return null;
      }
    } catch (err) { /* ignore */ }
    huntOpenLog.push(Date.now());
    if (huntOpenLog.length > 60) huntOpenLog = huntOpenLog.slice(-40);
    var real = captureNativeOpen();
    if (!real) return null;
    return real.call(window, url, target, features);
  }

  function installOpenGate() {
    captureNativeOpen();
    try {
      try {
        delete window.open;
      } catch (err) { /* ignore */ }
      window.open = gatedWindowOpen;
    } catch (err) { /* ignore */ }
  }

  try {
    window.__DROPSYNC_PH_PAUSED = false;
  } catch (err) { /* ignore */ }

  try {
    restoreNativeBrowserApis();
  } catch (err) { /* ignore */ }

  var nativeAlertFn = null;

  function installSoftAlertInterceptor() {
    if (document.documentElement.dataset.overlayPhAlert === '1') return;
    document.documentElement.dataset.overlayPhAlert = '1';
    try {
      nativeAlertFn = window.alert.bind(window);
    } catch (err) {
      nativeAlertFn = window.alert;
    }
    window.alert = function (message) {
      var text = String(message == null ? '' : message);
      if (
        /search terms have been searched/i.test(text) ||
        /reset the search term position/i.test(text)
      ) {
        try {
          if (typeof handleSearchTermsExhausted === 'function') {
            handleSearchTermsExhausted();
          }
        } catch (err) { /* ignore */ }
        return;
      }
      return nativeAlertFn(message);
    };
  }

  try {
    installSoftAlertInterceptor();
  } catch (err) { /* ignore */ }

  var DISCORD_URL =
    (typeof OVERLAY !== 'undefined' && OVERLAY.discordUrl) ||
    'https://discord.com/invite/fDvnWtcXp';
  var WELCOME_NAME =
    (typeof OVERLAY !== 'undefined' && OVERLAY.welcomeName) || 'George';
  var TEAM_AVATAR =
    (typeof OVERLAY !== 'undefined' && OVERLAY.teamAvatar) ||
    '../IMPORTANT/overlays/shared/dropsync-team-avatar.png';
  var CHATGPT_BASE =
    (typeof OVERLAY !== 'undefined' && OVERLAY.chatgptBaseUrl) ||
    'https://chatgpt.com/';
  var CHATGPT_PARAM =
    (typeof OVERLAY !== 'undefined' && OVERLAY.chatgptPromptParam) || 'dsq';
  var KEYWORD_PROMPT =
    (typeof OVERLAY !== 'undefined' && OVERLAY.productHunterKeywordPrompt) ||
    'Generate 100 short product search keywords for an Amazon-to-eBay product hunter tool. Mix categories that sell well — home, garden, auto parts, toys, tools, kitchen, pets, outdoors. One keyword or short phrase per line. No numbering, no explanations.';
  var THEME_KEY = '_overlay_ph_dark';
  var welcomeDismissed = false;

  function isWelcomeModalOpen() {
    return !!document.getElementById('overlay-ph-welcome');
  }

  function syncPasteClipForWelcome() {
    var open = isWelcomeModalOpen();
    document.body.classList.toggle('overlay-ph-welcome-open', open);
    var clip = document.getElementById('overlay-ph-keywords-clip');
    if (!clip) return;
    clip.classList.toggle('is-muted', open);
    clip.setAttribute('aria-disabled', open ? 'true' : 'false');
    if (open) clip.setAttribute('disabled', 'disabled');
    else clip.removeAttribute('disabled');
  }

  /** Fused center stack → Search left / Results right (clone overlay — layout never animates) */
  function expandPanelsFromCenter(done) {
    var search = document.querySelector('.overlay-ph-panel--search');
    var results = document.querySelector('.overlay-ph-panel--results');
    var workspace = document.querySelector('.overlay-ph-workspace');
    var reduce = false;
    try {
      reduce =
        window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch (err) { /* ignore */ }

    var wasMerged =
      document.body.classList.contains('overlay-ph-welcome-open') ||
      document.body.classList.contains('overlay-ph-panels-merged');

    var splitDone = false;
    var splitAnims = [];

    function panelBox(el) {
      return el.getBoundingClientRect();
    }

    function lockFlyer(el, rect) {
      if (!el || !rect) return;
      el.classList.add('overlay-ph-split-flyer');
      el.style.position = 'fixed';
      el.style.top = rect.top + 'px';
      el.style.left = rect.left + 'px';
      el.style.width = rect.width + 'px';
      el.style.height = rect.height + 'px';
      el.style.margin = '0';
      el.style.transform = 'none';
      el.style.transition = 'none';
    }

    function releaseFlyer(el) {
      if (!el) return;
      el.classList.remove('overlay-ph-split-flyer');
      el.style.position = '';
      el.style.top = '';
      el.style.left = '';
      el.style.width = '';
      el.style.height = '';
      el.style.margin = '';
      el.style.transform = '';
      el.style.transition = '';
    }

    function cancelSplitAnims() {
      splitAnims.forEach(function (anim) {
        try {
          if (anim && typeof anim.cancel === 'function') anim.cancel();
        } catch (err) { /* ignore */ }
      });
      splitAnims = [];
    }

    function finishSplit() {
      if (splitDone) return;
      splitDone = true;
      cancelSplitAnims();
      releaseFlyer(search);
      releaseFlyer(results);
      document.body.classList.remove(
        'overlay-ph-welcome-open',
        'overlay-ph-panels-merged',
        'overlay-ph-panels-splitting'
      );
      syncPasteClipForWelcome();
      window.setTimeout(function () {
        playCtaTypewriterAfterSettle();
      }, 40);
      if (typeof done === 'function') done();
    }

    if (
      reduce ||
      !search ||
      !results ||
      !workspace ||
      !wasMerged ||
      window.innerWidth < 900
    ) {
      finishSplit();
      return;
    }

    var startSearch = panelBox(search);
    var startResults = panelBox(results);

    /* 1. Freeze panels exactly where the merged stack shows them */
    lockFlyer(search, startSearch);
    lockFlyer(results, startResults);

    /* 2. Swap to final grid underneath (panels stay visually frozen) */
    document.body.classList.remove('overlay-ph-welcome-open', 'overlay-ph-panels-merged');
    document.body.classList.add('overlay-ph-panels-splitting');
    syncPasteClipForWelcome();

    /* 3. Measure landing boxes synchronously, then re-freeze at start */
    releaseFlyer(search);
    releaseFlyer(results);
    void workspace.offsetWidth;
    var endSearch = panelBox(search);
    var endResults = panelBox(results);
    lockFlyer(search, startSearch);
    lockFlyer(results, startResults);

    var flightEase = 'cubic-bezier(0.22, 1, 0.36, 1)';
    var flightMs = 720;

    function slideFlyer(el, from, to, radiusFrom) {
      var anim = el.animate(
        [
          {
            top: from.top + 'px',
            left: from.left + 'px',
            width: from.width + 'px',
            height: from.height + 'px',
            borderRadius: radiusFrom,
          },
          {
            top: to.top + 'px',
            left: to.left + 'px',
            width: to.width + 'px',
            height: to.height + 'px',
            borderRadius: '10px',
          },
        ],
        { duration: flightMs, easing: flightEase, fill: 'forwards' }
      );
      splitAnims.push(anim);
      return anim;
    }

    function runSplit() {
      var pending = 2;
      function onLegDone() {
        pending -= 1;
        if (pending > 0) return;
        finishSplit();
      }

      var animSearch = slideFlyer(search, startSearch, endSearch, '14px 14px 0 0');
      var animResults = slideFlyer(results, startResults, endResults, '0 0 14px 14px');

      [animSearch, animResults].forEach(function (anim) {
        if (anim && anim.finished && typeof anim.finished.then === 'function') {
          anim.finished.then(onLegDone).catch(onLegDone);
        } else {
          onLegDone();
        }
      });
    }

    window.requestAnimationFrame(function () {
      window.requestAnimationFrame(runSplit);
    });

    window.setTimeout(finishSplit, flightMs + 150);
  }

  var CTA_BASE_MESSAGE = 'Enter keyword(s) in the text field to get started \uD83D\uDE80';
  var CTA_READY_MESSAGE =
    'Send to Bulk Poster whenever you\u2019re ready! \uD83C\uDF89';
  var ctaHintShownMessage = '';
  var ctaHintTypingMessage = '';
  var ctaTypeTimer = null;

  function prefersReducedMotionCta() {
    try {
      return (
        window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      );
    } catch (err) {
      return false;
    }
  }

  function cancelCtaTyping() {
    if (ctaTypeTimer) {
      window.clearTimeout(ctaTypeTimer);
      ctaTypeTimer = null;
    }
    ctaHintTypingMessage = '';
  }

  function setTransferCtaHintStatic(message) {
    cancelCtaTyping();
    var hint = document.querySelector('.overlay-ph-result-cta-hint');
    if (!hint) return;
    hint.classList.remove('overlay-ph-typewriter');
    message = message || CTA_BASE_MESSAGE;
    hint.textContent = message;
    ctaHintShownMessage = message;
  }

  function typeTransferCtaHint(message) {
    var hint = document.querySelector('.overlay-ph-result-cta-hint');
    if (!hint) return;
    message = message || CTA_BASE_MESSAGE;
    if (message === ctaHintShownMessage && hint.textContent === message) return;
    if (message === ctaHintTypingMessage) return;

    cancelCtaTyping();
    ctaHintTypingMessage = message;
    hint.classList.add('overlay-ph-typewriter');
    hint.textContent = '';

    var chars = message.split('');
    var i = 0;

    function tick() {
      if (i >= chars.length) {
        ctaTypeTimer = null;
        hint.classList.remove('overlay-ph-typewriter');
        ctaHintShownMessage = message;
        ctaHintTypingMessage = '';
        return;
      }
      hint.textContent += chars[i];
      i += 1;
      ctaTypeTimer = window.setTimeout(tick, 18);
    }

    tick();
  }

  function showTransferCtaHint(message) {
    if (prefersReducedMotionCta()) {
      setTransferCtaHintStatic(message);
      return;
    }
    typeTransferCtaHint(message);
  }

  function updateTransferCtaHint() {
    if (
      document.body.classList.contains('overlay-ph-panels-merged') ||
      document.body.classList.contains('overlay-ph-welcome-open') ||
      document.body.classList.contains('overlay-ph-panels-splitting')
    ) {
      return;
    }
    showTransferCtaHint(
      countResultRows() > 0 ? CTA_READY_MESSAGE : CTA_BASE_MESSAGE
    );
  }

  function announceCtaReady() {
    showTransferCtaHint(CTA_READY_MESSAGE);
  }

  function resetCtaHintToBase() {
    showTransferCtaHint(CTA_BASE_MESSAGE);
  }

  function playCtaTypewriterAfterSettle() {
    updateTransferCtaHint();
  }

  function scrubCtaPollutionFromTerms() {
    var ta = document.getElementById('searchTerms');
    if (!ta) return;
    var raw = String(ta.value || '');
    if (
      !/Enter keyword\(s\) in the text field to get started/i.test(raw) &&
      !/Send to Bulk Poster whenever you/i.test(raw)
    ) {
      return;
    }
    var cleaned = raw
      .split(/\r?\n/)
      .filter(function (line) {
        if (/Enter keyword\(s\) in the text field to get started/i.test(line)) return false;
        if (/Send to Bulk Poster whenever you/i.test(line)) return false;
        return true;
      })
      .join('\n')
      .replace(/^\s+|\s+$/g, '');
    if (cleaned === raw) return;
    ta.value = cleaned;
    try {
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      ta.dispatchEvent(new Event('change', { bubbles: true }));
    } catch (err) { /* ignore */ }
  }
  var SPINNER_SVG =
    '<svg class="overlay-ph-spinner-svg" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">' +
    '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-opacity="0.25" stroke-width="3"></circle>' +
    '<path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"></path>' +
    '</svg>';

  /* Crisp stroked icons for panel headers and the brand mark */
  var PH_ICONS = {
    logo:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      '<path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"/>' +
      '</svg>',
    search:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>' +
      '</svg>',
    results:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      '<path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/>' +
      '<path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>' +
      '</svg>',
    settings:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      '<line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/>' +
      '<line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/>' +
      '<line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/>' +
      '<circle cx="12" cy="4" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="14" cy="20" r="2"/>' +
      '</svg>',
    star:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>' +
      '</svg>',
    shield:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      '<path d="M12 22s8-3.6 8-10V5l-8-3-8 3v7c0 6.4 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>' +
      '</svg>',
    block:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      '<circle cx="12" cy="12" r="9"/><path d="m5.7 5.7 12.6 12.6"/>' +
      '</svg>',
    tool:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      '<path d="M14.7 6.3a4.5 4.5 0 0 0-6 5.9L3 18l3 3 5.8-5.7a4.5 4.5 0 0 0 5.9-6L14.5 12l-2.5-2.5z"/>' +
      '</svg>',
    dial:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      '<rect x="2" y="6" width="20" height="12" rx="6"/><circle cx="9" cy="12" r="3"/>' +
      '</svg>',
    trash:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      '<path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/>' +
      '<path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/>' +
      '</svg>',
    /* Discord mark — Bootstrap Icons (MIT) */
    discord:
      '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" focusable="false">' +
      '<path d="M13.545 2.907a13.2 13.2 0 0 0-3.257-1.011.05.05 0 0 0-.052.025c-.141.25-.297.577-.406.833a12.2 12.2 0 0 0-3.658 0 8 8 0 0 0-.412-.833.05.05 0 0 0-.052-.025c-1.125.194-2.22.534-3.257 1.011a.04.04 0 0 0-.021.018C.356 6.024-.213 9.047.066 12.032q.003.022.021.037a13.3 13.3 0 0 0 3.995 2.02.05.05 0 0 0 .056-.019q.463-.63.818-1.329a.05.05 0 0 0-.01-.059l-.018-.011a9 9 0 0 1-1.248-.595.05.05 0 0 1-.02-.066l.015-.019q.127-.095.248-.195a.05.05 0 0 1 .051-.007c2.619 1.196 5.454 1.196 8.041 0a.05.05 0 0 1 .053.007q.121.1.248.195a.05.05 0 0 1-.004.085 8 8 0 0 1-1.249.594.05.05 0 0 0-.03.03.05.05 0 0 0 .003.041c.24.465.515.909.817 1.329a.05.05 0 0 0 .056.019 13.2 13.2 0 0 0 4.001-2.02.05.05 0 0 0 .021-.037c.334-3.451-.559-6.449-2.366-9.106a.03.03 0 0 0-.02-.019m-8.198 7.307c-.789 0-1.438-.724-1.438-1.612s.637-1.613 1.438-1.613c.807 0 1.45.73 1.438 1.613 0 .888-.637 1.612-1.438 1.612m5.316 0c-.788 0-1.438-.724-1.438-1.612s.637-1.613 1.438-1.613c.807 0 1.451.73 1.438 1.613 0 .888-.631 1.612-1.438 1.612"/>' +
      '</svg>',
  };

  function el(tag, className) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    return node;
  }

  function discordLink(className, label) {
    var a = el('a', className);
    a.href = DISCORD_URL;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    var icon = el('span', 'overlay-ph-discord-icon');
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = PH_ICONS.discord;
    a.appendChild(icon);
    a.appendChild(document.createTextNode(label));
    return a;
  }

  function resolveAvatarUrl() {
    try {
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getURL) {
        return chrome.runtime.getURL('IMPORTANT/overlays/shared/dropsync-team-avatar.png');
      }
    } catch (err) { /* ignore */ }
    return TEAM_AVATAR;
  }

  function buildChatGptTipUrl() {
    var base = CHATGPT_BASE;
    if (base.charAt(base.length - 1) !== '/') base += '/';
    var u;
    try {
      u = new URL(base);
    } catch (err) {
      return (
        base +
        '?' +
        CHATGPT_PARAM +
        '=' +
        encodeURIComponent(KEYWORD_PROMPT) +
        '&dsfrom=ph'
      );
    }
    u.searchParams.set(CHATGPT_PARAM, KEYWORD_PROMPT);
    u.searchParams.set('dsfrom', 'ph');
    try {
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getURL) {
        var phPath =
          (typeof OVERLAY !== 'undefined' && OVERLAY.productHunterPath) ||
          'cd534a47/product_finder.html';
        u.searchParams.set('dsret', chrome.runtime.getURL(phPath));
      }
    } catch (err) { /* ignore */ }
    return u.toString();
  }

  var FLOW_KEY = '_overlay_ph_flow';
  var TUTORIAL_DONE_KEY = '_overlay_ph_tutorial_done';
  var COACH_KEY = '_overlay_ph_coach_armed';
  var LAST_TRANSFER_KEY = '_overlay_ph_last_transfer';
  var CLEAR_CONFIRM_MIN = 8;

  /* Clear older permanent “never show tutorial” flags so the tour can return */
  function clearPermanentTutorialBlock() {
    try {
      localStorage.removeItem(TUTORIAL_DONE_KEY);
    } catch (err) { /* ignore */ }
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.remove(TUTORIAL_DONE_KEY);
      }
    } catch (err) { /* ignore */ }
    /* Each page open offers the tour again; skip only dismisses this visit */
    try {
      if (sessionStorage.getItem(FLOW_KEY) === 'done') {
        sessionStorage.removeItem(FLOW_KEY);
      }
    } catch (err) { /* ignore */ }
  }

  function isSessionTutorialDone() {
    try {
      return sessionStorage.getItem(FLOW_KEY) === 'done';
    } catch (err) {
      return false;
    }
  }

  function armCoach() {
    try {
      localStorage.removeItem(COACH_KEY);
    } catch (err) { /* ignore */ }
    try {
      sessionStorage.setItem(COACH_KEY, '1');
    } catch (err) { /* ignore */ }
  }

  function disarmCoach() {
    try {
      sessionStorage.removeItem(COACH_KEY);
    } catch (err) { /* ignore */ }
  }

  function isCoachArmed() {
    try {
      return sessionStorage.getItem(COACH_KEY) === '1';
    } catch (err) {
      return false;
    }
  }

  function setFlowStage(stage, done) {
    try {
      sessionStorage.setItem(FLOW_KEY, stage);
    } catch (err) { /* ignore */ }
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        if (stage === 'done') {
          /* Session-only dismiss — do not permanently hide the tutorial */
          chrome.storage.local.remove([FLOW_KEY, TUTORIAL_DONE_KEY], function () {
            if (done) done();
          });
          return;
        }
        var payload = {};
        payload[FLOW_KEY] = stage;
        chrome.storage.local.set(payload, function () {
          if (done) done();
        });
        return;
      }
    } catch (err) { /* ignore */ }
    if (done) done();
  }

  function getFlowStage(done) {
    if (urlHasBackFlag()) {
      done('returned');
      return;
    }
    var session = 'start';
    try {
      session = sessionStorage.getItem(FLOW_KEY) || 'start';
    } catch (err) { /* ignore */ }

    /* Skip / finish only lasts for this tab session */
    if (session === 'done') {
      done('done');
      return;
    }

    /* Keep ChatGPT handoff working across focus changes */
    if (session === 'awaiting' || session === 'returned') {
      done(session);
      return;
    }

    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.get([FLOW_KEY], function (data) {
          var stored = data && data[FLOW_KEY];
          if (stored === 'awaiting' || stored === 'returned') {
            done(stored);
            return;
          }
          /* Always offer the tour on a fresh visit */
          done('start');
        });
        return;
      }
    } catch (err) { /* ignore */ }
    done('start');
  }

  function urlHasBackFlag() {
    try {
      return new URLSearchParams(window.location.search).get('dsback') === '1';
    } catch (err) {
      return false;
    }
  }

  function scrubBackFlag() {
    try {
      var u = new URL(window.location.href);
      if (!u.searchParams.has('dsback')) return;
      u.searchParams.delete('dsback');
      window.history.replaceState({}, '', u.pathname + (u.search || '') + u.hash);
    } catch (err) { /* ignore */ }
  }

  function showWelcomeModal(forceStage) {
    try {
      var existing = document.getElementById('overlay-ph-welcome');
      if (existing) existing.remove();

      getFlowStage(function (stage) {
        if (forceStage) stage = forceStage;
        if (urlHasBackFlag()) {
          stage = 'returned';
          scrubBackFlag();
          setFlowStage('returned');
        }
        if (stage === 'done') {
          welcomeDismissed = true;
          /* No welcome — settle straight into the two-column layout */
          document.body.classList.remove('overlay-ph-welcome-open', 'overlay-ph-panels-merged');
          syncPasteClipForWelcome();
          window.setTimeout(playCtaTypewriterAfterSettle, 80);
          return;
        }

        var root = el('div', 'overlay-ph-welcome');
        root.id = 'overlay-ph-welcome';
        root.setAttribute('role', 'dialog');
        root.setAttribute('aria-modal', 'true');
        root.setAttribute('aria-labelledby', 'overlay-ph-welcome-title');
        /* Panels already start merged on boot — just mark welcome open */
        document.body.classList.add('overlay-ph-welcome-open', 'overlay-ph-panels-merged');
        syncPasteClipForWelcome();

        var backdrop = el('div', 'overlay-ph-welcome-backdrop');
        var card = el('div', 'overlay-ph-welcome-card');

        var skipBtn = el('button', 'overlay-ph-welcome-skip');
        skipBtn.type = 'button';
        skipBtn.setAttribute('aria-label', 'Skip tutorial');
        skipBtn.textContent = '\u00D7';
        card.appendChild(skipBtn);

        /* —— Page 1: what it is —— */
        var page1 = el('div', 'overlay-ph-welcome-page');
        page1.dataset.page = '1';

        var author = el('div', 'overlay-ph-welcome-author');
        var avatar = el('img', 'overlay-ph-welcome-avatar');
        avatar.src = resolveAvatarUrl();
        avatar.alt = 'DropSync Team';
        avatar.width = 56;
        avatar.height = 56;
        avatar.decoding = 'async';
        avatar.onerror = function () {
          avatar.style.display = 'none';
        };
        var authorText = el('div', 'overlay-ph-welcome-author-text');
        var kicker = el('div', 'overlay-ph-welcome-kicker');
        kicker.textContent = 'From the DropSync Team \uD83D\uDC4B';
        var authorSub = el('div', 'overlay-ph-welcome-author-sub');
        authorSub.textContent = 'Quick tour of Product Hunter';
        authorText.appendChild(kicker);
        authorText.appendChild(authorSub);
        author.appendChild(avatar);
        author.appendChild(authorText);

        var title = el('h2', 'overlay-ph-welcome-title');
        title.id = 'overlay-ph-welcome-title';
        title.textContent = 'Hey ' + WELCOME_NAME + ' — this is Product Hunter';

        var pitch = el('p', 'overlay-ph-welcome-pitch');
        pitch.textContent =
          'Find Amazon products here, send them to Bulk Poster, and list on eBay — simple and fast.';

        var p1 = el('p', 'overlay-ph-welcome-copy overlay-ph-welcome-type');
        p1.setAttribute('aria-live', 'polite');

        var actions1 = el('div', 'overlay-ph-welcome-actions');
        var nextBtn = el('button', 'overlay-ph-welcome-primary');
        nextBtn.type = 'button';
        nextBtn.textContent = 'Next — get keywords from ChatGPT';
        actions1.appendChild(nextBtn);

        page1.appendChild(author);
        page1.appendChild(title);
        page1.appendChild(pitch);
        page1.appendChild(p1);
        page1.appendChild(actions1);

        function typeWelcomeCopy(target, segments, done) {
          var i = 0;
          var cursor = el('span', 'overlay-ph-welcome-cursor');
          cursor.setAttribute('aria-hidden', 'true');
          target.textContent = '';
          target.appendChild(cursor);

          function step() {
            if (i >= segments.length) {
              if (cursor.parentNode) cursor.parentNode.removeChild(cursor);
              if (done) done();
              return;
            }
            var seg = segments[i];
            i += 1;
            if (seg.mark) {
              var mark = el('strong', 'overlay-ph-welcome-term');
              mark.textContent = seg.text;
              target.insertBefore(mark, cursor);
              window.setTimeout(step, 28);
              return;
            }
            var chars = seg.text.split('');
            var c = 0;
            function tick() {
              if (c >= chars.length) {
                window.setTimeout(step, 40);
                return;
              }
              target.insertBefore(document.createTextNode(chars[c]), cursor);
              c += 1;
              window.setTimeout(tick, 16);
            }
            tick();
          }
          step();
        }

        window.setTimeout(function () {
          typeWelcomeCopy(p1, [
            { text: 'Type words like ' },
            { text: 'dollhouse', mark: true },
            { text: ', ' },
            { text: 'garden hose', mark: true },
            { text: ', or ' },
            { text: 'car part', mark: true },
            { text: ' — DropSync finds matching Amazon products for you' },
          ]);
        }, 280);

        /* —— Page 2: required ChatGPT tip (no skip) —— */
        var page2 = el('div', 'overlay-ph-welcome-page');
        page2.dataset.page = '2';

        var stepLabel = el('div', 'overlay-ph-welcome-step');
        stepLabel.textContent = 'Required step';

        var title2 = el('h2', 'overlay-ph-welcome-title');
        title2.id = 'overlay-ph-welcome-title-2';
        title2.textContent = 'Generate your first keyword list';

        var p3 = el('p', 'overlay-ph-welcome-copy');
        p3.textContent = 'Open ChatGPT — DropSync types the prompt for you';

        var tip = el('div', 'overlay-ph-welcome-tip');
        var tipEmoji = el('div', 'overlay-ph-welcome-tip-emoji');
        tipEmoji.setAttribute('aria-hidden', 'true');
        tipEmoji.textContent = '\uD83D\uDD17';
        var tipBody = el('div', 'overlay-ph-welcome-tip-body');
        var tipTitle = el('div', 'overlay-ph-welcome-tip-title');
        tipTitle.textContent = 'Let ChatGPT write your list';
        var tipCopy = el('p', 'overlay-ph-welcome-tip-copy');
        tipCopy.textContent = 'Better keywords find stronger products';
        tipBody.appendChild(tipTitle);
        tipBody.appendChild(tipCopy);
        tip.appendChild(tipEmoji);
        tip.appendChild(tipBody);

        var tipLink = el('a', 'overlay-ph-welcome-primary overlay-ph-welcome-chatgpt-btn');
        tipLink.href = buildChatGptTipUrl();
        tipLink.target = '_blank';
        tipLink.rel = 'noopener noreferrer';
        tipLink.textContent = 'Open ChatGPT and generate keywords \uD83D\uDE80';

        var tipStatus = el('p', 'overlay-ph-welcome-tip-status');
        tipStatus.hidden = true;

        var waitingHero = el('div', 'overlay-ph-welcome-waiting');
        waitingHero.hidden = true;
        var waitingSpinner = el('div', 'overlay-ph-welcome-waiting-spinner');
        waitingSpinner.setAttribute('aria-hidden', 'true');
        waitingSpinner.innerHTML = SPINNER_SVG.replace('width="18" height="18"', 'width="40" height="40"');
        var waitingLabel = el('div', 'overlay-ph-welcome-waiting-label');
        waitingLabel.textContent = 'Getting your keyword list';
        var waitingSub = el('p', 'overlay-ph-welcome-waiting-sub');
        waitingSub.textContent = 'Finish on ChatGPT — DropSync brings you back';
        waitingHero.appendChild(waitingSpinner);
        waitingHero.appendChild(waitingLabel);
        waitingHero.appendChild(waitingSub);

        page2.appendChild(stepLabel);
        page2.appendChild(title2);
        page2.appendChild(p3);
        page2.appendChild(waitingHero);
        page2.appendChild(tip);
        page2.appendChild(tipLink);
        page2.appendChild(tipStatus);

        /* —— Page 3: returned from ChatGPT —— */
        var page3 = el('div', 'overlay-ph-welcome-page');
        page3.dataset.page = '3';

        var stepLabel3 = el('div', 'overlay-ph-welcome-step');
        stepLabel3.textContent = 'You are back';

        var title3 = el('h2', 'overlay-ph-welcome-title');
        title3.id = 'overlay-ph-welcome-title-3';
        title3.textContent = 'Paste your keywords';

        var p5 = el('p', 'overlay-ph-welcome-copy');
        p5.textContent = 'DropSync highlights the box — press Ctrl+V';

        var actions3 = el('div', 'overlay-ph-welcome-actions');
        var readyBtn = el('button', 'overlay-ph-welcome-primary');
        readyBtn.type = 'button';
        readyBtn.textContent = 'Show me where to paste';
        actions3.appendChild(readyBtn);

        page3.appendChild(stepLabel3);
        page3.appendChild(title3);
        page3.appendChild(p5);
        page3.appendChild(actions3);

        var dots = el('div', 'overlay-ph-welcome-dots');
        var dot1 = el('span', 'overlay-ph-welcome-dot');
        var dot2 = el('span', 'overlay-ph-welcome-dot');
        var dot3 = el('span', 'overlay-ph-welcome-dot');
        dots.appendChild(dot1);
        dots.appendChild(dot2);
        dots.appendChild(dot3);

        card.appendChild(page1);
        card.appendChild(page2);
        card.appendChild(page3);
        card.appendChild(dots);
        root.appendChild(backdrop);
        root.appendChild(card);
        document.body.appendChild(root);

        var pages = [page1, page2, page3];
        var dotsList = [dot1, dot2, dot3];
        var titleIds = [
          'overlay-ph-welcome-title',
          'overlay-ph-welcome-title-2',
          'overlay-ph-welcome-title-3',
        ];
        var pageIndex = 0;
        var awaitingChatGpt = false;
        var chatGptDidHide = false;

        function showPage(index) {
          pageIndex = index;
          pages.forEach(function (page, i) {
            var on = i === index;
            page.classList.toggle('is-active', on);
            page.hidden = !on;
            dotsList[i].classList.toggle('is-active', on);
          });
          root.setAttribute('aria-labelledby', titleIds[index]);
        }

        function applyWaitingUi() {
          awaitingChatGpt = true;
          chatGptDidHide = false;
          showPage(1);
          root.classList.add('is-flow-locked', 'is-awaiting-return');
          waitingHero.hidden = false;
          tip.classList.add('is-away');
          tipLink.classList.add('is-away');
          tipEmoji.innerHTML = SPINNER_SVG;
          tipEmoji.classList.add('is-spinning');
          tipTitle.textContent = 'Almost done';
          tipCopy.textContent = 'Copy on ChatGPT — DropSync brings you back';
          tipStatus.hidden = true;
          tipLink.textContent = 'Open ChatGPT and generate keywords \uD83D\uDE80';
          tipLink.setAttribute('aria-disabled', 'true');
        }

        function applyReturnedUi() {
          awaitingChatGpt = false;
          root.classList.remove('is-awaiting-return');
          root.classList.add('is-flow-locked', 'is-paste-step');
          waitingHero.hidden = true;
          tipEmoji.classList.remove('is-spinning');
          tipEmoji.innerHTML = '';
          tipEmoji.textContent = '\u2705';
          showPage(2);
          setFlowStage('returned');
        }

        function finishWelcome() {
          welcomeDismissed = true;
          setFlowStage('done');
          armCoach();
          root.classList.remove('is-flow-locked', 'is-awaiting-return', 'is-paste-step');
          document.removeEventListener('visibilitychange', onVisibilityChange);
          window.removeEventListener('focus', onWindowFocus);
          try {
            if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
              chrome.storage.onChanged.removeListener(onStorageChange);
            }
          } catch (err) { /* ignore */ }
          root.classList.add('is-leaving');
          window.setTimeout(function () {
            if (root.parentNode) root.parentNode.removeChild(root);
            expandPanelsFromCenter(function () {
              showPasteSpotlight();
            });
          }, 160);
        }

        function skipTutorial() {
          welcomeDismissed = true;
          disarmCoach();
          setFlowStage('done');
          root.classList.remove('is-flow-locked', 'is-awaiting-return', 'is-paste-step');
          document.removeEventListener('visibilitychange', onVisibilityChange);
          window.removeEventListener('focus', onWindowFocus);
          try {
            if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
              chrome.storage.onChanged.removeListener(onStorageChange);
            }
          } catch (err) { /* ignore */ }
          hideSpotlight();
          root.classList.add('is-leaving');
          window.setTimeout(function () {
            if (root.parentNode) root.parentNode.removeChild(root);
            expandPanelsFromCenter();
          }, 160);
        }

        function markAwaitingAndLeave() {
          setFlowStage('awaiting');
          applyWaitingUi();
        }

        function onVisibilityChange() {
          if (!awaitingChatGpt) return;
          if (document.visibilityState === 'hidden') {
            chatGptDidHide = true;
            return;
          }
          if (document.visibilityState === 'visible' && chatGptDidHide) {
            applyReturnedUi();
          }
        }

        function onWindowFocus() {
          if (!awaitingChatGpt || !chatGptDidHide) return;
          if (document.visibilityState && document.visibilityState !== 'visible') return;
          applyReturnedUi();
        }

        function onStorageChange(changes, area) {
          if (area !== 'local' || !changes[FLOW_KEY]) return;
          var next = changes[FLOW_KEY].newValue;
          if (next === 'returned') applyReturnedUi();
          if (next === 'done' && root.parentNode) finishWelcome();
        }

        tipLink.addEventListener('click', function () {
          markAwaitingAndLeave();
        });
        nextBtn.addEventListener('click', function () {
          showPage(1);
          window.setTimeout(function () {
            try {
              tipLink.focus();
            } catch (err) { /* ignore */ }
          }, 20);
        });
        readyBtn.addEventListener('click', finishWelcome);
        skipBtn.addEventListener('click', skipTutorial);

        /* No skip: backdrop / escape do nothing while locked */
        backdrop.addEventListener('click', function (e) {
          e.preventDefault();
          if (pageIndex === 0) showPage(1);
        });
        document.addEventListener(
          'keydown',
          function onKey(e) {
            if (e.key !== 'Escape') return;
            e.preventDefault();
            e.stopPropagation();
          },
          true
        );

        document.addEventListener('visibilitychange', onVisibilityChange);
        window.addEventListener('focus', onWindowFocus);
        try {
          if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
            chrome.storage.onChanged.addListener(onStorageChange);
          }
        } catch (err) { /* ignore */ }

        if (stage === 'returned') {
          root.classList.add('is-flow-locked');
          applyReturnedUi();
        } else if (stage === 'awaiting') {
          applyWaitingUi();
        } else {
          showPage(0);
          window.setTimeout(function () {
            try {
              nextBtn.focus();
            } catch (err) { /* ignore */ }
          }, 30);
        }
      });
    } catch (err) {
      if (typeof console !== 'undefined' && console.error) {
        console.error('[product-hunter welcome]', err);
      }
    }
  }

  /* Theme is owned by the global toggle (overlays/shared/theme.js),
     which applies overlay-ph-dark from the shared preference. Only the
     old per-page key gets cleared here. */
  function loadTheme() {
    try {
      localStorage.removeItem(THEME_KEY);
    } catch (err) { /* ignore */ }
  }

  function styleHeader() {
    var existing = document.querySelector('header.overlay-ph-header');
    if (existing) return;

    var h1 = document.querySelector('body > h1');
    var header = el('header', 'overlay-ph-header');

    var brand = el('div', 'overlay-ph-brand');
    var logo = el('span', 'overlay-ph-logo');
    logo.setAttribute('aria-hidden', 'true');
    logo.innerHTML = PH_ICONS.logo;
    brand.appendChild(logo);
    var mark = el('span', 'overlay-ph-mark');
    mark.textContent = 'DropSync';
    var product = el('span', 'overlay-ph-product');
    product.textContent = 'Product Hunter';
    brand.appendChild(mark);
    brand.appendChild(product);

    if (h1) {
      h1.textContent = '';
      h1.appendChild(brand);
      header.appendChild(h1);
    } else {
      var title = el('h1');
      title.appendChild(brand);
      header.appendChild(title);
    }

    var actions = el('div', 'overlay-ph-header-actions');
    actions.appendChild(discordLink('overlay-ph-discord', 'Community'));
    header.appendChild(actions);

    document.body.insertBefore(header, document.body.firstChild);
  }

  /* —— Boot splash + page reveal ——
     Splash covers the raw page while the overlay builds, then fades
     out; the panels rise into place; then the welcome modal may show. */
  function showBootSplash() {
    if (document.getElementById('overlay-ph-splash')) return;
    var splash = el('div', 'overlay-ph-splash');
    splash.id = 'overlay-ph-splash';
    splash.setAttribute('role', 'status');

    var inner = el('div', 'overlay-ph-splash-inner');
    var logo = el('div', 'overlay-ph-splash-logo');
    logo.setAttribute('aria-hidden', 'true');
    logo.innerHTML = PH_ICONS.logo;
    inner.appendChild(logo);
    var spin = el('div', 'overlay-ph-splash-spinner');
    spin.setAttribute('aria-hidden', 'true');
    spin.innerHTML = SPINNER_SVG;
    inner.appendChild(spin);
    var label = el('div', 'overlay-ph-splash-label');
    label.textContent = 'Preparing Product Hunter\u2026';
    inner.appendChild(label);
    splash.appendChild(inner);
    document.body.appendChild(splash);
  }

  var bootSequenceDone = false;

  function finishBootSequence() {
    if (bootSequenceDone) return;
    bootSequenceDone = true;

    var splash = document.getElementById('overlay-ph-splash');
    if (splash) {
      splash.classList.add('is-leaving');
      window.setTimeout(function () {
        if (splash.parentNode) splash.parentNode.removeChild(splash);
      }, 500);
    }

    /* Two frames so the hidden state is committed before transitioning */
    window.requestAnimationFrame(function () {
      window.requestAnimationFrame(function () {
        document.body.classList.add('overlay-ph-reveal');
        document.body.classList.remove('overlay-ph-preveal');
      });
    });

    /* Welcome modal enters once the panels have landed */
    window.setTimeout(function () {
      showWelcomeModal();
    }, 700);
  }

  /* Slim status bar pinned to the bottom — bookends the live strip
     up top so the page doesn't trail off into empty space */
  function ensureFooter() {
    if (document.querySelector('.overlay-ph-footer')) return;

    var footer = el('footer', 'overlay-ph-footer');

    var brand = el('div', 'overlay-ph-footer-brand');
    var logo = el('span', 'overlay-ph-footer-logo');
    logo.setAttribute('aria-hidden', 'true');
    logo.innerHTML = PH_ICONS.logo;
    brand.appendChild(logo);
    var brandName = el('span', 'overlay-ph-footer-name');
    brandName.textContent = 'DropSync';
    brand.appendChild(brandName);
    var brandProduct = el('span', 'overlay-ph-footer-product');
    brandProduct.textContent = 'Product Hunter';
    brand.appendChild(brandProduct);
    footer.appendChild(brand);

    var status = el('div', 'overlay-ph-footer-status');
    var dot = el('span', 'overlay-ph-footer-dot');
    dot.setAttribute('aria-hidden', 'true');
    status.appendChild(dot);
    var statusIdle = el('span', 'overlay-ph-footer-status-idle');
    statusIdle.textContent = 'Ready to hunt';
    status.appendChild(statusIdle);
    var statusBusy = el('span', 'overlay-ph-footer-status-busy');
    statusBusy.textContent = 'Hunting on Amazon\u2026';
    status.appendChild(statusBusy);
    footer.appendChild(status);

    var right = el('div', 'overlay-ph-footer-links');
    var keysBtn = el('button', 'overlay-ph-footer-keys');
    keysBtn.type = 'button';
    keysBtn.title = 'Keyboard shortcuts';
    keysBtn.setAttribute('aria-label', 'Keyboard shortcuts');
    keysBtn.textContent = '?';
    keysBtn.addEventListener('click', function () {
      toggleShortcutSheet();
    });
    right.appendChild(keysBtn);
    var version = '';
    try {
      if (window.chrome && chrome.runtime && chrome.runtime.getManifest) {
        version = chrome.runtime.getManifest().version || '';
      }
    } catch (err) { /* ignore */ }
    if (version) {
      var ver = el('span', 'overlay-ph-footer-version');
      ver.textContent = 'v' + version;
      right.appendChild(ver);
    }
    /* No Community link here — the help guy docks into this corner instead */
    footer.appendChild(right);

    document.body.appendChild(footer);
  }

  function buildBanner() {
    return null;
  }

  function wrapPanel(opts) {
    var panel = el(opts.collapsible ? 'details' : 'section', 'overlay-ph-panel');
    if (opts.collapsible) {
      panel.open = !!opts.open;
      panel.classList.add('overlay-ph-panel-collapse');
    }
    if (opts.tone) panel.classList.add('overlay-ph-panel--' + opts.tone);
    panel.classList.add('overlay-ph-panel-compact');

    var head;
    if (opts.collapsible) {
      head = el('summary', 'overlay-ph-panel-head');
    } else {
      head = el('div', 'overlay-ph-panel-head');
    }

    var text = el('div', 'overlay-ph-panel-head-text');
    var title = el('h2', 'overlay-ph-panel-title');
    if (opts.icon && PH_ICONS[opts.icon]) {
      var titleIcon = el('span', 'overlay-ph-title-icon');
      titleIcon.setAttribute('aria-hidden', 'true');
      titleIcon.innerHTML = PH_ICONS[opts.icon];
      title.appendChild(titleIcon);
    }
    var titleLabel = el('span', 'overlay-ph-title-label');
    titleLabel.textContent = opts.title;
    title.appendChild(titleLabel);
    text.appendChild(title);

    if (opts.hint) {
      var hint = el('span', 'overlay-ph-panel-hint');
      hint.textContent = opts.hint;
      text.appendChild(hint);
    }

    head.appendChild(text);

    if (opts.collapsible) {
      var chevron = el('span', 'overlay-ph-panel-chevron');
      chevron.setAttribute('aria-hidden', 'true');
      head.appendChild(chevron);
    }

    var body = el('div', 'overlay-ph-panel-body');
    if (opts.node) body.appendChild(opts.node);

    panel.appendChild(head);
    panel.appendChild(body);
    return panel;
  }

  function groupResultActions(results) {
    if (!results || results.querySelector('.overlay-ph-result-cta')) return;

    var transfer = document.getElementById('exportResultsToBulk');
    var transferAlt = document.getElementById('exportResultsToProductSub');

    var cta = el('div', 'overlay-ph-result-cta');
    var ctaHint = el('p', 'overlay-ph-result-cta-hint');
    ctaHint.textContent = CTA_BASE_MESSAGE;
    cta.appendChild(ctaHint);
    if (transfer) {
      transfer.textContent = 'Send to Bulk Poster';
      transfer.classList.add('overlay-ph-cta-btn', 'overlay-ph-cta-sheen');
      cta.appendChild(transfer);
    }
    if (transferAlt) {
      transferAlt.classList.add('overlay-ph-cta-btn', 'overlay-ph-cta-btn-alt', 'overlay-ph-cta-hidden');
      cta.appendChild(transferAlt);
    }

    var wrap = el('div', 'overlay-ph-result-actions');
    var total = document.getElementById('totalResults');
    if (total) wrap.appendChild(total);

    var secondary = el('div', 'overlay-ph-result-secondary');
    [
      'clearResults',
      'exportResults',
      'quickFilter',
      'openResults',
      'open-duplicate-skus-10',
      'open-advanced-filter',
    ].forEach(function (id) {
      var btn = document.getElementById(id);
      if (!btn) return;
      if (id === 'clearResults') {
        wrap.appendChild(btn);
      } else {
        secondary.appendChild(btn);
      }
    });
    if (secondary.childNodes.length) wrap.appendChild(secondary);

    var clearBtn = document.getElementById('clearResults');
    if (clearBtn) clearBtn.textContent = 'Clear';
    var exportBtn = document.getElementById('exportResults');
    if (exportBtn) exportBtn.textContent = 'Export';

    var huntStatus = el('div', 'overlay-ph-hunt-status');
    huntStatus.id = 'overlay-ph-hunt-status';
    huntStatus.setAttribute('role', 'status');
    huntStatus.setAttribute('aria-live', 'polite');
    huntStatus.hidden = true;
    var huntSpin = el('span', 'overlay-ph-hunt-status-spinner');
    huntSpin.setAttribute('aria-hidden', 'true');
    huntSpin.innerHTML = SPINNER_SVG;
    var huntText = el('span', 'overlay-ph-hunt-status-text');
    huntText.textContent = 'Grabbing Amazon Products!';
    huntStatus.appendChild(huntSpin);
    huntStatus.appendChild(huntText);
    wrap.appendChild(huntStatus);

    var transferSent = el('div', 'overlay-ph-transfer-sent');
    transferSent.id = 'overlay-ph-transfer-sent';
    transferSent.hidden = true;
    transferSent.setAttribute('role', 'status');
    var transferSentText = el('span', 'overlay-ph-transfer-sent-text');
    transferSent.appendChild(transferSentText);
    var transferSentOpen = el('button', 'overlay-ph-transfer-sent-open');
    transferSentOpen.type = 'button';
    transferSentOpen.textContent = 'Open Bulk Poster';
    transferSent.appendChild(transferSentOpen);
    var transferSentDismiss = el('button', 'overlay-ph-transfer-sent-dismiss');
    transferSentDismiss.type = 'button';
    transferSentDismiss.setAttribute('aria-label', 'Dismiss');
    transferSentDismiss.textContent = '\u00D7';
    transferSent.appendChild(transferSentDismiss);

    var tableWrap = results.querySelector('.textarea-wrapper');
    if (tableWrap) {
      results.insertBefore(wrap, tableWrap);
      tableWrap.insertAdjacentElement('afterend', cta);
      cta.insertAdjacentElement('afterend', transferSent);
    } else {
      results.insertBefore(wrap, results.firstChild);
      results.appendChild(cta);
      results.appendChild(transferSent);
    }

    var progress = results.querySelector('.progress-container');
    if (progress) results.appendChild(progress);
    var filterBox = document.getElementById('filterResultsContainer');
    if (filterBox) results.appendChild(filterBox);
    /* Send bar is the panel footer — always the last thing in the panel */
    results.appendChild(cta);
  }

  function relabelSearchButtons() {
    decorateFindButton(
      document.getElementById('searchTitles'),
      'Find on Amazon',
      'Searching Amazon\u2026'
    );
    decorateFindButton(
      document.getElementById('searchKeywords'),
      'Find by meaning',
      'Searching\u2026'
    );
    var clearTerms = document.getElementById('clearTerms');
    if (clearTerms) clearTerms.textContent = 'Clear';
    var importTerms = document.getElementById('importTerms');
    if (importTerms) importTerms.textContent = 'Import list';
  }

  function decorateFindButton(btn, idleLabel, busyLabel) {
    if (!btn) return;
    btn.dataset.overlayPhIdleLabel = idleLabel;
    btn.dataset.overlayPhBusyLabel = busyLabel || 'Searching\u2026';
    btn.dataset.overlayPhReadyLabel = 'Ready to go!';
    if (btn.dataset.overlayPhChrome === '1') {
      if (!btn.querySelector('.overlay-ph-btn-dots')) {
        var dotsFix = el('span', 'overlay-ph-btn-dots');
        dotsFix.setAttribute('aria-hidden', 'true');
        dotsFix.innerHTML =
          '<span class="overlay-ph-btn-dot"></span>' +
          '<span class="overlay-ph-btn-dot"></span>' +
          '<span class="overlay-ph-btn-dot"></span>';
        var spinEl = btn.querySelector('.overlay-ph-btn-spinner');
        if (spinEl && spinEl.nextSibling) btn.insertBefore(dotsFix, spinEl.nextSibling);
        else btn.insertBefore(dotsFix, btn.firstChild);
      }
      var existingLabel = btn.querySelector('.overlay-ph-btn-label');
      if (
        existingLabel &&
        !btn.classList.contains('is-busy') &&
        !btn.classList.contains('is-ready') &&
        !btn.classList.contains('is-priming')
      ) {
        existingLabel.textContent = idleLabel;
      }
      return;
    }
    btn.dataset.overlayPhChrome = '1';
    btn.classList.add('overlay-ph-find-btn');
    btn.textContent = '';
    var spin = el('span', 'overlay-ph-btn-spinner');
    spin.setAttribute('aria-hidden', 'true');
    spin.innerHTML = SPINNER_SVG;
    var dots = el('span', 'overlay-ph-btn-dots');
    dots.setAttribute('aria-hidden', 'true');
    dots.innerHTML =
      '<span class="overlay-ph-btn-dot"></span>' +
      '<span class="overlay-ph-btn-dot"></span>' +
      '<span class="overlay-ph-btn-dot"></span>';
    var text = el('span', 'overlay-ph-btn-label');
    text.textContent = idleLabel;
    btn.appendChild(spin);
    btn.appendChild(dots);
    btn.appendChild(text);
  }

  var findReadyTimer = null;
  var findReadySettleTimer = null;

  function setFindButtonLabel(btn, label) {
    if (!btn) return;
    var text = btn.querySelector('.overlay-ph-btn-label');
    if (text) text.textContent = label;
  }

  function clearFindReadyTimers() {
    if (findReadyTimer) {
      window.clearTimeout(findReadyTimer);
      findReadyTimer = null;
    }
    if (findReadySettleTimer) {
      window.clearTimeout(findReadySettleTimer);
      findReadySettleTimer = null;
    }
  }

  function resetFindButtonChrome(btn) {
    if (!btn) btn = document.getElementById('searchTitles');
    if (!btn) return;
    btn.classList.remove('is-priming', 'is-ready');
    if (!btn.classList.contains('is-busy')) {
      setFindButtonLabel(btn, btn.dataset.overlayPhIdleLabel || 'Find on Amazon');
    }
  }

  function pulseFindReady(count) {
    var btn = document.getElementById('searchTitles');
    if (!btn || btn.classList.contains('is-busy')) return;

    decorateFindButton(
      btn,
      btn.dataset.overlayPhIdleLabel || 'Find on Amazon',
      btn.dataset.overlayPhBusyLabel || 'Searching Amazon\u2026'
    );

    clearFindReadyTimers();
    btn.classList.remove('is-ready');
    btn.classList.add('is-priming');
    setFindButtonLabel(btn, 'Warming up');

    try {
      btn.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } catch (err) { /* ignore */ }

    findReadyTimer = window.setTimeout(function () {
      findReadyTimer = null;
      if (!btn || btn.classList.contains('is-busy')) return;
      btn.classList.remove('is-priming');
      btn.classList.add('is-ready');
      var readyLabel = btn.dataset.overlayPhReadyLabel || 'Ready to go!';
      if (count && count > 1) {
        readyLabel = 'Ready — ' + count + ' keywords!';
      } else if (count === 1) {
        readyLabel = 'Ready to go!';
      }
      setFindButtonLabel(btn, readyLabel);

      findReadySettleTimer = window.setTimeout(function () {
        findReadySettleTimer = null;
        if (!btn || btn.classList.contains('is-busy')) return;
        /* Keep a soft ready glow, restore the action label */
        setFindButtonLabel(btn, btn.dataset.overlayPhIdleLabel || 'Find on Amazon');
      }, 4200);
    }, 900);
  }

  function bindFindReadyDismiss() {
    var btn = document.getElementById('searchTitles');
    if (!btn || btn.dataset.overlayPhReadyBound === '1') return;
    btn.dataset.overlayPhReadyBound = '1';
    btn.addEventListener('click', function () {
      clearFindReadyTimers();
      btn.classList.remove('is-priming', 'is-ready');
    });
  }

  var huntToastTimer = null;
  var huntIdleTimer = null;
  var huntActive = false;
  var huntLastCount = 0;
  var huntIdleTitle = '';
  var huntTitleTimer = null;
  var HUNT_STATUS_LABEL = 'Grabbing Amazon Products!';

  function ensureHuntStatus() {
    var node = document.getElementById('overlay-ph-hunt-status');
    if (node) return node;

    var wrap = document.querySelector('.overlay-ph-result-actions');
    if (!wrap) return null;

    node = el('div', 'overlay-ph-hunt-status');
    node.id = 'overlay-ph-hunt-status';
    node.setAttribute('role', 'status');
    node.setAttribute('aria-live', 'polite');
    node.hidden = true;

    var spin = el('span', 'overlay-ph-hunt-status-spinner');
    spin.setAttribute('aria-hidden', 'true');
    spin.innerHTML = SPINNER_SVG;

    var text = el('span', 'overlay-ph-hunt-status-text');
    text.textContent = HUNT_STATUS_LABEL;

    node.appendChild(spin);
    node.appendChild(text);
    wrap.appendChild(node);
    return node;
  }

  function setHuntStatusVisible(on) {
    var node = ensureHuntStatus();
    if (!node) return;
    node.hidden = !on;
    node.classList.toggle('is-active', on);
    if (on) updateHuntStatusLabel();
  }

  function truncateLabel(text, max) {
    var s = String(text || '').trim();
    if (s.length <= max) return s;
    return s.slice(0, Math.max(0, max - 1)) + '\u2026';
  }

  function prettyKeyword(term) {
    var s = String(term || '').trim();
    if (!s) return s;
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  function escapeRegExp(text) {
    return String(text || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  /* Extra stems so blocking "playstation" also catches PS5 titles, etc. */
  var BLOCK_ALIASES = {
    playstation: [
      'ps5',
      'ps4',
      'ps3',
      'ps2',
      'psp',
      'ps vita',
      'playstation 5',
      'playstation 4',
      'playstation5',
      'playstation4',
    ],
    xbox: ['xbox one', 'xbox series', 'series x', 'series s'],
    nintendo: ['nintendo switch', 'switch oled'],
  };

  var BLOCKLIST_CACHE_KEY = '_overlay_ph_blocklist';
  var vendorBlockCache = [];

  function normalizeWords(arr) {
    return (arr || [])
      .map(function (line) {
        return String(line || '').trim().toLowerCase();
      })
      .filter(Boolean);
  }

  function readBlockTextarea() {
    var ta = document.getElementById('restricted_words');
    if (!ta) return [];
    return normalizeWords(String(ta.value || '').split(/\r?\n/));
  }

  function saveBlockCache(words) {
    try {
      localStorage.setItem(BLOCKLIST_CACHE_KEY, JSON.stringify(words || []));
    } catch (err) { /* ignore */ }
  }

  function readBlockCache() {
    try {
      var raw = localStorage.getItem(BLOCKLIST_CACHE_KEY);
      if (!raw) return [];
      var arr = JSON.parse(raw);
      return Array.isArray(arr) ? normalizeWords(arr) : [];
    } catch (err) {
      return [];
    }
  }

  /* Pull the vendor's persisted block list out of chrome.storage so it works
     even if the textarea hasn't been rehydrated yet (fresh load / other tab). */
  function refreshVendorBlockCache() {
    try {
      if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) return;
      chrome.storage.local.get(null, function (all) {
        if (!all) return;
        var found = [];
        Object.keys(all).forEach(function (key) {
          if (!/restrict|block|exclud|ban(?:ned)?|forbid|avoid|negativ/i.test(key)) return;
          var v = all[key];
          if (typeof v === 'string') found = found.concat(v.split(/\r?\n|,/));
          else if (Array.isArray(v)) found = found.concat(v);
        });
        vendorBlockCache = normalizeWords(found);
      });
    } catch (err) { /* ignore */ }
  }

  /**
   * Union of every source we trust: the live textarea, our local cache, and the
   * vendor's stored list. Erring toward blocking MORE is intentional — never
   * grab something the user marked as blocked.
   */
  function getBlockedWordsRaw() {
    var live = readBlockTextarea();
    if (live.length) saveBlockCache(live);

    var seen = {};
    var out = [];
    function push(list) {
      for (var i = 0; i < list.length; i += 1) {
        var w = list[i];
        if (!w || seen[w]) continue;
        seen[w] = true;
        out.push(w);
      }
    }
    push(live);
    push(readBlockCache());
    push(vendorBlockCache);
    return out;
  }

  function wireBlockListSync() {
    var ta = document.getElementById('restricted_words');
    if (ta && ta.dataset.overlayPhBlockSync !== '1') {
      ta.dataset.overlayPhBlockSync = '1';
      var onEdit = function () {
        var live = readBlockTextarea();
        /* Only overwrite cache when the box actually has content, so a blank
           box on load never wipes a previously saved list. */
        if (live.length) saveBlockCache(live);
      };
      ta.addEventListener('input', onEdit);
      ta.addEventListener('change', onEdit);
      ta.addEventListener('blur', onEdit);
    }
    refreshVendorBlockCache();
  }

  function expandBlockedToken(word) {
    var w = String(word || '')
      .trim()
      .toLowerCase();
    if (!w) return [];
    var out = [w];
    var seen = {};
    seen[w] = true;

    function add(x) {
      var t = String(x || '')
        .trim()
        .toLowerCase();
      if (!t || seen[t]) return;
      seen[t] = true;
      out.push(t);
    }

    if (BLOCK_ALIASES[w]) {
      BLOCK_ALIASES[w].forEach(add);
    }
    Object.keys(BLOCK_ALIASES).forEach(function (key) {
      var aliases = BLOCK_ALIASES[key];
      if (key === w || aliases.indexOf(w) !== -1) {
        add(key);
        aliases.forEach(add);
      }
    });
    return out;
  }

  function getExpandedBlockList() {
    var raw = getBlockedWordsRaw();
    var seen = {};
    var out = [];
    for (var i = 0; i < raw.length; i += 1) {
      var expanded = expandBlockedToken(raw[i]);
      for (var e = 0; e < expanded.length; e += 1) {
        if (seen[expanded[e]]) continue;
        seen[expanded[e]] = true;
        out.push(expanded[e]);
      }
    }
    return out;
  }

  /* Returns the blocked word that matched, or null. */
  function findBlockListMatch(text) {
    var hay = String(text || '')
      .trim()
      .toLowerCase();
    if (!hay) return null;
    var words = getExpandedBlockList();
    for (var i = 0; i < words.length; i += 1) {
      var w = words[i];
      if (!w) continue;
      if (hay === w) return w;
      try {
        if (new RegExp('(?:^|[^a-z0-9])' + escapeRegExp(w) + '(?:[^a-z0-9]|$)', 'i').test(hay)) {
          return w;
        }
      } catch (err) { /* ignore */ }
      if (
        w.length >= 4 &&
        hay.length >= 4 &&
        Math.abs(hay.length - w.length) <= 2 &&
        (hay.indexOf(w) === 0 || w.indexOf(hay) === 0)
      ) {
        return w;
      }
    }
    return null;
  }

  function textMatchesBlockList(text) {
    return findBlockListMatch(text) !== null;
  }

  function isSearchTermBlocked(term) {
    return textMatchesBlockList(term);
  }

  /**
   * Hard enforce: pull blocked keywords out of the search box BEFORE vendor hunts.
   * Returns { kept, skipped }.
   */
  function enforceBlockedSearchTerms() {
    var ta = document.getElementById('searchTerms');
    if (!ta) return { kept: [], skipped: [] };
    var lines = String(ta.value || '').split(/\r?\n/);
    var kept = [];
    var skipped = [];
    for (var i = 0; i < lines.length; i += 1) {
      var line = lines[i];
      var trimmed = String(line || '').trim();
      if (!trimmed) continue;
      if (isSearchTermBlocked(trimmed)) skipped.push(trimmed);
      else kept.push(trimmed);
    }
    if (skipped.length) {
      ta.value = kept.join('\n');
      try {
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        ta.dispatchEvent(new Event('change', { bubbles: true }));
      } catch (err) { /* ignore */ }
      syncSearchTermCounter();
      resetSearchTermPosition({ to: 0 });
    }
    return { kept: kept, skipped: skipped };
  }

  /* ---- Trust: block-list chip + per-hunt audit ---- */

  var huntAudit = { terms: 0, blockedTerms: 0, purged: 0 };
  var pendingBlockedTerms = 0;

  function ensureBlockChip() {
    var chip = document.getElementById('overlay-ph-block-chip');
    if (chip) return chip;
    /* Slim strip at the top of the Search panel body — the header row
       is already full with the title and the term counter */
    var body = document.querySelector('.overlay-ph-panel--search .overlay-ph-panel-body');
    if (!body) return null;
    chip = el('div', 'overlay-ph-block-chip');
    chip.id = 'overlay-ph-block-chip';
    chip.hidden = true;
    chip.title = 'Your block list filtered keywords or products this session';
    chip.textContent = 'Block list active \u2014 blocked terms are skipped';
    body.insertBefore(chip, body.firstChild);
    return chip;
  }

  function showBlockChip() {
    var chip = ensureBlockChip();
    if (chip) chip.hidden = false;
  }

  /* Lives quietly in the Results header row, next to the count */
  function ensureAuditStrip() {
    var strip = document.getElementById('overlay-ph-audit');
    if (strip) return strip;
    var actions = document.querySelector(
      '.overlay-ph-panel--results .overlay-ph-panel-head-actions'
    );
    if (!actions) return null;
    strip = el('span', 'overlay-ph-audit');
    strip.id = 'overlay-ph-audit';
    strip.setAttribute('role', 'status');
    strip.hidden = true;
    var total = actions.querySelector('#totalResults');
    if (total) actions.insertBefore(strip, total);
    else actions.insertBefore(strip, actions.firstChild);
    return strip;
  }

  function renderHuntAudit() {
    var strip = ensureAuditStrip();
    if (!strip) return;
    var kept = countResultRows();
    var blocked = huntAudit.blockedTerms + huntAudit.purged;
    var terms = huntAudit.terms;
    if (terms <= 0 && kept <= 0 && blocked <= 0) {
      strip.hidden = true;
      return;
    }
    strip.textContent =
      terms + (terms === 1 ? ' term searched' : ' terms searched') +
      ' \u00B7 ' + kept + ' kept \u00B7 ' + blocked + ' blocked';
    strip.hidden = false;
  }

  function hideHuntAudit() {
    var strip = document.getElementById('overlay-ph-audit');
    if (strip) strip.hidden = true;
  }

  function announceSkippedBlockedTerms(skipped) {
    if (!skipped || !skipped.length) return;
    pendingBlockedTerms += skipped.length;
    showBlockChip();
    skipped.slice(0, 4).forEach(function (t) {
      addHuntFeedItem('Skipping blocked term \u2014 ' + prettyKeyword(t), 'skip');
    });
    var sample = skipped
      .slice(0, 3)
      .map(function (t) {
        return prettyKeyword(t);
      })
      .join(', ');
    var more = skipped.length > 3 ? ' +' + (skipped.length - 3) + ' more' : '';
    showHuntToast(
      'Skipped over ' +
        sample +
        more +
        ' — on your block list (removed from hunt)',
      { warn: true }
    );
  }

  var purgeBlockTimer = null;
  var lastPurgeToastAt = 0;

  function getRowTitleText(tr) {
    if (!tr || !tr.children) return '';
    var cells = tr.children;
    if (cells[1]) return String(cells[1].textContent || '').trim();
    return String(tr.textContent || '').trim();
  }

  function clickRowDelete(tr) {
    if (!tr) return false;
    var buttons = tr.querySelectorAll('button');
    for (var i = 0; i < buttons.length; i += 1) {
      if (/delete/i.test(String(buttons[i].textContent || ''))) {
        try {
          buttons[i].click();
          return true;
        } catch (err) { /* ignore */ }
      }
    }
    return false;
  }

  /** Delete any result rows that match the block list (titles / PS5 aliases, etc.). */
  function purgeBlockedResultRows() {
    var table = document.getElementById('productTable');
    if (!table) return 0;
    if (!getBlockedWordsRaw().length) return 0;
    var rows = table.querySelectorAll('tbody tr');
    var removed = 0;
    var matchedWords = [];
    var lastTitle = '';
    for (var i = rows.length - 1; i >= 0; i -= 1) {
      var tr = rows[i];
      if (!tr || tr.dataset.overlayPhBlockPurged === '1') continue;
      var title = getRowTitleText(tr);
      var match = findBlockListMatch(title);
      if (!match) continue;
      if (matchedWords.indexOf(match) === -1) matchedWords.push(match);
      lastTitle = title;
      tr.dataset.overlayPhBlockPurged = '1';
      if (!clickRowDelete(tr)) {
        try {
          if (tr.parentNode) tr.parentNode.removeChild(tr);
        } catch (err) { /* ignore */ }
      }
      removed += 1;
    }
    if (removed > 0) {
      huntAudit.purged += removed;
      showBlockChip();
      syncBulkCtaSheen();
      syncEmptyResultsTip();
      var now = Date.now();
      if (now - lastPurgeToastAt > 2500) {
        lastPurgeToastAt = now;
        var reason =
          ' \u2014 matched blocked word' +
          (matchedWords.length === 1 ? ': ' : 's: ') +
          matchedWords.slice(0, 3).join(', ');
        showHuntToast(
          removed === 1
            ? 'Removed \u201C' + truncateLabel(lastTitle, 40) + '\u201D' + reason
            : 'Removed ' + removed + ' blocked products' + reason,
          { warn: true }
        );
      }
    }
    return removed;
  }

  function schedulePurgeBlockedResults() {
    if (purgeBlockTimer) return;
    purgeBlockTimer = window.setTimeout(function () {
      purgeBlockTimer = null;
      purgeBlockedResultRows();
    }, 60);
  }

  function getActiveKeywordInfo() {
    var list = getSearchTermsList();
    var p = getSearchProgress();
    var total = list.length || p.total || 0;
    if (total <= 0) return null;
    var idx = p.pos;
    if (idx >= total) idx = total - 1;
    if (idx < 0) idx = 0;
    return {
      index: Math.min(idx + 1, total),
      total: total,
      term: list[idx] || '',
      done: p.pos >= total,
    };
  }

  function formatHuntLiveLabel() {
    var info = getActiveKeywordInfo();
    if (!info || !info.term) return HUNT_STATUS_LABEL;
    return (
      info.index +
      ' of ' +
      info.total +
      ' — ' +
      truncateLabel(info.term, 36)
    );
  }

  function updateHuntStatusLabel() {
    var node = ensureHuntStatus();
    if (node) {
      var text = node.querySelector('.overlay-ph-hunt-status-text');
      if (text) text.textContent = formatHuntLiveLabel();
    }
    publishHuntChrome();
  }

  /* Push hunt telemetry to the background (badge, progress toast, HUD, groups) */
  var huntChromePublishTimer = null;

  function publishHuntChrome(immediate) {
    function send() {
      huntChromePublishTimer = null;
      try {
        if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.sendMessage) {
          return;
        }
        var p = getSearchProgress();
        var info = getActiveKeywordInfo();
        chrome.runtime.sendMessage({
          type: 'overlay-hunt-state',
          state: {
            source: 'hunter',
            active: !!huntActive,
            paused: !!huntPaused,
            pct: p.pct | 0,
            pos: p.pos | 0,
            total: p.words || p.total || 0,
            products: countResultRows(),
            term: info && info.term ? info.term : '',
            label: huntActive
              ? formatHuntLiveLabel()
              : huntPaused
                ? 'Paused'
                : '',
          },
        });
      } catch (err) { /* ignore */ }
    }

    if (immediate) {
      if (huntChromePublishTimer) {
        clearTimeout(huntChromePublishTimer);
        huntChromePublishTimer = null;
      }
      send();
      return;
    }
    if (huntChromePublishTimer) return;
    huntChromePublishTimer = window.setTimeout(send, 280);
  }

  function setHuntDoneUi(on) {
    try {
      document.body.classList.toggle('overlay-ph-hunt-done', !!on);
    } catch (err) { /* ignore */ }
    var btn = document.getElementById('overlay-ph-hunt-again');
    if (btn) btn.hidden = !on;
  }

  function syncEmptyResultsTip() {
    var tip = document.getElementById('overlay-ph-empty-tip');
    if (!tip) return;
    var empty = countResultRows() === 0 && !huntActive;
    tip.hidden = !empty;
  }

  function ensureEmptyResultsState(scroll) {
    if (!scroll) return null;
    var tip = document.getElementById('overlay-ph-empty-tip');
    if (tip) return tip;
    tip = el('div', 'overlay-ph-empty-state');
    tip.id = 'overlay-ph-empty-tip';
    tip.setAttribute('aria-hidden', 'true');
    var shrug = el('div', 'overlay-ph-empty-shrug');
    shrug.textContent = '\u00AF\\_(\u30C4)_/\u00AF';
    var title = el('p', 'overlay-ph-empty-title');
    title.textContent = 'No products yet';
    var sub = el('p', 'overlay-ph-empty-sub');
    sub.textContent = 'Products appear here as DropSync finds them';
    tip.appendChild(shrug);
    tip.appendChild(title);
    tip.appendChild(sub);
    scroll.insertBefore(tip, scroll.firstChild);
    return tip;
  }

  /* ---- Hunt live feed: soft activity stream while hunting ---- */

  var HUNT_FEED_MAX = 4;

  function ensureHuntFeed() {
    var feed = document.getElementById('overlay-ph-hunt-feed');
    if (feed) return feed.querySelector('.overlay-ph-hunt-feed-items');
    /* Floating popup card, bottom right — out of the results table */
    feed = el('div', 'overlay-ph-hunt-feed');
    feed.id = 'overlay-ph-hunt-feed';
    feed.setAttribute('role', 'status');
    feed.setAttribute('aria-live', 'polite');

    var head = el('div', 'overlay-ph-hunt-feed-head');
    var pulse = el('span', 'overlay-ph-hunt-feed-pulse');
    pulse.setAttribute('aria-hidden', 'true');
    head.appendChild(pulse);
    var title = el('span', 'overlay-ph-hunt-feed-title');
    title.textContent = 'Live hunt feed';
    head.appendChild(title);
    feed.appendChild(head);

    var items = el('div', 'overlay-ph-hunt-feed-items');
    feed.appendChild(items);
    document.body.appendChild(feed);
    return items;
  }

  function addHuntFeedItem(text, kind) {
    var items = ensureHuntFeed();
    if (!items) return;
    var item = el('div', 'overlay-ph-hunt-feed-item' + (kind ? ' is-' + kind : ''));
    var dot = el('span', 'overlay-ph-hunt-feed-dot');
    dot.setAttribute('aria-hidden', 'true');
    item.appendChild(dot);
    var span = el('span', 'overlay-ph-hunt-feed-text');
    span.textContent = text;
    item.appendChild(span);
    items.insertBefore(item, items.firstChild);
    while (items.childElementCount > HUNT_FEED_MAX) {
      items.removeChild(items.lastChild);
    }
  }

  function clearHuntFeed() {
    var feed = document.getElementById('overlay-ph-hunt-feed');
    if (feed) {
      var items = feed.querySelector('.overlay-ph-hunt-feed-items');
      if (items) items.innerHTML = '';
    }
  }

  /* Note freshly landed products in the feed (max two per batch to stay calm) */
  function feedFoundProducts(nodes) {
    var noted = 0;
    for (var i = 0; i < nodes.length && noted < 2; i += 1) {
      var node = nodes[i];
      if (!node || node.nodeType !== 1) continue;
      var rows =
        node.tagName === 'TR' ? [node] : node.querySelectorAll ? node.querySelectorAll('tr') : [];
      for (var r = 0; r < rows.length && noted < 2; r += 1) {
        var title = getRowTitleText(rows[r]);
        if (!title || textMatchesBlockList(title)) continue;
        addHuntFeedItem('Found ' + truncateLabel(title, 48) + '\u2026', 'found');
        noted += 1;
      }
    }
  }

  /* ---- Smart pause suggestion: many tabs or a stalled hunt ---- */

  var huntPauseSuggested = false;
  var lastHuntActivityAt = 0;

  function hidePauseSuggestion() {
    var bar = document.getElementById('overlay-ph-pause-suggest');
    if (bar && bar.parentNode) bar.parentNode.removeChild(bar);
  }

  function showPauseSuggestion(message) {
    if (document.getElementById('overlay-ph-pause-suggest')) return;
    var bar = el('div', 'overlay-ph-pause-suggest');
    bar.id = 'overlay-ph-pause-suggest';
    bar.setAttribute('role', 'status');

    var text = el('span', 'overlay-ph-pause-suggest-text');
    text.textContent = message;
    bar.appendChild(text);

    var pauseBtn = el('button', 'overlay-ph-pause-suggest-btn');
    pauseBtn.type = 'button';
    pauseBtn.textContent = 'Pause hunt';
    pauseBtn.addEventListener('click', function () {
      hidePauseSuggestion();
      var vendorPause = document.getElementById('pause_button');
      if (vendorPause && !vendorPause.disabled) vendorPause.click();
      else pauseHunt();
    });
    bar.appendChild(pauseBtn);

    var dismiss = el('button', 'overlay-ph-pause-suggest-dismiss');
    dismiss.type = 'button';
    dismiss.setAttribute('aria-label', 'Dismiss');
    dismiss.textContent = '\u00D7';
    dismiss.addEventListener('click', hidePauseSuggestion);
    bar.appendChild(dismiss);

    document.body.appendChild(bar);
    window.requestAnimationFrame(function () {
      bar.classList.add('is-visible');
    });
  }

  function maybeSuggestPause() {
    if (!huntActive || huntPaused || huntPauseSuggested) return;
    var now = Date.now();
    var recentOpens = 0;
    for (var i = huntOpenLog.length - 1; i >= 0; i -= 1) {
      if (now - huntOpenLog[i] <= 30000) recentOpens += 1;
      else break;
    }
    if (recentOpens >= 10) {
      huntPauseSuggested = true;
      showPauseSuggestion(
        'Amazon is opening a lot of tabs — pausing gives your browser a breather'
      );
      return;
    }
    if (lastHuntActivityAt && now - lastHuntActivityAt > 45000) {
      huntPauseSuggested = true;
      showPauseSuggestion(
        'Results look stalled — you can pause and resume when Amazon settles down'
      );
    }
  }

  /* ---- Best of this hunt: top picks by reviews and rank signals ---- */

  function removeBestOfHunt() {
    var node = document.getElementById('overlay-ph-best');
    if (node && node.parentNode) node.parentNode.removeChild(node);
  }

  function renderBestOfHunt() {
    removeBestOfHunt();
    var table = document.getElementById('productTable');
    var results = document.querySelector('.result-container');
    if (!table || !results) return;
    var rows = Array.prototype.slice.call(table.querySelectorAll('tbody tr'));
    if (rows.length < 2) return;

    var scored = rows
      .map(function (tr) {
        return {
          tr: tr,
          title: getRowTitleText(tr),
          score: scoreProductRow(tr),
          reviews: tr.children[3] ? parseLeadingNumber(tr.children[3].textContent) : 0,
        };
      })
      .filter(function (s) {
        return !!s.title;
      });
    if (!scored.length) return;
    scored.sort(function (a, b) {
      return b.score - a.score || b.reviews - a.reviews;
    });
    var top = scored.slice(0, 3);

    var card = el('div', 'overlay-ph-best');
    card.id = 'overlay-ph-best';

    var head = el('div', 'overlay-ph-best-head');
    var title = el('span', 'overlay-ph-best-title');
    title.textContent = 'Best of this hunt';
    head.appendChild(title);
    var dismiss = el('button', 'overlay-ph-best-dismiss');
    dismiss.type = 'button';
    dismiss.setAttribute('aria-label', 'Dismiss');
    dismiss.textContent = '\u00D7';
    dismiss.addEventListener('click', removeBestOfHunt);
    head.appendChild(dismiss);
    card.appendChild(head);

    var list = el('ol', 'overlay-ph-best-list');
    top.forEach(function (s) {
      var li = el('li', 'overlay-ph-best-item');
      var name = el('span', 'overlay-ph-best-name');
      name.textContent = truncateLabel(s.title, 64);
      li.appendChild(name);
      var meta = [];
      if (s.tr.children[2]) {
        var price = String(s.tr.children[2].textContent || '')
          .replace(/^\s*price\s*/i, '')
          .trim();
        if (price) meta.push(price);
      }
      if (s.reviews) meta.push(s.reviews + ' reviews');
      if (meta.length) {
        var m = el('span', 'overlay-ph-best-meta');
        m.textContent = meta.join(' \u00B7 ');
        li.appendChild(m);
      }
      list.appendChild(li);
    });
    card.appendChild(list);

    /* Pinned at the top of the results box — scrolls with the products,
       never inflates the panel past the Settings column */
    var scroll = results.querySelector('.overlay-ph-results-scroll');
    if (scroll) scroll.insertBefore(card, scroll.firstChild);
    else results.appendChild(card);
  }

  function startHuntTabTitle() {
    if (!huntIdleTitle) huntIdleTitle = document.title || 'Product Hunter';
    if (huntTitleTimer) clearInterval(huntTitleTimer);
    huntTitleTimer = null;
    /* Static title — animating every 220ms was burning main-thread time */
    document.title = '\u25D0 ' + HUNT_STATUS_LABEL;
  }

  function stopHuntTabTitle() {
    if (huntTitleTimer) {
      clearInterval(huntTitleTimer);
      huntTitleTimer = null;
    }
    if (huntIdleTitle) document.title = huntIdleTitle;
  }

  function ensureHuntToast() {
    var node = document.getElementById('overlay-ph-hunt-toast');
    if (node) return node;
    node = el('div', 'overlay-ph-hunt-toast');
    node.id = 'overlay-ph-hunt-toast';
    node.setAttribute('role', 'status');
    node.setAttribute('aria-live', 'polite');
    var spin = el('span', 'overlay-ph-hunt-toast-spinner');
    spin.setAttribute('aria-hidden', 'true');
    spin.innerHTML = SPINNER_SVG;
    var text = el('span', 'overlay-ph-hunt-toast-text');
    node.appendChild(spin);
    node.appendChild(text);
    document.body.appendChild(node);
    return node;
  }

  function showHuntToast(message, opts) {
    opts = opts || {};
    var node = ensureHuntToast();
    var text = node.querySelector('.overlay-ph-hunt-toast-text');
    if (text && text.textContent !== message) text.textContent = message;
    node.classList.toggle('is-busy', !!opts.busy);
    node.classList.toggle('is-ok', !!opts.ok);
    node.classList.toggle('is-warn', !!opts.warn);
    if (!node.classList.contains('is-visible')) node.classList.add('is-visible');
    if (huntToastTimer) clearTimeout(huntToastTimer);
    if (!opts.sticky) {
      huntToastTimer = setTimeout(function () {
        node.classList.remove('is-visible');
      }, opts.ok || opts.warn ? 3200 : 5000);
    }
  }

  function hideHuntToastSoon() {
    var node = document.getElementById('overlay-ph-hunt-toast');
    if (!node) return;
    if (huntToastTimer) clearTimeout(huntToastTimer);
    huntToastTimer = setTimeout(function () {
      node.classList.remove('is-visible', 'is-busy');
    }, 2800);
  }

  function setFindButtonsBusy(on) {
    ['searchTitles', 'searchKeywords'].forEach(function (id) {
      var btn = document.getElementById(id);
      if (!btn) return;
      if (on) {
        clearFindReadyTimers();
        btn.classList.remove('is-priming', 'is-ready');
      }
      btn.classList.toggle('is-busy', on);
      btn.setAttribute('aria-busy', on ? 'true' : 'false');
      var label = btn.querySelector('.overlay-ph-btn-label');
      if (!label) return;
      label.textContent = on
        ? btn.dataset.overlayPhBusyLabel || 'Searching\u2026'
        : btn.dataset.overlayPhIdleLabel || label.textContent;
    });
    document.body.classList.toggle('overlay-ph-hunting', on);
    setHuntStatusVisible(on);
    if (on) startHuntTabTitle();
    else stopHuntTabTitle();
  }

  function countResultRows() {
    var tbody = document.querySelector('#productTable tbody');
    if (!tbody) return 0;
    return tbody.childElementCount || tbody.children.length || 0;
  }

  var sheenSyncQueued = false;
  function syncBulkCtaSheen() {
    if (sheenSyncQueued) return;
    sheenSyncQueued = true;
    /* setTimeout, not rAF: animation frames pause while the tab is
       backgrounded during a hunt, which kept the send button muted
       until 100% even though products had already landed */
    window.setTimeout(function () {
      sheenSyncQueued = false;
      var btn = document.getElementById('exportResultsToBulk');
      var cta = document.querySelector('.overlay-ph-result-cta');
      var has = countResultRows() > 0;
      if (btn) {
        if (btn.classList.contains('is-sheen-active') !== has) {
          btn.classList.toggle('is-sheen-active', has);
        }
      }
      if (cta) {
        if (cta.classList.contains('has-products') !== has) {
          cta.classList.toggle('has-products', has);
          if (has) playCue('ready');
        }
      }
      if (document.body.classList.contains('overlay-ph-has-results') !== has) {
        document.body.classList.toggle('overlay-ph-has-results', has);
      }
      syncEmptyResultsTip();
      updateTransferCtaHint();
    });
  }

  function formatProgressPercent(raw) {
    var text = String(raw || '').trim();
    if (!text || /nan/i.test(text)) return '';
    var match = text.match(/(-?[\d.]+)/);
    if (!match) return '';
    var n = Math.round(parseFloat(match[1]));
    if (!isFinite(n)) return '';
    if (n < 0) n = 0;
    if (n > 100) n = 100;
    return n + '%';
  }

  var polishingProgress = false;
  var progressPolishTimer = null;
  var lastProgressNice = '';

  function polishProgressUiLight() {
    if (polishingProgress) return;
    var labelSpan = document.querySelector('.progress-container > p .progress-percentage');
    var barFill =
      document.querySelector('#progress-bar .progress-percentage') ||
      document.querySelector('#progress-bar > span');
    if (!labelSpan && !barFill) return;

    polishingProgress = true;
    try {
      var raw = '';
      if (labelSpan && labelSpan.textContent) raw = labelSpan.textContent;
      else if (barFill && barFill.textContent) raw = barFill.textContent;
      else if (barFill && barFill.style && barFill.style.width) raw = barFill.style.width;

      var nice = formatProgressPercent(raw);
      if (!nice || nice === lastProgressNice) {
        if (barFill && barFill.textContent) barFill.textContent = '';
        return;
      }
      lastProgressNice = nice;
      if (labelSpan) labelSpan.textContent = nice;
      if (barFill) {
        if (barFill.textContent) barFill.textContent = '';
        if (!barFill.style.width) barFill.style.width = nice;
      }
    } finally {
      polishingProgress = false;
    }
  }

  function scheduleProgressPolish() {
    if (progressPolishTimer) return;
    progressPolishTimer = window.setTimeout(function () {
      progressPolishTimer = null;
      polishProgressUiLight();
    }, huntActive ? 400 : 120);
  }

  function ensureProgressLabelOnce() {
    var container = document.querySelector('.progress-container');
    if (!container) return;
    container.classList.add('overlay-ph-progress');
    var labelRow = container.querySelector(':scope > p');
    if (!labelRow || labelRow.dataset.overlayPhProgLabel === '1') return;
    labelRow.dataset.overlayPhProgLabel = '1';
    var existing = labelRow.querySelector('.progress-percentage');
    var value = existing ? existing.textContent : '';
    labelRow.textContent = '';
    var title = el('span', 'overlay-ph-progress-title');
    title.textContent = 'Hunt progress';
    var span = el('span', 'progress-percentage');
    span.textContent = formatProgressPercent(value) || '';
    labelRow.appendChild(title);
    labelRow.appendChild(span);
  }

  function watchProgressUi() {
    var container = document.querySelector('.progress-container');
    if (!container || container.dataset.overlayPhProgWatch === '1') return;
    container.dataset.overlayPhProgWatch = '1';
    ensureProgressLabelOnce();
    polishProgressUiLight();
    if (typeof MutationObserver === 'undefined') return;
    var obs = new MutationObserver(function () {
      scheduleProgressPolish();
    });
    obs.observe(container, {
      subtree: true,
      characterData: true,
      childList: true,
      attributes: true,
      attributeFilter: ['style'],
    });
  }

  function countSearchWords() {
    var ta = document.getElementById('searchTerms');
    if (!ta) return 0;
    return String(ta.value || '')
      .split(/\r?\n/)
      .map(function (line) {
        return line.trim();
      })
      .filter(Boolean).length;
  }

  function isLoadingVisible() {
    var loading = document.getElementById('loadingBarContainer');
    if (!loading) return false;
    if (loading.hidden) return false;
    if (loading.classList.contains('hidden')) return false;
    var styleAttr = loading.getAttribute('style') || '';
    if (/display\s*:\s*none/i.test(styleAttr)) return false;
    if (/visibility\s*:\s*hidden/i.test(styleAttr)) return false;
    try {
      var cs = window.getComputedStyle(loading);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') {
        return false;
      }
    } catch (err) { /* ignore */ }
    /* No explicit show style and zero size → treat as hidden */
    if (!styleAttr && loading.offsetHeight === 0 && loading.offsetWidth === 0) {
      return false;
    }
    return true;
  }

  function getSearchProgress() {
    var words = countSearchWords();
    var posEl = document.getElementById('searchTermPosition');
    var totalEl = document.getElementById('searchTermTotal');
    var pos = posEl ? parseInt(posEl.value, 10) : 0;
    if (!isFinite(pos) || pos < 0) pos = 0;
    var total = 0;
    if (totalEl) {
      total = parseInt(String(totalEl.textContent || '').replace(/[^\d]/g, ''), 10) || 0;
    }
    if (total <= 0) total = words;
    var pct = 0;
    var label = document.querySelector('.progress-container > p .progress-percentage');
    if (label) {
      var m = String(label.textContent || '').match(/(\d+)/);
      if (m) pct = parseInt(m[1], 10) || 0;
    }
    var bar =
      document.querySelector('#progress-bar .progress-percentage') ||
      document.querySelector('#progress-bar > span');
    if (bar && bar.style && bar.style.width) {
      var wm = String(bar.style.width).match(/(\d+)/);
      if (wm) pct = Math.max(pct, parseInt(wm[1], 10) || 0);
    }
    return { pos: pos, total: total, words: words, pct: pct };
  }

  var lastToastCount = -1;
  var toastThrottleTimer = null;
  var huntWatchTimer = null;
  var huntStartedAt = 0;
  var huntStartPos = 0;
  var huntSawProgress = false;

  function isHuntFinished() {
    var elapsed = huntStartedAt ? Date.now() - huntStartedAt : 0;
    /* Never declare finished in the first several seconds — vendor is still opening Amazon */
    if (elapsed < 8000) return false;

    var p = getSearchProgress();
    if (p.pos > huntStartPos) huntSawProgress = true;

    /* Require real movement through keywords, not a stale 3/3 from last run */
    if (huntSawProgress && p.total > 0 && p.pos >= p.total) return true;
    if (huntSawProgress && p.words > 0 && p.pos >= p.words) return true;
    if (huntSawProgress && p.pct >= 100 && elapsed > 10000) return true;
    return false;
  }

  function clearHuntBusyChrome() {
    document.body.classList.remove('overlay-ph-perf', 'overlay-ph-hunting', 'overlay-ph-hunt-paused');
    setFindButtonsBusy(false);
    setHuntStatusVisible(false);
    var findBtn = document.getElementById('searchTitles');
    if (findBtn) {
      findBtn.classList.remove('is-busy', 'is-paused-wait', 'is-priming', 'is-ready');
      findBtn.setAttribute('aria-busy', 'false');
      var label = findBtn.querySelector('.overlay-ph-btn-label');
      if (label) {
        label.textContent = findBtn.dataset.overlayPhIdleLabel || 'Find on Amazon';
      }
    }
    var toast = document.getElementById('overlay-ph-hunt-toast');
    if (toast) {
      toast.classList.remove('is-busy');
    }
    stopHuntTabTitle();
  }

  function hideHuntToastNow() {
    var node = document.getElementById('overlay-ph-hunt-toast');
    if (!node) return;
    if (huntToastTimer) clearTimeout(huntToastTimer);
    node.classList.remove('is-visible', 'is-busy');
  }

  function fireInputEvents(node) {
    if (!node) return;
    try {
      node.dispatchEvent(new Event('input', { bubbles: true }));
      node.dispatchEvent(new Event('change', { bubbles: true }));
    } catch (err) { /* ignore */ }
  }

  function resetHuntProgressBar() {
    lastProgressNice = '';
    var labelSpan = document.querySelector('.progress-container > p .progress-percentage');
    if (labelSpan) labelSpan.textContent = '0%';

    var barFill =
      document.querySelector('#progress-bar .progress-percentage') ||
      document.querySelector('#progress-bar > span');
    if (barFill) {
      barFill.textContent = '';
      barFill.style.width = '0%';
    }

    document.querySelectorAll('.progress-container .progress-percentage').forEach(function (node) {
      if (node.closest && node.closest('#progress-bar')) return;
      if (node === labelSpan) return;
      if ((node.textContent || '').trim()) node.textContent = '0%';
    });
  }

  function resetSearchTermPosition(opts) {
    opts = opts || {};
    var pos = document.getElementById('searchTermPosition');
    if (!pos) return false;
    var next = opts.to == null ? 0 : opts.to;
    pos.value = String(next);
    fireInputEvents(pos);
    return true;
  }

  function setSearchTermTotalDisplay(n) {
    var totalEl = document.getElementById('searchTermTotal');
    if (totalEl) totalEl.textContent = String(Math.max(0, n | 0));
  }

  /**
   * Keep position/total honest with the keyword box.
   * Empty box → always 0/0 (and 0% progress). Fixes browser form restore
   * leaving a stale position like 8/0 after reload.
   */
  function syncSearchTermCounter() {
    var words = countSearchWords();
    setSearchTermTotalDisplay(words);

    var pos = document.getElementById('searchTermPosition');
    if (!pos) return;
    var cur = parseInt(pos.value, 10);
    if (!isFinite(cur) || cur < 0) cur = 0;

    if (words <= 0) {
      if (String(pos.value) !== '0') resetSearchTermPosition({ to: 0 });
      if (!huntActive) resetHuntProgressBar();
      return;
    }

    /* Impossible leftover (e.g. 8 keywords gone → still at 8) */
    if (!huntActive && cur > words) {
      resetSearchTermPosition({ to: 0 });
    }
  }

  function wireSearchTermCounterSync() {
    if (document.body.dataset.overlayPhTermSync === '1') return;
    document.body.dataset.overlayPhTermSync = '1';

    var pos = document.getElementById('searchTermPosition');
    if (pos) {
      pos.setAttribute('autocomplete', 'off');
      pos.setAttribute('data-lpignore', 'true');
    }

    var ta = document.getElementById('searchTerms');
    if (ta) {
      ta.setAttribute('autocomplete', 'off');
      var onTerms = function () {
        syncSearchTermCounter();
      };
      ta.addEventListener('input', onTerms);
      ta.addEventListener('change', onTerms);
      ta.addEventListener('paste', function () {
        window.setTimeout(onTerms, 0);
      });
    }

    /* Beat Chrome form restore / vendor hydration */
    syncSearchTermCounter();
    [50, 200, 600, 1500].forEach(function (ms) {
      window.setTimeout(syncSearchTermCounter, ms);
    });
  }

  function resetHuntSearchState(opts) {
    opts = opts || {};
    resetSearchTermPosition({ to: 0 });
    setSearchTermTotalDisplay(countSearchWords());
    resetHuntProgressBar();
    huntStartPos = 0;
    huntSawProgress = false;
    lastToastCount = -1;
    if (opts.clearBusy) clearHuntBusyChrome();
    if (opts.toast) {
      showHuntToast(opts.toast, { ok: true });
    }
  }

  function needsSearchPositionReset() {
    var p = getSearchProgress();
    if (p.total <= 0 && p.words <= 0) return false;
    var limit = p.total > 0 ? p.total : p.words;
    return p.pos >= limit;
  }

  function prepareFreshHunt() {
    if (needsSearchPositionReset()) {
      resetHuntSearchState({ clearBusy: false });
    }
  }

  function handleSearchTermsExhausted() {
    resetHuntSearchState({ clearBusy: true });
    setHuntDoneUi(true);
    syncEmptyResultsTip();
    showHuntToast('All keywords done — ready when you are. Tap Hunt again.', {
      ok: true,
    });
  }

  function beginHunt() {
    try {
      restoreNativeBrowserApis();
    } catch (err) { /* ignore */ }

    /* Safety net if capture missed — never hunt blocked keywords */
    var enforced = enforceBlockedSearchTerms();
    if (enforced.skipped.length) announceSkippedBlockedTerms(enforced.skipped);

    var words = countSearchWords();
    if (words <= 0) {
      showHuntToast(
        enforced.skipped.length
          ? 'All keywords are on your block list — nothing to hunt.'
          : 'Add a few words first — then DropSync can hunt on Amazon',
        { warn: true }
      );
      clearHuntBusyChrome();
      return;
    }
    prepareFreshHunt();
    huntStartPos = 0;
    huntSawProgress = false;
    huntStartedAt = Date.now();
    huntActive = true;
    huntPaused = false;
    huntAudit = {
      terms: countSearchWords(),
      blockedTerms: pendingBlockedTerms,
      purged: 0,
    };
    pendingBlockedTerms = 0;
    huntPauseSuggested = false;
    huntOpenLog = [];
    lastHuntActivityAt = Date.now();
    hideHuntAudit();
    hidePauseSuggestion();
    removeBestOfHunt();
    /* Feed is cleared at hunt end — skip notes logged just before this
       (capture handler) must survive into the visible hunt window */
    try {
      window.__DROPSYNC_PH_PAUSED = false;
    } catch (err) { /* ignore */ }
    applyHuntPauseUi(false);
    setHuntDoneUi(false);
    huntLastCount = countResultRows();
    lastToastCount = huntLastCount;
    lastProgressNice = '';
    document.body.classList.add('overlay-ph-perf');
    setFindButtonsBusy(true);
    updateHuntStatusLabel();
    /* Live progress shows in the Results header pill — no floating toast */
    hideHuntToastNow();
    celebrateHuntStart();
    startHuntCompletionWatch();
    syncEmptyResultsTip();
    schedulePurgeBlockedResults();
    publishHuntChrome(true);
  }

  /* Kick-off moment: confetti burst + a pop on the Find button so
     starting a hunt feels like something, not just a spinner */
  function celebrateHuntStart() {
    try {
      if (window.OverlayCelebrate && window.OverlayCelebrate.confetti) {
        /* Full-length burst — 1400ms was ending mid-fall */
        window.OverlayCelebrate.confetti(3200);
      }
    } catch (err) { /* ignore */ }
    var btn = document.getElementById('searchTitles');
    if (!btn) return;
    btn.classList.remove('overlay-ph-hunt-kickoff');
    /* Restart the animation even on back-to-back hunts */
    void btn.offsetWidth;
    btn.classList.add('overlay-ph-hunt-kickoff');
    window.setTimeout(function () {
      btn.classList.remove('overlay-ph-hunt-kickoff');
    }, 900);
  }

  function noteHuntProgress() {
    if (!huntActive) return;
    schedulePurgeBlockedResults();
    var n = countResultRows();
    if (n > huntLastCount) {
      huntSawProgress = true;
      huntLastCount = n;
      lastHuntActivityAt = Date.now();
    }
    var p = getSearchProgress();
    if (p.pos > huntStartPos) huntSawProgress = true;

    updateHuntStatusLabel();

    if (isHuntFinished()) {
      endHunt();
      return;
    }
  }

  function endHunt() {
    if (!huntActive && !document.body.classList.contains('overlay-ph-hunting')) {
      clearHuntBusyChrome();
      return;
    }
    huntActive = false;
    huntPaused = false;
    try {
      window.__DROPSYNC_PH_PAUSED = false;
    } catch (err) { /* ignore */ }
    applyHuntPauseUi(false);
    document.body.classList.remove('overlay-ph-perf');
    if (huntIdleTimer) clearTimeout(huntIdleTimer);
    huntIdleTimer = null;
    if (huntWatchTimer) {
      clearInterval(huntWatchTimer);
      huntWatchTimer = null;
    }
    if (toastThrottleTimer) {
      clearTimeout(toastThrottleTimer);
      toastThrottleTimer = null;
    }

    clearHuntBusyChrome();
    purgeBlockedResultRows();
    syncBulkCtaSheen();
    decorateResultRows(document.getElementById('productTable'));
    scheduleProgressPolish();
    setHuntDoneUi(true);
    syncEmptyResultsTip();
    hidePauseSuggestion();
    clearHuntFeed();
    renderHuntAudit();
    renderBestOfHunt();

    var n = countResultRows();
    hideHuntToastNow();
    if (n > 0) {
      playCue('complete');
      showHuntToast('Hunt complete — ' + n + ' products ready.', { ok: true });
    } else {
      showHuntToast('Hunt complete — no products found. Try different keywords.', {
        warn: true,
      });
    }
    hideHuntToastSoon();
    publishHuntChrome(true);
  }

  function startHuntCompletionWatch() {
    if (huntWatchTimer) clearInterval(huntWatchTimer);
    huntFeedLastPos = -1;
    huntWatchTimer = window.setInterval(function () {
      if (!huntActive) {
        clearInterval(huntWatchTimer);
        huntWatchTimer = null;
        return;
      }
      var p = getSearchProgress();
      if (p.pos > huntStartPos) huntSawProgress = true;
      updateHuntStatusLabel();
      /* Live feed: note each keyword as the vendor moves through the list */
      if (p.pos !== huntFeedLastPos) {
        huntFeedLastPos = p.pos;
        lastHuntActivityAt = Date.now();
        var info = getActiveKeywordInfo();
        if (info && info.term && !info.done) {
          addHuntFeedItem(
            'Searching \u201C' + truncateLabel(info.term, 34) + '\u201D (' +
              info.index + ' of ' + info.total + ')',
            'term'
          );
        }
      }
      maybeSuggestPause();
      if (isHuntFinished()) endHunt();
    }, 1000);
  }

  var rowWorkQueued = false;
  var pendingRowNodes = [];

  function queueRowWork(addedNodes) {
    if (addedNodes && addedNodes.length) {
      for (var i = 0; i < addedNodes.length; i += 1) {
        pendingRowNodes.push(addedNodes[i]);
      }
    }
    if (rowWorkQueued) return;
    rowWorkQueued = true;
    window.setTimeout(function () {
      rowWorkQueued = false;
      var batch = pendingRowNodes;
      pendingRowNodes = [];
      if (!huntActive) {
        decorateResultNodes(batch);
        decorateResultRows(document.getElementById('productTable'));
      } else {
        /* During hunt: only mark cards lightly, no label DOM inserts */
        decorateResultNodesLight(batch);
        feedFoundProducts(batch);
      }
      noteHuntProgress();
      schedulePurgeBlockedResults();
      /* Unmute the send button the moment products land — even mid-hunt */
      syncBulkCtaSheen();
    }, huntActive ? 500 : 80);
  }

  function wireHuntResetControls() {
    function bindReset(id, toastMsg) {
      var btn = document.getElementById(id);
      if (!btn || btn.dataset.overlayPhResetWired === '1') return;
      btn.dataset.overlayPhResetWired = '1';

      if (id === 'clearResults') {
        btn.addEventListener(
          'click',
          function (e) {
            if (window.__overlayPhSkipClearConfirm) return;
            var n = countResultRows();
            if (n >= CLEAR_CONFIRM_MIN) {
              var ok = window.confirm(
                'Clear ' + n + ' products from results? This cannot be undone.'
              );
              if (!ok) {
                e.preventDefault();
                e.stopImmediatePropagation();
              }
            }
          },
          true
        );
      }

      btn.addEventListener(
        'click',
        function () {
          window.setTimeout(function () {
            resetHuntSearchState({
              clearBusy: true,
              toast: toastMsg,
            });
            /* Progress is back at 0% — hide the finished-hunt bar too */
            setHuntDoneUi(false);
            hideHuntAudit();
            removeBestOfHunt();
            clearHuntFeed();
            syncBulkCtaSheen();
            syncEmptyResultsTip();
            /* Results are gone — drop the count off the extension icon */
            publishHuntChrome(true);
          }, 0);
        },
        false
      );
    }

    bindReset('clearResults', 'Search reset — ready to hunt again.');
    bindReset('clearTerms', 'Keywords cleared — position reset.');
  }

  function watchHuntFeedback() {
    if (document.body.dataset.overlayPhHuntWatch === '1') return;
    document.body.dataset.overlayPhHuntWatch = '1';

    ['searchTitles', 'searchKeywords'].forEach(function (id) {
      var btn = document.getElementById(id);
      if (!btn || btn.dataset.overlayPhHuntWired === '1') return;
      btn.dataset.overlayPhHuntWired = '1';
      /* Capture: strip block-listed keywords BEFORE vendor starts Amazon hunt */
      btn.addEventListener(
        'click',
        function (e) {
          try {
            restoreNativeBrowserApis();
          } catch (err) { /* ignore */ }
          var enforced = enforceBlockedSearchTerms();
          if (enforced.skipped.length) {
            announceSkippedBlockedTerms(enforced.skipped);
          }
          if (!enforced.kept.length) {
            e.preventDefault();
            e.stopImmediatePropagation();
            showHuntToast(
              enforced.skipped.length
                ? 'All keywords are on your block list — nothing to hunt.'
                : 'Add a few words first — then DropSync can hunt on Amazon',
              { warn: true }
            );
            return;
          }
          prepareFreshHunt();
        },
        true
      );
      btn.addEventListener(
        'click',
        function () {
          window.setTimeout(beginHunt, 0);
        },
        false
      );
    });

    wireHuntResetControls();
    wireSearchTermCounterSync();
    wireBlockListSync();
    wireTransferSentBanner();
    syncEmptyResultsTip();
    restoreLastTransferBanner();

    var tbody = document.querySelector('#productTable tbody');
    if (tbody && typeof MutationObserver !== 'undefined') {
      var rowObs = new MutationObserver(function (mutations) {
        var added = [];
        for (var m = 0; m < mutations.length; m += 1) {
          var nodes = mutations[m].addedNodes;
          for (var n = 0; n < nodes.length; n += 1) {
            added.push(nodes[n]);
          }
        }
        queueRowWork(added);
      });
      /* childList only — subtree thrash was freezing the page */
      rowObs.observe(tbody, { childList: true, subtree: false });
    }

    var loading = document.getElementById('loadingBarContainer');
    if (loading && typeof MutationObserver !== 'undefined') {
      var loadObs = new MutationObserver(function () {
        if (!huntActive) return;
        if (isLoadingVisible()) huntSawProgress = true;
      });
      loadObs.observe(loading, {
        attributes: true,
        attributeFilter: ['style', 'class', 'hidden'],
        childList: false,
        subtree: false,
      });
    }

    watchProgressUi();
    syncBulkCtaSheen();

    var pos = document.getElementById('searchTermPosition');
    if (pos && pos.dataset.overlayPhPosWatch !== '1') {
      pos.dataset.overlayPhPosWatch = '1';
      var onPos = function () {
        if (!huntActive) return;
        var p = getSearchProgress();
        if (p.pos > huntStartPos) huntSawProgress = true;
        if (isHuntFinished()) endHunt();
      };
      pos.addEventListener('input', onPos);
      pos.addEventListener('change', onPos);
    }
  }

  function enhanceResultsCards(results) {
    if (!results) return;
    var table = document.getElementById('productTable');
    if (!table || table.dataset.overlayPhCards === '1') return;
    table.dataset.overlayPhCards = '1';
    table.classList.add('overlay-ph-result-table');

    var host = table.parentElement;
    var scroll = el('div', 'overlay-ph-results-scroll');
    if (host) {
      host.insertBefore(scroll, table);
      scroll.appendChild(table);
    }
    ensureEmptyResultsState(scroll);

    var progress = results.querySelector('.progress-container');
    if (progress) {
      progress.classList.add('overlay-ph-progress');
      results.appendChild(progress);
    }

    var filterBox = document.getElementById('filterResultsContainer');
    if (filterBox) results.appendChild(filterBox);

    decorateResultRows(table);
    /* Row observer lives in watchHuntFeedback — do not double-observe */
  }

  function decorateResultNodesLight(nodes) {
    for (var i = 0; i < nodes.length; i += 1) {
      var node = nodes[i];
      if (!node || node.nodeType !== 1) continue;
      var rows =
        node.tagName === 'TR' ? [node] : node.querySelectorAll ? node.querySelectorAll('tr') : [];
      for (var r = 0; r < rows.length; r += 1) {
        var tr = rows[r];
        if (tr.dataset.overlayPhCard === '1') continue;
        tr.dataset.overlayPhCard = 'pending';
        tr.classList.add('overlay-ph-result-card');
      }
    }
  }

  function decorateResultNodes(nodes) {
    for (var i = 0; i < nodes.length; i += 1) {
      var node = nodes[i];
      if (!node || node.nodeType !== 1) continue;
      if (node.tagName === 'TR') decorateOneResultRow(node);
      else if (node.querySelectorAll) {
        var rows = node.querySelectorAll('tr');
        for (var r = 0; r < rows.length; r += 1) decorateOneResultRow(rows[r]);
      }
    }
  }

  function decorateOneResultRow(tr) {
    if (!tr || tr.tagName !== 'TR') return;
    if (tr.dataset.overlayPhCard !== '1') {
      tr.dataset.overlayPhCard = '1';
      tr.classList.add('overlay-ph-result-card');

      var cells = tr.children;
      if (cells[2] && !cells[2].querySelector('.overlay-ph-meta-label')) {
        var priceLabel = el('span', 'overlay-ph-meta-label');
        priceLabel.textContent = 'Price';
        cells[2].classList.add('overlay-ph-meta');
        cells[2].insertBefore(priceLabel, cells[2].firstChild);
      }
      if (cells[3] && !cells[3].querySelector('.overlay-ph-meta-label')) {
        var revLabel = el('span', 'overlay-ph-meta-label');
        revLabel.textContent = 'Reviews';
        cells[3].classList.add('overlay-ph-meta');
        cells[3].insertBefore(revLabel, cells[3].firstChild);
      }
      if (cells[5]) cells[5].classList.add('overlay-ph-card-actions');
      if (cells[6]) cells[6].classList.add('overlay-ph-card-compare');
    }
    markGoodProductRow(tr);
  }

  function parseLeadingNumber(text) {
    var m = String(text || '')
      .replace(/,/g, '')
      .match(/(\d+(?:\.\d+)?)/);
    return m ? parseFloat(m[1]) : 0;
  }

  function scoreProductRow(tr) {
    var cells = tr.children;
    var score = 0;
    var reviews = cells[3] ? parseLeadingNumber(cells[3].textContent) : 0;
    if (reviews >= 50 && reviews <= 2500) score += 2;
    else if (reviews >= 15 && reviews < 50) score += 1;
    else if (reviews > 8000) score -= 1;

    var compare = cells[6] ? String(cells[6].textContent || '') : '';
    if (/amazon'?s?\s*choice|best\s*seller/i.test(compare)) score += 2;
    var rankMatch = compare.match(
      /(?:bsr|#|sales\s*rank)[^\d]{0,12}([\d,]+)/i
    );
    if (rankMatch) {
      var rank = parseInt(String(rankMatch[1]).replace(/,/g, ''), 10) || 0;
      if (rank > 0 && rank <= 80000) score += 2;
      else if (rank > 0 && rank <= 250000) score += 1;
    }
    if (/(?:profit|margin|roi)/i.test(compare) && /[\d$%]/.test(compare)) {
      score += 1;
    }
    return score;
  }

  function markGoodProductRow(tr) {
    if (!tr) return;
    var score = scoreProductRow(tr);
    var isGood = score >= 3;
    tr.classList.toggle('overlay-ph-row-good', isGood);
    var existing = tr.querySelector('.overlay-ph-good-badge');
    if (isGood) {
      if (!existing) {
        var badge = el('span', 'overlay-ph-good-badge');
        badge.textContent = 'Strong pick';
        var titleCell = tr.children[1] || tr.children[0];
        if (titleCell) titleCell.insertBefore(badge, titleCell.firstChild);
        else tr.appendChild(badge);
      }
    } else if (existing && existing.parentNode) {
      existing.parentNode.removeChild(existing);
    }
  }

  function decorateResultRows(table) {
    if (!table) return;
    var rows = table.querySelectorAll('tbody tr');
    for (var i = 0; i < rows.length; i += 1) {
      decorateOneResultRow(rows[i]);
    }
  }

  function groupSearchActions(search) {
    if (!search || search.querySelector('.overlay-ph-search-actions')) return;

    var toolbar = el('div', 'overlay-ph-search-actions');
    var primary = el('div', 'overlay-ph-search-primary');
    var secondary = el('div', 'overlay-ph-search-secondary');
    var count = el('div', 'overlay-ph-search-count');

    ['searchTitles'].forEach(function (id) {
      var btn = document.getElementById(id);
      if (btn) primary.appendChild(btn);
    });

    var huntControls = el('div', 'overlay-ph-hunt-controls');
    /* Keep the vendor wrapper so any delegated pause/resume listeners still fire */
    var pauseWrap = document.getElementById('pause_resume_buttons');
    var pauseBtn = document.getElementById('pause_button');
    var resumeBtn = document.getElementById('resume_button');
    if (pauseWrap) {
      pauseWrap.classList.add('overlay-ph-hunt-controls-inner');
      pauseWrap.hidden = false;
      if (pauseBtn) {
        pauseBtn.textContent = 'Pause hunt';
        pauseBtn.classList.add('overlay-ph-hunt-control');
        pauseBtn.type = 'button';
      }
      if (resumeBtn) {
        resumeBtn.textContent = 'Resume hunt';
        resumeBtn.classList.add('overlay-ph-hunt-control');
        resumeBtn.type = 'button';
      }
      huntControls.appendChild(pauseWrap);
    } else {
      if (pauseBtn) {
        pauseBtn.textContent = 'Pause hunt';
        pauseBtn.classList.add('overlay-ph-hunt-control');
        huntControls.appendChild(pauseBtn);
      }
      if (resumeBtn) {
        resumeBtn.textContent = 'Resume hunt';
        resumeBtn.classList.add('overlay-ph-hunt-control');
        huntControls.appendChild(resumeBtn);
      }
    }
    if (huntControls.childNodes.length) primary.appendChild(huntControls);
    wireHuntPauseResume();

    ['searchKeywords', 'clearTerms', 'importTerms', 'generateRandomWords', 'openKeywordTool'].forEach(
      function (id) {
        var btn = document.getElementById(id);
        if (btn) secondary.appendChild(btn);
      }
    );

    var pos = document.getElementById('searchTermPosition');
    var totalSpan = document.getElementById('searchTermTotal');
    if (pos) {
      var nodes = [];
      var cur = pos;
      while (cur) {
        var next = cur.nextSibling;
        if (
          cur !== pos &&
          cur.nodeType === 1 &&
          (cur.tagName === 'BUTTON' ||
            cur.tagName === 'TEXTAREA' ||
            cur.tagName === 'DIV' ||
            cur.classList.contains('textarea-wrapper'))
        ) {
          break;
        }
        nodes.push(cur);
        if (cur === totalSpan) {
          if (next && next.nodeType === 3) nodes.push(next);
          break;
        }
        cur = next;
      }
      nodes.forEach(function (n) {
        count.appendChild(n);
      });
    }

    toolbar.appendChild(primary);
    toolbar.appendChild(secondary);
    if (count.childNodes.length) toolbar.appendChild(count);
    search.appendChild(toolbar);

    var total = document.getElementById('totalSearchTerms');
    if (total) {
      total.classList.add('overlay-ph-search-total');
      if (count.childNodes.length) count.appendChild(total);
      else toolbar.appendChild(total);
    }

    var loading = document.getElementById('loadingBarContainer');
    if (loading) search.appendChild(loading);

    var ta = document.getElementById('searchTerms');
    if (ta) {
      ta.rows = 3;
      ta.setAttribute('rows', '3');
      ta.setAttribute(
        'placeholder',
        'Paste keywords here — one search term per line\n(dog toothpaste, hiking socks, \u2026)'
      );
    }
    wireSearchTermCounterSync();
    relabelSearchButtons();
    bindFindReadyDismiss();
    installKeywordsPasteGate();
  }

  function syncFindMuted() {
    var ready = countSearchWords() > 0;
    var unlocked = document.body.classList.contains('overlay-ph-keywords-unlocked');
    var gateOpen = !unlocked;
    var muted = gateOpen || !ready;
    document.body.classList.toggle('overlay-ph-has-keywords', ready);
    document.body.classList.toggle('overlay-ph-keywords-locked', gateOpen);
    var findBtn = document.getElementById('searchTitles');
    if (findBtn) {
      findBtn.classList.toggle('is-muted', muted);
      findBtn.setAttribute('aria-disabled', muted ? 'true' : 'false');
      if (muted) findBtn.setAttribute('disabled', 'disabled');
      else findBtn.removeAttribute('disabled');
    }
  }

  /** First-run gate: big “Paste keywords” dropzone until clipboard / unlock (same idea as Bulk Poster). */
  function installKeywordsPasteGate() {
    var ta = document.getElementById('searchTerms');
    if (!ta || document.getElementById('overlay-ph-keywords-zone')) return;

    var wrap = ta.closest('.textarea-wrapper') || ta.parentElement;
    if (!wrap || !wrap.parentNode) return;

    var main = el('div', 'overlay-ph-keywords-main');
    wrap.parentNode.insertBefore(main, wrap);
    main.appendChild(wrap);
    wrap.classList.add('overlay-ph-keywords-wrap');

    var zone = el('div', 'overlay-ph-keywords-zone');
    zone.id = 'overlay-ph-keywords-zone';
    zone.setAttribute('role', 'group');
    zone.setAttribute('aria-label', 'Paste search keywords');

    var icon = el('div', 'overlay-ph-keywords-zone-icon');
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML =
      '<svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">' +
      '<rect x="10" y="8" width="28" height="34" rx="4" stroke="currentColor" stroke-width="1.75"/>' +
      '<path d="M18 16h12M18 22h12M18 28h8" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/>' +
      '<circle cx="34" cy="34" r="10" fill="var(--ds-card, #fff)" stroke="currentColor" stroke-width="1.75"/>' +
      '<path d="M34 29v10M29 34h10" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/>' +
      '</svg>';

    var title = el('div', 'overlay-ph-keywords-zone-title');
    title.textContent = 'Paste keywords here';
    var sub = el('p', 'overlay-ph-keywords-zone-sub');
    sub.textContent = 'One search term per line — then Find on Amazon.';

    var actions = el('div', 'overlay-ph-keywords-zone-actions');
    var clipBtn = el('button', 'overlay-ph-keywords-clip');
    clipBtn.type = 'button';
    clipBtn.id = 'overlay-ph-keywords-clip';
    clipBtn.textContent = 'Paste from clipboard';
    actions.appendChild(clipBtn);

    zone.appendChild(icon);
    zone.appendChild(title);
    zone.appendChild(sub);
    zone.appendChild(actions);
    main.insertBefore(zone, wrap);

    var gates = el('div', 'overlay-ph-keywords-gates');
    gates.setAttribute('aria-hidden', 'true');
    gates.innerHTML =
      '<div class="overlay-ph-keywords-gate is-left"></div>' +
      '<div class="overlay-ph-keywords-gate is-right"></div>';
    main.appendChild(gates);

    var unlocking = false;

    function lockSearchPanelForUnlock() {
      var panel = document.querySelector('.overlay-ph-panel--search');
      var actions = document.querySelector('.overlay-ph-search-actions');
      if (!panel || !actions) return;
      actions.classList.add('overlay-ph-search-actions-preunlock');
      document.body.classList.add('overlay-ph-keywords-unlocking');
      void panel.offsetHeight;
      panel.style.minHeight = panel.offsetHeight + 'px';
    }

    function releaseSearchPanelUnlockLock() {
      var panel = document.querySelector('.overlay-ph-panel--search');
      var actions = document.querySelector('.overlay-ph-search-actions');
      if (panel) panel.style.minHeight = '';
      if (actions) actions.classList.remove('overlay-ph-search-actions-preunlock');
    }

    function prefersReducedMotionGate() {
      try {
        return (
          window.matchMedia &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches
        );
      } catch (err) {
        return false;
      }
    }

    function finishKeywordsUnlock(done) {
      unlocking = false;
      releaseSearchPanelUnlockLock();
      document.body.classList.add('overlay-ph-keywords-unlocked');
      document.body.classList.remove(
        'overlay-ph-keywords-locked',
        'overlay-ph-keywords-unlocking',
        'overlay-ph-keywords-gates-open'
      );
      scrubCtaPollutionFromTerms();
      syncFindMuted();
      try {
        if (typeof ta.focus === 'function') {
          ta.focus({ preventScroll: true });
        }
      } catch (err) {
        try {
          ta.focus();
        } catch (err2) { /* ignore */ }
      }
      if (typeof done === 'function') done();
    }

    /** Side doors open over the dropzone, then the keyword field shows. */
    function unlockKeywordsGate(done, opts) {
      opts = opts || {};
      if (document.body.classList.contains('overlay-ph-keywords-unlocked')) {
        scrubCtaPollutionFromTerms();
        syncFindMuted();
        if (typeof done === 'function') done();
        return;
      }
      if (unlocking) return;

      if (opts.instant || prefersReducedMotionGate()) {
        finishKeywordsUnlock(done);
        return;
      }

      unlocking = true;
      lockSearchPanelForUnlock();
      window.requestAnimationFrame(function () {
        window.requestAnimationFrame(function () {
          document.body.classList.add('overlay-ph-keywords-gates-open');
        });
      });
      window.setTimeout(function () {
        finishKeywordsUnlock(done);
      }, 580);
    }

    function sanitizeKeywordClipboard(text) {
      return String(text || '')
        .split(/\r?\n/)
        .filter(function (line) {
          var t = line.trim();
          if (!t) return false;
          if (/Enter keyword\(s\) in the text field to get started/i.test(t)) return false;
          if (/Send to Bulk Poster whenever you/i.test(t)) return false;
          return true;
        })
        .join('\n')
        .replace(/^\s+|\s+$/g, '');
    }

    function applyClipboardText(text) {
      var incoming = sanitizeKeywordClipboard(text);
      if (!incoming) {
        clipBtn.textContent = 'Clipboard empty \u2014 type below';
        window.setTimeout(function () {
          clipBtn.textContent = 'Paste from clipboard';
        }, 1800);
        return;
      }
      var prev = sanitizeKeywordClipboard(ta.value);
      ta.value = prev ? prev + '\n' + incoming : incoming;
      try {
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        ta.dispatchEvent(new Event('change', { bubbles: true }));
      } catch (err) { /* ignore */ }
      syncSearchTermCounter();
      syncFindMuted();
      clipBtn.textContent = 'Pasted';
      window.setTimeout(function () {
        clipBtn.textContent = 'Paste from clipboard';
      }, 1200);
    }

    function pasteKeywordsFromClipboard() {
      /* Dead while welcome tutorial modal is up */
      if (isWelcomeModalOpen() || document.body.classList.contains('overlay-ph-welcome-open')) {
        return;
      }
      if (unlocking) return;

      var pending = null;
      var clipSettled = false;
      var gateSettled = false;

      function maybeApply() {
        if (!gateSettled || !clipSettled) return;
        if (pending === null) {
          clipBtn.textContent = 'Paste or type below';
          window.setTimeout(function () {
            clipBtn.textContent = 'Paste from clipboard';
          }, 1800);
          try {
            ta.focus();
          } catch (err) { /* ignore */ }
          return;
        }
        applyClipboardText(pending);
        try {
          ta.focus();
        } catch (err) { /* ignore */ }
      }

      unlockKeywordsGate(function () {
        gateSettled = true;
        maybeApply();
      });

      if (navigator.clipboard && navigator.clipboard.readText) {
        navigator.clipboard.readText().then(
          function (text) {
            pending = text;
            clipSettled = true;
            maybeApply();
          },
          function () {
            pending = null;
            clipSettled = true;
            maybeApply();
          }
        );
        return;
      }
      pending = null;
      clipSettled = true;
      maybeApply();
    }

    clipBtn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      if (clipBtn.disabled || clipBtn.classList.contains('is-muted')) return;
      pasteKeywordsFromClipboard();
    });

    zone.addEventListener('click', function (e) {
      if (e.target && e.target.closest && e.target.closest('#overlay-ph-keywords-clip')) return;
      if (isWelcomeModalOpen() || document.body.classList.contains('overlay-ph-welcome-open')) {
        return;
      }
      pasteKeywordsFromClipboard();
    });

    syncPasteClipForWelcome();

    ta.addEventListener('input', function () {
      scrubCtaPollutionFromTerms();
      syncFindMuted();
    });
    ta.addEventListener('change', syncFindMuted);
    ta.addEventListener('paste', function () {
      window.setTimeout(function () {
        scrubCtaPollutionFromTerms();
        if (countSearchWords() > 0) unlockKeywordsGate(null, { instant: true });
        syncFindMuted();
      }, 0);
    });

    /* Already has keywords (refresh / restored) → skip the gate / doors */
    scrubCtaPollutionFromTerms();
    if (countSearchWords() > 0) {
      unlockKeywordsGate(null, { instant: true });
    } else {
      document.body.classList.remove('overlay-ph-keywords-unlocked');
      document.body.classList.add('overlay-ph-keywords-locked');
      syncFindMuted();
    }

    var findBtn = document.getElementById('searchTitles');
    if (findBtn && findBtn.dataset.overlayPhMuteGuard !== '1') {
      findBtn.dataset.overlayPhMuteGuard = '1';
      findBtn.addEventListener(
        'click',
        function (e) {
          var muted =
            findBtn.classList.contains('is-muted') ||
            findBtn.disabled ||
            countSearchWords() === 0 ||
            !document.body.classList.contains('overlay-ph-keywords-unlocked');
          if (!muted) return;
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
        },
        true
      );
    }
  }

  function setLabelText(id, text) {
    var label = document.querySelector('label[for="' + id + '"]');
    if (label) label.textContent = text;
  }

  function moveById(ids, into) {
    ids.forEach(function (id) {
      var node = document.getElementById(id);
      if (!node) return;
      var row = node.closest('div') || node;
      /* Keep price labels that sit outside a wrapping div */
      if (id === 'minPrice' || id === 'maxPrice') {
        var lab = document.querySelector('label[for="' + id + '"]');
        if (lab && lab.parentNode !== into) into.appendChild(lab);
        into.appendChild(node);
        return;
      }
      if (id === 'restricted_words') {
        var rwLab = document.querySelector('label[for="restricted_words"]');
        if (rwLab) into.appendChild(rwLab);
        into.appendChild(row);
        return;
      }
      into.appendChild(row);
    });
  }

  function makeSettingsSection(title, open, opts) {
    opts = opts || {};
    var section = el('details', 'overlay-ph-settings-section');
    if (open) section.open = true;
    var summary = el('summary', 'overlay-ph-settings-summary');
    if (opts.icon && PH_ICONS[opts.icon]) {
      var icon = el('span', 'overlay-ph-settings-icon');
      icon.setAttribute('aria-hidden', 'true');
      icon.innerHTML = PH_ICONS[opts.icon];
      summary.appendChild(icon);
    }
    var label = el('span', 'overlay-ph-settings-summary-label');
    label.textContent = title;
    summary.appendChild(label);
    if (opts.badge) {
      var badge = el('span', 'overlay-ph-settings-badge');
      badge.textContent = opts.badge;
      summary.appendChild(badge);
    }
    var body = el('div', 'overlay-ph-settings-section-body');
    if (opts.hint) {
      /* Focus-only explanation — invisible until a control inside is focused */
      var hint = el('p', 'overlay-ph-focus-hint');
      hint.textContent = opts.hint;
      body.appendChild(hint);
    }
    section.appendChild(summary);
    section.appendChild(body);
    return { section: section, body: body };
  }

  /* ---- Preferences: layout density + optional sound cues ---- */

  var DENSITY_KEY = '_overlay_ph_density';
  var SOUND_KEY = '_overlay_ph_sound';

  function getDensityPref() {
    try {
      return localStorage.getItem(DENSITY_KEY) === 'compact' ? 'compact' : 'comfortable';
    } catch (err) {
      return 'comfortable';
    }
  }

  function applyDensity(value) {
    var compact = value === 'compact';
    try {
      document.body.classList.toggle('overlay-ph-compact', compact);
    } catch (err) { /* ignore */ }
    try {
      localStorage.setItem(DENSITY_KEY, compact ? 'compact' : 'comfortable');
    } catch (err) { /* ignore */ }
    var seg = document.getElementById('overlay-ph-density');
    if (seg) {
      seg.querySelectorAll('button').forEach(function (b) {
        var active = b.dataset.density === (compact ? 'compact' : 'comfortable');
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    }
  }

  function isSoundOn() {
    try {
      return localStorage.getItem(SOUND_KEY) === '1';
    } catch (err) {
      return false;
    }
  }

  var cueCtx = null;

  /* Gentle two-note chime (complete) / single soft blip (ready). Off by default. */
  function playCue(kind) {
    if (!isSoundOn()) return;
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!cueCtx) cueCtx = new Ctx();
      if (cueCtx.state === 'suspended') cueCtx.resume();
      var notes = kind === 'complete' ? [660, 880] : [880];
      var t = cueCtx.currentTime;
      notes.forEach(function (freq, i) {
        var osc = cueCtx.createOscillator();
        var gain = cueCtx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        var start = t + i * 0.14;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.05, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.28);
        osc.connect(gain);
        gain.connect(cueCtx.destination);
        osc.start(start);
        osc.stop(start + 0.32);
      });
    } catch (err) { /* ignore */ }
  }

  function buildPreferencesSection(body) {
    var densityRow = el('div', 'overlay-ph-pref-row');
    var densityLab = el('span', 'overlay-ph-pref-label');
    densityLab.textContent = 'Layout density';
    densityRow.appendChild(densityLab);

    var seg = el('div', 'overlay-ph-density-seg');
    seg.id = 'overlay-ph-density';
    seg.setAttribute('role', 'group');
    seg.setAttribute('aria-label', 'Layout density');
    [
      { value: 'comfortable', label: 'Comfortable' },
      { value: 'compact', label: 'Compact' },
    ].forEach(function (opt) {
      var b = el('button', 'overlay-ph-density-btn');
      b.type = 'button';
      b.dataset.density = opt.value;
      b.textContent = opt.label;
      b.addEventListener('click', function () {
        applyDensity(opt.value);
      });
      seg.appendChild(b);
    });
    densityRow.appendChild(seg);
    body.appendChild(densityRow);

    var soundRow = el('div', 'overlay-ph-pref-row');
    var soundLab = el('label', 'overlay-ph-pref-check');
    var soundBox = el('input');
    soundBox.type = 'checkbox';
    soundBox.id = 'overlay-ph-sound-cues';
    soundBox.checked = isSoundOn();
    soundBox.addEventListener('change', function () {
      try {
        localStorage.setItem(SOUND_KEY, soundBox.checked ? '1' : '0');
      } catch (err) { /* ignore */ }
      if (soundBox.checked) playCue('ready');
    });
    soundLab.appendChild(soundBox);
    soundLab.appendChild(
      document.createTextNode(' Sound cues when a hunt completes or products are ready to send')
    );
    soundRow.appendChild(soundLab);
    body.appendChild(soundRow);

    applyDensity(getDensityPref());
  }

  function enhanceSettingsPanel(settings) {
    if (!settings || settings.dataset.overlayPhSettings === '1') return;
    settings.dataset.overlayPhSettings = '1';

    var filter = settings.querySelector('.filter-container');
    if (!filter) return;

    /* Shorten dense / typo-ridden vendor labels */
    setLabelText('prioritizeAmazonChoice', 'Prefer Amazon\'s Choice');
    setLabelText('prioritizeBestSellers', 'Prefer Best Sellers');
    setLabelText('sort-by-reviews', 'Sort by most reviews');
    setLabelText('duplicate_protection', 'Skip duplicates');
    setLabelText('vero_protection_switch', 'Skip VeRO items');
    setLabelText('remove_books', 'Skip books');
    setLabelText('amazon_is_seller', 'Amazon must be the seller');
    setLabelText('chinese_only_checkbox', 'Chinese sellers only (Germany)');
    setLabelText('getItemsWithMaxDeliveryDays', 'Limit delivery days');
    setLabelText('maxExtendedDeliveryDays', 'Max days');
    setLabelText('min_reviews', 'Min reviews');
    setLabelText('max_reviews', 'Max reviews');
    setLabelText('max_similiar_niche_items', 'Max similar items per keyword');
    setLabelText('hunterThreadCount', 'Parallel searches');
    setLabelText('product_hunter_supplier', 'Supplier');
    setLabelText('numberToExtract', 'Items per keyword');
    setLabelText('minPrice', 'Min price');
    setLabelText('maxPrice', 'Max price');

    var reqLabel = document.querySelector('label[for="required_keywords_checkbox"]');
    if (reqLabel) {
      reqLabel.innerHTML =
        'Require keywords in title — <a href="#" data-modal-target="#keywordModal">edit list</a>';
    }
    var blockLabel = document.querySelector('label[for="restricted_words"]');
    if (blockLabel) {
      blockLabel.textContent =
        'Block words (one per line) — skips those keywords and removes matching products';
    }

    var introP = settings.querySelector(':scope > p');
    if (introP) introP.remove();

    var extract = document.getElementById('numberToExtract');
    var basics = el('div', 'overlay-ph-settings-basics');
    var extractRow = el('div', 'overlay-ph-settings-row');
    var extractLab = document.querySelector('label[for="numberToExtract"]');
    if (!extractLab) {
      extractLab = el('label');
      extractLab.setAttribute('for', 'numberToExtract');
      extractLab.textContent = 'Items per keyword';
    }
    if (extract) {
      extractRow.appendChild(extractLab);
      extractRow.appendChild(extract);
      basics.appendChild(extractRow);
    }

    var priceRow = el('div', 'overlay-ph-settings-row overlay-ph-settings-row--pair');
    moveById(['minPrice', 'maxPrice'], priceRow);
    basics.appendChild(priceRow);

    var heading = document.getElementById('filter_heading');
    if (heading) heading.remove();

    /* Relocate modal before rebuilding filter tree */
    var keywordModal = document.getElementById('keywordModal');
    if (keywordModal && keywordModal.parentNode !== document.body) {
      document.body.appendChild(keywordModal);
    }

    var picks = makeSettingsSection('Product picks', true, {
      icon: 'star',
      badge: 'Recommended for beginners',
      hint: 'These choices tell DropSync which products to prefer while hunting — the defaults work well if you are just starting out',
    });
    moveById(
      ['prioritizeAmazonChoice', 'prioritizeBestSellers', 'sort-by-reviews', 'amazon_is_seller', 'product_hunter_supplier'],
      picks.body
    );

    var safety = makeSettingsSection('Safety filters', false, {
      icon: 'shield',
      hint: 'Keeps risky, duplicate, or slow-shipping products out of your results',
    });
    moveById(
      [
        'duplicate_protection',
        'vero_protection_switch',
        'remove_books',
        'getItemsWithMaxDeliveryDays',
        'chinese_only_checkbox',
      ],
      safety.body
    );

    var words = makeSettingsSection('Keywords & blocked words', false, {
      icon: 'block',
      hint: 'Blocked words are skipped when hunting and matching products are removed from results',
    });
    moveById(['required_keywords_checkbox', 'restricted_words'], words.body);

    var advanced = makeSettingsSection('Advanced', false, {
      icon: 'tool',
      hint: 'Fine-tune how many searches run at once and how many items each keyword returns',
    });
    moveById(
      ['hunterThreadCount', 'min_reviews', 'max_reviews', 'max_similiar_niche_items'],
      advanced.body
    );

    var prefs = makeSettingsSection('Preferences', false, {
      icon: 'dial',
      hint: 'Personal preferences — saved on this computer only',
    });
    buildPreferencesSection(prefs.body);

    /* Rebuild filter container with grouped sections */
    while (filter.firstChild) filter.removeChild(filter.firstChild);
    filter.appendChild(picks.section);
    filter.appendChild(safety.section);
    filter.appendChild(words.section);
    filter.appendChild(advanced.section);
    filter.appendChild(prefs.section);

    settings.insertBefore(basics, filter);

    var resetSection = makeSettingsSection('Clear keywords & results', false, {
      icon: 'trash',
    });
    var resetCopy = el('p', 'overlay-ph-settings-reset-copy');
    resetCopy.textContent =
      'Wipes the keyword box and clears all products from Results. Settings stay as they are.';
    var resetBtn = el('button', 'overlay-ph-settings-reset-btn');
    resetBtn.id = 'overlay-ph-reset-hunter';
    resetBtn.type = 'button';
    resetBtn.textContent = 'Clear keywords & results';
    resetSection.body.appendChild(resetCopy);
    resetSection.body.appendChild(resetBtn);
    filter.appendChild(resetSection.section);
    wireProductHunterReset();

    var pauseWrap = document.getElementById('pause_resume_buttons');
    if (pauseWrap && pauseWrap.closest('.overlay-ph-hunt-controls')) {
      /* Already relocated to Search — leave settings empty */
    } else if (pauseWrap) {
      pauseWrap.classList.add('overlay-ph-settings-actions');
      var pauseBtn = document.getElementById('pause_button');
      var resumeBtn = document.getElementById('resume_button');
      if (pauseBtn) pauseBtn.textContent = 'Pause hunt';
      if (resumeBtn) resumeBtn.textContent = 'Resume hunt';
      wireHuntPauseResume();
    }
  }

  function clearKeywordsBox() {
    var ta = document.getElementById('searchTerms');
    if (!ta) return;
    ta.value = '';
    try {
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      ta.dispatchEvent(new Event('change', { bubbles: true }));
    } catch (err) { /* ignore */ }
  }

  function clearResultsTable() {
    var clearBtn = document.getElementById('clearResults');
    if (clearBtn) {
      window.__overlayPhSkipClearConfirm = true;
      try {
        clearBtn.click();
      } catch (err) { /* ignore */ }
      window.__overlayPhSkipClearConfirm = false;
      return;
    }
    var tbody = document.querySelector('#productTable tbody');
    if (tbody) tbody.innerHTML = '';
    var total = document.getElementById('totalResults');
    if (total) total.textContent = '0 results';
  }

  function resetProductHunterState() {
    huntActive = false;
    huntPaused = false;
    try {
      window.__DROPSYNC_PH_PAUSED = false;
    } catch (err) { /* ignore */ }
    applyHuntPauseUi(false);

    clearKeywordsBox();
    clearResultsTable();
    resetHuntSearchState({ clearBusy: true });
    setHuntDoneUi(false);
    hideHuntAudit();
    removeBestOfHunt();
    clearHuntFeed();
    hidePauseSuggestion();
    syncEmptyResultsTip();
    syncBulkCtaSheen();
    showHuntToast('Keywords and results cleared.', { ok: true });
    /* Results are gone — drop the count off the extension icon */
    publishHuntChrome(true);
  }

  function wireProductHunterReset() {
    var btn = document.getElementById('overlay-ph-reset-hunter');
    if (!btn || btn.dataset.overlayPhResetAll === '1') return;
    btn.dataset.overlayPhResetAll = '1';
    btn.addEventListener('click', function () {
      var ok = window.confirm('Clear the keyword box and all product results?');
      if (!ok) return;
      resetProductHunterState();
    });
  }

  var huntPaused = false;

  function applyHuntPauseUi(paused) {
    huntPaused = !!paused;
    try {
      window.__DROPSYNC_PH_PAUSED = huntPaused;
      document.body.dataset.overlayPhPaused = huntPaused ? '1' : '0';
      document.body.classList.toggle('overlay-ph-hunt-paused', huntPaused);
    } catch (err) { /* ignore */ }

    var pauseBtn = document.getElementById('pause_button');
    var resumeBtn = document.getElementById('resume_button');
    var wrap = document.getElementById('pause_resume_buttons');
    if (wrap) wrap.classList.toggle('is-paused', huntPaused);
    /* Only usable while a hunt is running (or paused mid-hunt) */
    var controlsEnabled = huntActive || huntPaused;
    if (pauseBtn) {
      pauseBtn.classList.toggle('is-active', huntPaused);
      pauseBtn.setAttribute('aria-pressed', huntPaused ? 'true' : 'false');
      pauseBtn.disabled = !controlsEnabled || huntPaused;
    }
    if (resumeBtn) {
      resumeBtn.classList.toggle('is-active', huntPaused);
      resumeBtn.setAttribute('aria-pressed', huntPaused ? 'true' : 'false');
      resumeBtn.disabled = !controlsEnabled || !huntPaused;
    }
    try {
      installOpenGate();
    } catch (err) { /* ignore */ }
  }

  function pauseHunt() {
    applyHuntPauseUi(true);
    showHuntToast('Hunt paused — Amazon tabs won\'t open until you resume.', {
      warn: true,
    });
    setHuntStatusVisible(false);
    var findBtn = document.getElementById('searchTitles');
    if (findBtn) {
      findBtn.classList.add('is-paused-wait');
      var label = findBtn.querySelector('.overlay-ph-btn-label');
      if (label && findBtn.classList.contains('is-busy')) {
        label.textContent = 'Paused';
      }
    }
    publishHuntChrome(true);
  }

  function resumeHunt() {
    applyHuntPauseUi(false);
    var findBtn = document.getElementById('searchTitles');
    if (findBtn) {
      findBtn.classList.remove('is-paused-wait');
      var label = findBtn.querySelector('.overlay-ph-btn-label');
      if (label && findBtn.classList.contains('is-busy')) {
        label.textContent = findBtn.dataset.overlayPhBusyLabel || 'Searching Amazon\u2026';
      }
    }
    if (huntActive) {
      setHuntStatusVisible(true);
      hideHuntToastNow();
    } else {
      showHuntToast('Hunt resumed — Amazon tabs can open again.', { ok: true });
    }
    publishHuntChrome(true);
  }

  function wireHuntPauseResume() {
    var pauseBtn = document.getElementById('pause_button');
    var resumeBtn = document.getElementById('resume_button');
    if (pauseBtn && pauseBtn.dataset.overlayPhPauseWired !== '1') {
      pauseBtn.dataset.overlayPhPauseWired = '1';
      pauseBtn.addEventListener(
        'click',
        function () {
          pauseHunt();
        },
        false
      );
    }
    if (resumeBtn && resumeBtn.dataset.overlayPhResumeWired !== '1') {
      resumeBtn.dataset.overlayPhResumeWired = '1';
      resumeBtn.addEventListener(
        'click',
        function () {
          resumeHunt();
        },
        false
      );
    }
    applyHuntPauseUi(false);
  }

  function groupSettingsControls(settings) {
    enhanceSettingsPanel(settings);
  }

  function layoutPage() {
    var container = document.querySelector('.container');
    if (!container || container.dataset.overlayPhLaidOut === '1') return;
    container.dataset.overlayPhLaidOut = '1';

    var search = container.querySelector('.search-container');
    var results = container.querySelector('.result-container');
    var settings = container.querySelector('.settings-container');

    var workspace = el('div', 'overlay-ph-workspace');

    if (search) {
      var intro = search.querySelector(':scope > p');
      if (intro) intro.remove();
      groupSearchActions(search);
      var searchPanel = wrapPanel({
        title: 'Search',
        node: search,
        tone: 'search',
        icon: 'search',
      });
      /* Term counter goes top right in the panel header */
      var searchHead = searchPanel.querySelector('.overlay-ph-panel-head');
      var searchCount = searchPanel.querySelector('.overlay-ph-search-count');
      if (searchHead && searchCount) {
        var searchHeadActions = el('div', 'overlay-ph-panel-head-actions');
        searchHeadActions.appendChild(searchCount);
        searchHead.appendChild(searchHeadActions);
      }
      workspace.appendChild(searchPanel);
    }

    if (results) {
      var resultsLabel = results.previousElementSibling;
      if (
        resultsLabel &&
        resultsLabel.tagName === 'P' &&
        /results/i.test(resultsLabel.textContent || '')
      ) {
        resultsLabel.remove();
      }
      var resultIntro = results.querySelector(':scope > p');
      if (resultIntro && /results/i.test(resultIntro.textContent || '')) {
        resultIntro.remove();
      }
      enhanceResultsCards(results);
      groupResultActions(results);
      var resultsPanel = wrapPanel({
        title: 'Results',
        node: results,
        tone: 'results',
        icon: 'results',
      });
      var resultsHead = resultsPanel.querySelector('.overlay-ph-panel-head');
      if (resultsHead) {
        var headActions = el('div', 'overlay-ph-panel-head-actions');
        /* Panel is detached here — getElementById would miss these */
        var huntPill = resultsPanel.querySelector('#overlay-ph-hunt-status');
        var totalEl = resultsPanel.querySelector('#totalResults');
        var clearHeadBtn = resultsPanel.querySelector('#clearResults');
        if (huntPill) headActions.appendChild(huntPill);
        if (totalEl) headActions.appendChild(totalEl);
        if (clearHeadBtn) headActions.appendChild(clearHeadBtn);
        if (headActions.childNodes.length) resultsHead.appendChild(headActions);
      }
      workspace.appendChild(resultsPanel);
    }

    if (settings) {
      var settingsH2 = settings.querySelector(':scope > h2');
      if (settingsH2) settingsH2.remove();
      groupSettingsControls(settings);
      workspace.appendChild(
        wrapPanel({
          title: 'Settings',
          hint: 'Optional',
          node: settings,
          collapsible: true,
          open: false,
          tone: 'settings',
          icon: 'settings',
        })
      );
    }

    container.innerHTML = '';
    container.appendChild(workspace);
  }

  function polishModals() {
    var amazonModal = document.getElementById('myModal');
    if (amazonModal) amazonModal.classList.add('overlay-ph-modal');
    var filterModal = document.getElementById('filterModal');
    if (filterModal) filterModal.classList.add('overlay-ph-filter-modal');
    var keywordModal = document.getElementById('keywordModal');
    if (keywordModal) {
      keywordModal.classList.add('overlay-ph-keyword-modal');
      /* Keep usable even when Settings panel is collapsed */
      document.body.appendChild(keywordModal);
    }
  }

  var spotlightMode = null;
  var spotlightReposition = null;
  var searchSpotlightClickBound = false;
  var pasteKeyHandler = null;
  var pasteKeyState = { ctrl: false, done: false };

  function ensureSpotlightRoot() {
    var root = document.getElementById('overlay-ph-spotlight');
    if (root && !document.getElementById('overlay-ph-spotlight-kbd')) {
      try {
        root.parentNode.removeChild(root);
      } catch (err) { /* ignore */ }
      root = null;
    }
    var coach = document.getElementById('overlay-ph-spotlight-coach');
    if (
      coach &&
      (!coach.querySelector('.overlay-ph-spotlight-coach-avatar') ||
        !coach.querySelector('.overlay-ph-spotlight-coach-dismiss'))
    ) {
      try {
        coach.parentNode.removeChild(coach);
      } catch (err) { /* ignore */ }
      coach = null;
    }
    if (root && coach) return root;

    if (!root) {
      root = el('div', 'overlay-ph-spotlight');
      root.id = 'overlay-ph-spotlight';
      root.hidden = true;
      var scrim = el('div', 'overlay-ph-spotlight-scrim');
      scrim.setAttribute('aria-hidden', 'true');
      root.appendChild(scrim);
      document.body.appendChild(root);
    }

    if (!coach) {
      coach = el('div', 'overlay-ph-spotlight-coach');
      coach.id = 'overlay-ph-spotlight-coach';
      coach.setAttribute('role', 'status');
      coach.setAttribute('aria-live', 'polite');
      coach.hidden = true;

      var avatar = el('img', 'overlay-ph-spotlight-coach-avatar');
      avatar.src = resolveAvatarUrl();
      avatar.alt = 'DropSync Team';
      avatar.width = 44;
      avatar.height = 44;
      avatar.decoding = 'async';
      avatar.onerror = function () {
        avatar.style.display = 'none';
      };

      var bubble = el('div', 'overlay-ph-spotlight-coach-bubble');

      var dismiss = el('button', 'overlay-ph-spotlight-coach-dismiss');
      dismiss.type = 'button';
      dismiss.setAttribute('aria-label', 'Dismiss tip');
      dismiss.textContent = '\u00D7';
      dismiss.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        disarmCoach();
        hideSpotlight();
      });

      var coachTitle = el('div', 'overlay-ph-spotlight-coach-title');
      coachTitle.id = 'overlay-ph-spotlight-coach-title';

      var coachCopy = el('p', 'overlay-ph-spotlight-coach-copy');
      coachCopy.id = 'overlay-ph-spotlight-coach-copy';

      var kbdBlock = el('div', 'overlay-ph-spotlight-kbd');
      kbdBlock.id = 'overlay-ph-spotlight-kbd';
      kbdBlock.innerHTML =
        '<div class="overlay-ph-kbd-live" aria-hidden="true">' +
        '<button type="button" class="overlay-ph-kbd-cap is-muted" data-key="ctrl" tabindex="-1">Ctrl</button>' +
        '<span class="overlay-ph-kbd-plus">+</span>' +
        '<button type="button" class="overlay-ph-kbd-cap is-muted" data-key="v" tabindex="-1">V</button>' +
        '</div>';

      bubble.appendChild(dismiss);
      bubble.appendChild(coachTitle);
      bubble.appendChild(coachCopy);
      bubble.appendChild(kbdBlock);
      coach.appendChild(avatar);
      coach.appendChild(bubble);
      document.body.appendChild(coach);
    }

    return root;
  }

  function clearSpotlightTargets() {
    document.querySelectorAll('.overlay-ph-spotlight-target').forEach(function (node) {
      node.classList.remove('overlay-ph-spotlight-target', 'overlay-ph-spotlight-pulse');
    });
    document.querySelectorAll('.overlay-ph-spotlight-wrap').forEach(function (node) {
      node.classList.remove('overlay-ph-spotlight-wrap');
    });
    document.querySelectorAll('.overlay-ph-spotlight-panel').forEach(function (node) {
      node.classList.remove('overlay-ph-spotlight-panel');
    });
  }

  function positionSpotlightCoach(target) {
    var coach = document.getElementById('overlay-ph-spotlight-coach');
    if (!coach || !target) return;

    coach.style.width = '';
    coach.style.left = '16px';
    coach.style.top = '16px';

    var rect = target.getBoundingClientRect();
    var coachRect = coach.getBoundingClientRect();
    var gap = 14;
    var left = rect.right + gap;
    var top = rect.top + rect.height / 2 - coachRect.height / 2;

    /* Keep fully on screen; prefer staying beside the field */
    if (left + coachRect.width > window.innerWidth - 12) {
      left = Math.max(12, window.innerWidth - coachRect.width - 12);
    }
    top = Math.max(12, Math.min(top, window.innerHeight - coachRect.height - 12));

    coach.style.top = top + 'px';
    coach.style.left = left + 'px';
  }

  function bindSpotlightReposition(target) {
    if (spotlightReposition) {
      window.removeEventListener('resize', spotlightReposition);
      window.removeEventListener('scroll', spotlightReposition, true);
    }
    spotlightReposition = function () {
      positionSpotlightCoach(target);
    };
    window.addEventListener('resize', spotlightReposition);
    window.addEventListener('scroll', spotlightReposition, true);
  }

  function setSpotlightCoach(title, copy, showKbd) {
    var titleEl = document.getElementById('overlay-ph-spotlight-coach-title');
    var copyEl = document.getElementById('overlay-ph-spotlight-coach-copy');
    var kbd = document.getElementById('overlay-ph-spotlight-kbd');
    if (titleEl) titleEl.textContent = title;
    if (copyEl) copyEl.textContent = copy;
    if (kbd) kbd.hidden = !showKbd;
  }

  function setKbdKeyState(key, state) {
    var nodes = document.querySelectorAll('.overlay-ph-kbd-cap[data-key="' + key + '"]');
    Array.prototype.forEach.call(nodes, function (node) {
      node.classList.toggle('is-active', state === 'active');
      node.classList.toggle('is-done', state === 'done');
      node.classList.toggle('is-muted', state === 'muted');
    });
  }

  function unbindPasteKeys() {
    if (pasteKeyHandler) {
      window.removeEventListener('keydown', pasteKeyHandler, true);
      window.removeEventListener('keyup', pasteKeyHandler, true);
      pasteKeyHandler = null;
    }
    pasteKeyState = { ctrl: false, done: false };
  }

  function bindPasteKeys() {
    unbindPasteKeys();
    pasteKeyState = { ctrl: false, done: false };
    setKbdKeyState('ctrl', 'muted');
    setKbdKeyState('v', 'muted');

    pasteKeyHandler = function (e) {
      if (spotlightMode !== 'paste' || pasteKeyState.done) return;

      if (e.type === 'keydown') {
        if (e.key === 'Control' || e.key === 'Meta') {
          pasteKeyState.ctrl = true;
          setKbdKeyState('ctrl', 'active');
          setKbdKeyState('v', 'muted');
          return;
        }
        if ((e.key === 'v' || e.key === 'V') && (e.ctrlKey || e.metaKey || pasteKeyState.ctrl)) {
          pasteKeyState.done = true;
          hideSpotlight();
        }
        return;
      }

      if (e.type === 'keyup' && (e.key === 'Control' || e.key === 'Meta') && !pasteKeyState.done) {
        pasteKeyState.ctrl = false;
        setKbdKeyState('ctrl', 'muted');
        setKbdKeyState('v', 'muted');
      }
    };

    window.addEventListener('keydown', pasteKeyHandler, true);
    window.addEventListener('keyup', pasteKeyHandler, true);
  }

  function hideSpotlight() {
    spotlightMode = null;
    document.body.classList.remove('overlay-ph-spotlight-on', 'overlay-ph-spotlight-paste', 'overlay-ph-spotlight-search');
    clearSpotlightTargets();
    unbindPasteKeys();

    var root = document.getElementById('overlay-ph-spotlight');
    if (root) {
      root.hidden = true;
      root.classList.remove('is-visible');
    }
    var coach = document.getElementById('overlay-ph-spotlight-coach');
    if (coach) {
      coach.hidden = true;
      coach.classList.remove('is-visible');
    }

    if (spotlightReposition) {
      window.removeEventListener('resize', spotlightReposition);
      window.removeEventListener('scroll', spotlightReposition, true);
      spotlightReposition = null;
    }
  }

  function showPasteSpotlight() {
    if (!isCoachArmed()) return;
    var ta = document.getElementById('searchTerms');
    if (!ta) return;

    var keywordsLocked =
      !document.body.classList.contains('overlay-ph-keywords-unlocked');
    var spotlightEl = keywordsLocked
      ? document.getElementById('overlay-ph-keywords-zone') ||
        document.getElementById('overlay-ph-keywords-clip') ||
        ta
      : ta;

    hideSpotlight();
    spotlightMode = 'paste';
    ensureSpotlightRoot();

    var wrap = ta.closest('.textarea-wrapper');
    if (wrap) wrap.classList.add('overlay-ph-spotlight-wrap');
    var searchPanel = ta.closest('.overlay-ph-panel--search');
    if (searchPanel) searchPanel.classList.add('overlay-ph-spotlight-panel');
    spotlightEl.classList.add('overlay-ph-spotlight-target');

    setSpotlightCoach(
      keywordsLocked ? 'Paste keywords here' : 'Paste here',
      keywordsLocked
        ? 'Click Paste from clipboard, or click the box and Ctrl+V.'
        : 'Click the box, then Ctrl+V.',
      true
    );
    bindPasteKeys();

    document.body.classList.add('overlay-ph-spotlight-on', 'overlay-ph-spotlight-paste');

    var root = document.getElementById('overlay-ph-spotlight');
    if (root) {
      root.hidden = false;
      root.classList.add('is-visible');
    }
    var coach = document.getElementById('overlay-ph-spotlight-coach');
    if (coach) {
      coach.hidden = false;
      coach.classList.add('is-visible');
    }

    bindSpotlightReposition(spotlightEl);
    window.requestAnimationFrame(function () {
      positionSpotlightCoach(spotlightEl);
      if (!keywordsLocked) {
        try {
          ta.focus({ preventScroll: true });
        } catch (err) {
          try {
            ta.focus();
          } catch (err2) { /* ignore */ }
        }
      }
    });
  }

  function bindSearchSpotlightDismiss() {
    if (searchSpotlightClickBound) return;
    var btn = document.getElementById('searchTitles');
    if (!btn) return;
    searchSpotlightClickBound = true;
    btn.addEventListener('click', function () {
      if (spotlightMode === 'search') hideSpotlight();
    });
  }

  function showSearchSpotlight() {
    if (!isCoachArmed()) return;
    var btn = document.getElementById('searchTitles');
    if (!btn) return;

    /* One-shot: after this tip, never auto-coach again */
    disarmCoach();
    hideSpotlight();
    spotlightMode = 'search';
    ensureSpotlightRoot();
    bindSearchSpotlightDismiss();

    btn.classList.add('overlay-ph-spotlight-target', 'overlay-ph-spotlight-pulse');
    setSpotlightCoach('Now search Amazon', 'Tap the blue button.', false);

    document.body.classList.add('overlay-ph-spotlight-on', 'overlay-ph-spotlight-search');

    var root = document.getElementById('overlay-ph-spotlight');
    if (root) {
      root.hidden = false;
      root.classList.add('is-visible');
    }
    var coach = document.getElementById('overlay-ph-spotlight-coach');
    if (coach) {
      coach.hidden = false;
      coach.classList.add('is-visible');
    }

    bindSpotlightReposition(btn);
    window.setTimeout(function () {
      positionSpotlightCoach(btn);
      try {
        btn.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } catch (err) { /* ignore */ }
    }, 80);
  }

  function onKeywordsPasted(n) {
    /* Drop paste coach instantly — confetti / achievement carry the moment */
    hideSpotlight();
    pulseFindReady(n);
    if (!isCoachArmed()) return;
    window.setTimeout(function () {
      if (spotlightMode) return;
      if (!isCoachArmed()) return;
      showSearchSpotlight();
    }, 3600);
  }

  var TRANSFER_KEY =
    (typeof OVERLAY !== 'undefined' && OVERLAY.phBulkTransferKey) ||
    '_overlay_ph_bulk_transfer';
  var BULK_POSTER_PATH =
    (typeof OVERLAY !== 'undefined' && OVERLAY.bulkPosterPath) ||
    '49181d16/bulk_post_settings.html';

  function resolveBulkPosterUrl() {
    try {
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getURL) {
        return chrome.runtime.getURL(BULK_POSTER_PATH);
      }
    } catch (err) { /* ignore */ }
    return '../' + BULK_POSTER_PATH;
  }

  function normalizeAmazonLink(raw) {
    var url = String(raw || '').trim();
    if (!url) return '';
    if (/media-amazon|images\/I\/|\.(?:jpg|jpeg|png|webp|gif)(?:\?|$)/i.test(url)) return '';

    var asinMatch = url.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})(?:[/?&#]|$)/i);
    if (asinMatch) return 'https://www.amazon.com/dp/' + asinMatch[1].toUpperCase();

    if (/^[A-Z0-9]{10}$/.test(url)) return 'https://www.amazon.com/dp/' + url.toUpperCase();
    return '';
  }

  function collectAmazonLinksFromResults() {
    purgeBlockedResultRows();
    var links = [];
    var seen = {};

    function add(raw) {
      var url = normalizeAmazonLink(raw);
      if (!url || seen[url]) return;
      seen[url] = true;
      links.push(url);
    }

    var modalTa = document.getElementById('myTextarea');
    if (modalTa && modalTa.value) {
      (modalTa.value.match(/https?:\/\/[^\s<>"']+/gi) || []).forEach(add);
    }

    var table = document.getElementById('productTable');
    if (table) {
      table.querySelectorAll('tbody tr').forEach(function (tr) {
        if (textMatchesBlockList(getRowTitleText(tr))) return;
        tr.querySelectorAll('a[href*="/dp/"], a[href*="/gp/product/"]').forEach(function (a) {
          add(a.href);
        });
        tr.querySelectorAll('[data-asin]').forEach(function (node) {
          add(node.getAttribute('data-asin'));
        });
        var cells = tr.children;
        if (cells[4]) add((cells[4].textContent || '').trim());
      });
    }

    return links;
  }

  function getSearchTermsList() {
    var ta = document.getElementById('searchTerms');
    if (!ta) return [];
    return String(ta.value || '')
      .split(/\r?\n/)
      .map(function (line) {
        return line.trim();
      })
      .filter(Boolean);
  }

  function getLastTransferRecord() {
    try {
      var raw = localStorage.getItem(LAST_TRANSFER_KEY);
      if (!raw) return null;
      var data = JSON.parse(raw);
      if (!data || !data.count) return null;
      return data;
    } catch (err) {
      return null;
    }
  }

  function saveLastTransferRecord(count) {
    var payload = { count: count, at: Date.now(), pending: true };
    try {
      localStorage.setItem(LAST_TRANSFER_KEY, JSON.stringify(payload));
    } catch (err) { /* ignore */ }
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        var store = {};
        store[LAST_TRANSFER_KEY] = payload;
        chrome.storage.local.set(store);
      }
    } catch (err) { /* ignore */ }
    return payload;
  }

  function markTransferOpened() {
    var data = getLastTransferRecord();
    if (!data) return;
    data.pending = false;
    try {
      localStorage.setItem(LAST_TRANSFER_KEY, JSON.stringify(data));
    } catch (err) { /* ignore */ }
  }

  function showTransferSentBanner(count) {
    var root = document.getElementById('overlay-ph-transfer-sent');
    if (!root) return;
    var text = root.querySelector('.overlay-ph-transfer-sent-text');
    if (text) {
      text.textContent =
        (count === 1 ? '1 product sent' : count + ' products sent') +
        ' to Bulk Poster — pick up listing there when you\'re ready.';
    }
    root.hidden = false;
    root.classList.add('is-visible');
  }

  function dismissTransferSentBanner() {
    var root = document.getElementById('overlay-ph-transfer-sent');
    if (!root) return;
    root.hidden = true;
    root.classList.remove('is-visible');
    markTransferOpened();
  }

  /* One click back into Bulk Poster, same ghost-in handoff as the send */
  function openBulkPosterNow() {
    try {
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
        chrome.runtime.sendMessage(
          { type: 'overlay-open-bulk-poster', url: resolveBulkPosterUrl() },
          function (response) {
            if (chrome.runtime.lastError || !response || !response.ok) {
              window.open(resolveBulkPosterUrl(), '_blank', 'noopener,noreferrer');
            }
            markTransferOpened();
            dismissTransferSentBanner();
          }
        );
        return;
      }
    } catch (err) { /* ignore */ }
    markTransferOpened();
    dismissTransferSentBanner();
    window.open(resolveBulkPosterUrl(), '_blank', 'noopener,noreferrer');
  }

  function wireTransferSentBanner() {
    var root = document.getElementById('overlay-ph-transfer-sent');
    if (!root || root.dataset.overlayPhTransferSent === '1') return;
    root.dataset.overlayPhTransferSent = '1';
    var dismiss = root.querySelector('.overlay-ph-transfer-sent-dismiss');
    if (dismiss) {
      dismiss.addEventListener('click', function () {
        dismissTransferSentBanner();
      });
    }
    var open = root.querySelector('.overlay-ph-transfer-sent-open');
    if (open) {
      open.addEventListener('click', openBulkPosterNow);
    }
  }

  function restoreLastTransferBanner() {
    /* No boot-time banner — the sent note only shows during an actual send */
    updateTransferCtaHint();
  }

  function sendLinksToBulkPoster(links) {
    var keywords = getSearchTermsList();
    var payload = {
      links: links,
      keywordCount: keywords.length,
      keywords: keywords.slice(0, 120),
      source: 'product-hunter',
      at: Date.now(),
    };

    saveLastTransferRecord(links.length);
    showTransferSentBanner(links.length);
    updateTransferCtaHint();

    function openBulk() {
      setSendButtonState('sent');
      try {
        if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
          chrome.runtime.sendMessage(
            { type: 'overlay-open-bulk-poster', url: resolveBulkPosterUrl() },
            function (response) {
              if (chrome.runtime.lastError || !response || !response.ok) {
                dismissBulkHandoffSplash();
                showHuntToast('Could not open Bulk Poster — open it from the extension menu.', {
                  warn: true,
                });
                showTransferSentBanner(links.length);
                return;
              }
              markTransferOpened();
              dismissTransferSentBanner();
              window.setTimeout(dismissBulkHandoffSplash, 400);
            }
          );
          return;
        }
      } catch (err) { /* ignore */ }
      markTransferOpened();
      dismissTransferSentBanner();
      window.open(resolveBulkPosterUrl(), '_blank', 'noopener,noreferrer');
      window.setTimeout(dismissBulkHandoffSplash, 400);
    }

    function persistAndOpen() {
      try {
        if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
          var store = {};
          store[TRANSFER_KEY] = payload;
          chrome.storage.local.set(store, openBulk);
          return;
        }
      } catch (err) { /* ignore */ }
      openBulk();
    }

    showBulkHandoffSplash(links.length, persistAndOpen);
  }

  function dismissBulkHandoffSplash() {
    var root = document.getElementById('overlay-ph-handoff');
    if (!root) return;
    root.classList.add('is-leaving');
    window.setTimeout(function () {
      if (root.parentNode) root.parentNode.removeChild(root);
    }, 280);
  }

  function showBulkHandoffSplash(linkCount, onReady) {
    var existing = document.getElementById('overlay-ph-handoff');
    if (existing) existing.remove();

    var root = el('div', 'overlay-ph-handoff');
    root.id = 'overlay-ph-handoff';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-labelledby', 'overlay-ph-handoff-title');

    var card = el('div', 'overlay-ph-handoff-card');

    var avatar = el('img', 'overlay-ph-handoff-avatar');
    avatar.src = resolveAvatarUrl();
    avatar.alt = 'DropSync Team';
    avatar.width = 64;
    avatar.height = 64;
    avatar.decoding = 'async';
    avatar.onerror = function () {
      avatar.style.display = 'none';
    };

    var badge = el('div', 'overlay-ph-handoff-badge');
    badge.textContent = 'Next stop';

    var title = el('h2', 'overlay-ph-handoff-title');
    title.id = 'overlay-ph-handoff-title';
    title.textContent = 'Heading to Bulk Poster';

    var copy = el('p', 'overlay-ph-handoff-copy');
    copy.textContent =
      (linkCount === 1 ? '1 Amazon link' : linkCount + ' Amazon links') +
      ' are packing up — next stop is listing on eBay';

    var track = el('div', 'overlay-ph-handoff-track');
    var bar = el('div', 'overlay-ph-handoff-bar');
    track.appendChild(bar);

    var dots = el('div', 'overlay-ph-handoff-dots');
    dots.setAttribute('aria-hidden', 'true');
    dots.innerHTML =
      '<span></span><span></span><span></span>';

    card.appendChild(avatar);
    card.appendChild(badge);
    card.appendChild(title);
    card.appendChild(copy);
    card.appendChild(track);
    card.appendChild(dots);
    root.appendChild(card);
    document.body.appendChild(root);

    window.requestAnimationFrame(function () {
      root.classList.add('is-visible');
    });

    window.setTimeout(function () {
      if (typeof onReady === 'function') onReady();
    }, 1750);
  }

  /* ---- Send preview + transfer progress states on the CTA button ---- */

  function getResultTitles(max) {
    var titles = [];
    var table = document.getElementById('productTable');
    if (!table) return titles;
    var rows = table.querySelectorAll('tbody tr');
    for (var i = 0; i < rows.length && titles.length < max; i += 1) {
      var title = getRowTitleText(rows[i]);
      if (!title || textMatchesBlockList(title)) continue;
      titles.push(title);
    }
    return titles;
  }

  var sendStateTimer = null;

  function setSendButtonState(state) {
    var btn = document.getElementById('exportResultsToBulk');
    if (!btn) return;
    if (!btn.dataset.overlayPhSendLabel) {
      btn.dataset.overlayPhSendLabel = btn.textContent || 'Send to Bulk Poster';
    }
    if (sendStateTimer) {
      window.clearTimeout(sendStateTimer);
      sendStateTimer = null;
    }
    btn.classList.remove('is-preparing', 'is-sent');
    if (state === 'preparing') {
      btn.classList.add('is-preparing');
      btn.textContent = 'Preparing\u2026';
    } else if (state === 'sent') {
      btn.classList.add('is-sent');
      btn.textContent = 'Sent \u2713';
      sendStateTimer = window.setTimeout(function () {
        setSendButtonState('idle');
      }, 4000);
    } else {
      btn.textContent = btn.dataset.overlayPhSendLabel;
    }
  }

  function dismissSendPreview() {
    var root = document.getElementById('overlay-ph-send-preview');
    if (!root) return;
    root.classList.add('is-leaving');
    window.setTimeout(function () {
      if (root.parentNode) root.parentNode.removeChild(root);
    }, 220);
  }

  /* Mini preview before the handoff — count + first few titles, then confirm */
  function showSendPreview(links) {
    dismissSendPreview();
    var root = el('div', 'overlay-ph-send-preview');
    root.id = 'overlay-ph-send-preview';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-labelledby', 'overlay-ph-send-preview-title');

    var card = el('div', 'overlay-ph-send-preview-card');

    var title = el('h2', 'overlay-ph-send-preview-title');
    title.id = 'overlay-ph-send-preview-title';
    title.textContent =
      links.length === 1
        ? 'Ready to send 1 product'
        : 'Ready to send ' + links.length + ' products';
    card.appendChild(title);

    var copy = el('p', 'overlay-ph-send-preview-copy');
    copy.textContent = 'Here\u2019s what heads to Bulk Poster';
    card.appendChild(copy);

    var titles = getResultTitles(3);
    if (titles.length) {
      var list = el('ul', 'overlay-ph-send-preview-list');
      titles.forEach(function (t) {
        var li = el('li');
        li.textContent = truncateLabel(t, 62);
        list.appendChild(li);
      });
      var more = links.length - titles.length;
      if (more > 0) {
        var moreLi = el('li', 'overlay-ph-send-preview-more');
        moreLi.textContent = '+ ' + more + ' more';
        list.appendChild(moreLi);
      }
      card.appendChild(list);
    }

    var actions = el('div', 'overlay-ph-send-preview-actions');
    var cancel = el('button', 'overlay-ph-send-preview-cancel');
    cancel.type = 'button';
    cancel.textContent = 'Not yet';
    cancel.addEventListener('click', dismissSendPreview);
    actions.appendChild(cancel);

    var confirm = el('button', 'overlay-ph-send-preview-confirm');
    confirm.type = 'button';
    confirm.textContent = 'Send to Bulk Poster';
    confirm.addEventListener('click', function () {
      dismissSendPreview();
      setSendButtonState('preparing');
      sendLinksToBulkPoster(links);
    });
    actions.appendChild(confirm);
    card.appendChild(actions);

    root.addEventListener('click', function (e) {
      if (e.target === root) dismissSendPreview();
    });

    root.appendChild(card);
    document.body.appendChild(root);
    window.requestAnimationFrame(function () {
      root.classList.add('is-visible');
    });
    try {
      confirm.focus();
    } catch (err) { /* ignore */ }
  }

  function wireBulkTransfer() {
    ['exportResultsToBulk', 'exportResultsToProductSub'].forEach(function (id) {
      var btn = document.getElementById(id);
      if (!btn || btn.dataset.overlayPhTransfer === '1') return;
      btn.dataset.overlayPhTransfer = '1';
      btn.classList.add('overlay-ph-cta-sheen');
      syncBulkCtaSheen();
      btn.addEventListener(
        'click',
        function (e) {
          var links = collectAmazonLinksFromResults();
          if (!links.length) {
            e.preventDefault();
            e.stopImmediatePropagation();
            showHuntToast(
              'Find products on Amazon first — then send them to Bulk Poster',
              { warn: true }
            );
            return;
          }
          e.preventDefault();
          e.stopImmediatePropagation();
          showSendPreview(links);
        },
        true
      );
    });
  }

  /* ---- Keyboard shortcuts + cheat sheet ---- */

  var SHORTCUTS = [
    { key: 'F', label: 'Find on Amazon' },
    { key: 'P', label: 'Pause or resume the hunt' },
    { key: 'C', label: 'Clear results' },
    { key: 'S', label: 'Send to Bulk Poster' },
    { key: '?', label: 'Show or hide this sheet' },
  ];

  function dismissShortcutSheet() {
    var root = document.getElementById('overlay-ph-shortcuts');
    if (!root) return;
    root.classList.add('is-leaving');
    window.setTimeout(function () {
      if (root.parentNode) root.parentNode.removeChild(root);
    }, 200);
  }

  function toggleShortcutSheet() {
    if (document.getElementById('overlay-ph-shortcuts')) {
      dismissShortcutSheet();
      return;
    }
    var root = el('div', 'overlay-ph-shortcuts');
    root.id = 'overlay-ph-shortcuts';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', 'Keyboard shortcuts');

    var card = el('div', 'overlay-ph-shortcuts-card');
    var title = el('h2', 'overlay-ph-shortcuts-title');
    title.textContent = 'Keyboard shortcuts';
    card.appendChild(title);

    var list = el('dl', 'overlay-ph-shortcuts-list');
    SHORTCUTS.forEach(function (s) {
      var dt = el('dt');
      var kbd = el('kbd', 'overlay-ph-kbd');
      kbd.textContent = s.key;
      dt.appendChild(kbd);
      var dd = el('dd');
      dd.textContent = s.label;
      list.appendChild(dt);
      list.appendChild(dd);
    });
    card.appendChild(list);

    var note = el('p', 'overlay-ph-shortcuts-note');
    note.textContent = 'Shortcuts stay out of the way while you type in a box';
    card.appendChild(note);

    root.addEventListener('click', function (e) {
      if (e.target === root) dismissShortcutSheet();
    });
    root.appendChild(card);
    document.body.appendChild(root);
    window.requestAnimationFrame(function () {
      root.classList.add('is-visible');
    });
  }

  function isTypingTarget(target) {
    if (!target || target.nodeType !== 1) return false;
    var tag = target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    return !!target.isContentEditable;
  }

  function clickIfUsable(id) {
    var btn = document.getElementById(id);
    if (!btn || btn.disabled) return false;
    try {
      btn.click();
      return true;
    } catch (err) {
      return false;
    }
  }

  function wireKeyboardShortcuts() {
    if (document.body.dataset.overlayPhKeys === '1') return;
    document.body.dataset.overlayPhKeys = '1';
    document.addEventListener('keydown', function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isTypingTarget(e.target)) return;

      if (e.key === 'Escape') {
        dismissShortcutSheet();
        dismissSendPreview();
        return;
      }
      if (e.key === '?') {
        e.preventDefault();
        toggleShortcutSheet();
        return;
      }

      var k = String(e.key || '').toLowerCase();
      if (k === 'f') {
        e.preventDefault();
        clickIfUsable('searchTitles');
      } else if (k === 'p') {
        e.preventDefault();
        if (huntPaused) clickIfUsable('resume_button');
        else clickIfUsable('pause_button');
      } else if (k === 'c') {
        e.preventDefault();
        clickIfUsable('clearResults');
      } else if (k === 's') {
        e.preventDefault();
        if (countResultRows() > 0) clickIfUsable('exportResultsToBulk');
      }
    });
  }

  function boot() {
    try {
      restoreNativeBrowserApis();
    } catch (err) { /* ignore */ }
    try {
      installSoftAlertInterceptor();
    } catch (err) { /* ignore */ }
    document.body.classList.add('overlay-product-hunter');
    document.body.classList.add('overlay-ph-keywords-locked');
    /* Start Search+Results fused in the center — split only after welcome exits */
    document.body.classList.add('overlay-ph-panels-merged');
    document.body.classList.add('overlay-ph-preveal');
    applyDensity(getDensityPref());
    wireKeyboardShortcuts();
    showBootSplash();
    clearPermanentTutorialBlock();
    loadTheme();
    styleHeader();
    ensureFooter();
    layoutPage();
    polishModals();
    wireHuntPauseResume();
    watchHuntFeedback();
    wireSearchTermCounterSync();
    wireBlockListSync();
    wireTransferSentBanner();
    restoreLastTransferBanner();
    syncEmptyResultsTip();
    window.setTimeout(refreshVendorBlockCache, 300);
    window.setTimeout(purgeBlockedResultRows, 400);
    window.setTimeout(purgeBlockedResultRows, 1400);
    if (!isCoachArmed()) hideSpotlight();
    /* Splash holds ~1s, then the page reveals and the welcome modal
       follows (finishBootSequence). Extra timer is a safety net so the
       page can never get stuck hidden. */
    window.setTimeout(finishBootSequence, 1050);
    window.setTimeout(finishBootSequence, 4000);
    bindSearchSpotlightDismiss();
    wireBulkTransfer();
    window.setTimeout(wireBulkTransfer, 800);
    window.setTimeout(wireHuntPauseResume, 500);
    window.setTimeout(syncSearchTermCounter, 0);
    window.setTimeout(syncEmptyResultsTip, 100);
  }

  window.OverlayProductHunter = {
    onKeywordsPasted: onKeywordsPasted,
    showPasteSpotlight: showPasteSpotlight,
    showSearchSpotlight: showSearchSpotlight,
    hideSpotlight: hideSpotlight,
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
