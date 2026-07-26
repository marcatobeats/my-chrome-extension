/**
 * DropSync: ChatGPT keyword helper + guided return to Product Hunter.
 * 1) Reads ?dsq= → types prompt → sends
 * 2) Shows onboarding coach: copy list → back to Product Hunter
 */
(function () {
  'use strict';

  var PARAM =
    (typeof OVERLAY !== 'undefined' && OVERLAY.chatgptPromptParam) || 'dsq';
  var FROM_PARAM = 'dsfrom';
  var RET_PARAM = 'dsret';
  var GUIDE_KEY = '_overlay_ds_chatgpt_guide';
  var PH_PATH =
    (typeof OVERLAY !== 'undefined' && OVERLAY.productHunterPath) ||
    'cd534a47/product_finder.html';

  function readParam(name) {
    try {
      return new URLSearchParams(window.location.search).get(name) || '';
    } catch (err) {
      return '';
    }
  }

  function scrubParams() {
    try {
      var u = new URL(window.location.href);
      var changed = false;
      [PARAM, FROM_PARAM, RET_PARAM].forEach(function (key) {
        if (u.searchParams.has(key)) {
          u.searchParams.delete(key);
          changed = true;
        }
      });
      if (!changed) return;
      var next = u.pathname + (u.search ? u.search : '') + u.hash;
      window.history.replaceState({}, '', next);
    } catch (err) { /* ignore */ }
  }

  function resolveProductHunterUrl(storedRet) {
    var url = '';
    if (storedRet && /^https?:\/\//i.test(storedRet)) url = storedRet;
    else {
      try {
        if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getURL) {
          url = chrome.runtime.getURL(PH_PATH);
        }
      } catch (err) { /* ignore */ }
    }
    if (!url) return '';
    try {
      var u = new URL(url);
      u.searchParams.set('dsback', '1');
      return u.toString();
    } catch (err) {
      return url + (url.indexOf('?') >= 0 ? '&' : '?') + 'dsback=1';
    }
  }

  function markProductHunterReturned() {
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.set({ _overlay_ph_flow: 'returned' });
      }
    } catch (err) { /* ignore */ }
  }

  function saveGuideSession(retUrl, extra) {
    try {
      var data = {
        active: true,
        ret: retUrl || '',
        started: Date.now(),
      };
      if (extra) {
        Object.keys(extra).forEach(function (key) {
          data[key] = extra[key];
        });
      }
      sessionStorage.setItem(GUIDE_KEY, JSON.stringify(data));
    } catch (err) { /* ignore */ }
  }

  function loadGuideSession() {
    try {
      var raw = sessionStorage.getItem(GUIDE_KEY);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (err) {
      return null;
    }
  }

  function clearGuideSession() {
    try {
      sessionStorage.removeItem(GUIDE_KEY);
    } catch (err) { /* ignore */ }
  }

  function findComposer() {
    return (
      document.querySelector('#prompt-textarea') ||
      document.querySelector('[data-testid="prompt-textarea"]') ||
      document.querySelector('div.ProseMirror[contenteditable="true"]') ||
      document.querySelector('[contenteditable="true"][data-placeholder]') ||
      document.querySelector('textarea[placeholder*="Message"]') ||
      document.querySelector('textarea[placeholder*="Ask"]')
    );
  }

  function findSendButton() {
    return (
      document.querySelector('[data-testid="send-button"]') ||
      document.querySelector('#composer-submit-button') ||
      document.querySelector('button[aria-label="Send prompt"]') ||
      document.querySelector('button[aria-label*="Send"]')
    );
  }

  function setComposerText(el, text) {
    el.focus();
    if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
      var proto = window.HTMLTextAreaElement
        ? window.HTMLTextAreaElement.prototype
        : null;
      var desc = proto && Object.getOwnPropertyDescriptor(proto, 'value');
      if (desc && desc.set) desc.set.call(el, text);
      else el.value = text;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }
    try {
      document.execCommand('selectAll', false, null);
      document.execCommand('insertText', false, text);
    } catch (err) {
      el.textContent = text;
    }
    el.dispatchEvent(
      new InputEvent('input', {
        bubbles: true,
        cancelable: true,
        inputType: 'insertText',
        data: text,
      })
    );
  }

  function pressEnter(el) {
    var opts = {
      key: 'Enter',
      code: 'Enter',
      keyCode: 13,
      which: 13,
      bubbles: true,
      cancelable: true,
    };
    el.dispatchEvent(new KeyboardEvent('keydown', opts));
    el.dispatchEvent(new KeyboardEvent('keyup', opts));
  }

  function submitPrompt(el) {
    var btn = findSendButton();
    if (btn && !btn.disabled && btn.getAttribute('aria-disabled') !== 'true') {
      btn.click();
      return;
    }
    pressEnter(el);
  }

  function getAssistantMessages() {
    return document.querySelectorAll(
      '[data-message-author-role="assistant"], [data-testid="assistant-message"]'
    );
  }

  function getLastAssistantText() {
    var messages = getAssistantMessages();
    if (!messages.length) return '';
    var last = messages[messages.length - 1];
    return (last.innerText || last.textContent || '').trim();
  }

  function ensureStyles() {
    if (document.getElementById('overlay-ds-chatgpt-guide-css')) return;
    var style = document.createElement('style');
    style.id = 'overlay-ds-chatgpt-guide-css';
    style.textContent =
      '#overlay-ds-chatgpt-guide{position:fixed;right:16px;bottom:16px;z-index:2147483646;' +
      'width:min(360px,calc(100vw - 24px));padding:16px;border-radius:14px;background:#ffffff;' +
      'color:#0f172a;border:1px solid #e2e8f0;box-shadow:0 18px 48px rgba(0,0,0,.28);' +
      'font-family:"Plus Jakarta Sans",ui-sans-serif,system-ui,sans-serif;letter-spacing:-.01em}' +
      '#overlay-ds-chatgpt-guide .ds-g-brand{font-size:12px;font-weight:700;color:#0e7cf2;margin:0 0 6px;' +
      'display:flex;align-items:center;gap:6px}' +
      '#overlay-ds-chatgpt-guide .ds-g-title{font-size:16px;font-weight:800;margin:0 0 8px;line-height:1.25;color:#0f172a}' +
      '#overlay-ds-chatgpt-guide .ds-g-copy{margin:0 0 14px;font-size:13px;line-height:1.45;color:#64748b}' +
      '#overlay-ds-chatgpt-guide .ds-g-actions{display:grid;gap:8px}' +
      '#overlay-ds-chatgpt-guide button,#overlay-ds-chatgpt-guide a.ds-g-btn{' +
      'display:inline-flex;align-items:center;justify-content:center;width:100%;height:42px;padding:0 12px;' +
      'border-radius:8px;font:inherit;font-size:13px;font-weight:700;text-decoration:none;cursor:pointer;border:1px solid #cbd5e1}' +
      '#overlay-ds-chatgpt-guide .ds-g-primary{background:#0e7cf2;border-color:#0e7cf2;color:#fff}' +
      '#overlay-ds-chatgpt-guide .ds-g-primary:hover{background:#0b6ad4}' +
      '#overlay-ds-chatgpt-guide .ds-g-secondary{background:#f8fafc;color:#0f172a;width:100%}' +
      '#overlay-ds-chatgpt-guide .ds-g-toast{margin-top:8px;font-size:12px;font-weight:600;color:#059669}' +
      '#overlay-ds-copy-toast{position:fixed;left:50%;top:20px;z-index:2147483647;' +
      'display:inline-flex;align-items:flex-start;gap:12px;max-width:min(420px,calc(100vw - 28px));' +
      'padding:14px 16px;border-radius:14px;border:1px solid #93c5fd;' +
      'background:linear-gradient(145deg,#fff 0%,#eff6ff 100%);' +
      'box-shadow:0 0 0 1px rgba(14,124,242,.12),0 18px 48px rgba(0,0,0,.28);' +
      'font-family:"Plus Jakarta Sans",ui-sans-serif,system-ui,sans-serif;letter-spacing:-.01em;' +
      'opacity:0;transform:translateX(-50%) translateY(-10px);pointer-events:none;' +
      'transition:opacity .22s ease,transform .28s cubic-bezier(.22,1.12,.36,1)}' +
      '#overlay-ds-copy-toast.is-visible{opacity:1;transform:translateX(-50%) translateY(0)}' +
      '#overlay-ds-copy-toast .ds-ct-icon{flex:0 0 auto;width:40px;height:40px;border-radius:10px;' +
      'display:inline-flex;align-items:center;justify-content:center;background:#fff;border:1px solid #dbeafe;font-size:22px;line-height:1}' +
      '#overlay-ds-copy-toast .ds-ct-title{font-size:15px;font-weight:800;color:#0f172a;line-height:1.25}' +
      '#overlay-ds-copy-toast .ds-ct-sub{margin-top:3px;font-size:13px;font-weight:600;color:#475569;line-height:1.35}';
    document.documentElement.appendChild(style);
  }

  function showCopyToast(title, subtitle) {
    ensureStyles();
    var el = document.getElementById('overlay-ds-copy-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'overlay-ds-copy-toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      el.innerHTML =
        '<span class="ds-ct-icon" aria-hidden="true">\u2705</span>' +
        '<div class="ds-ct-body">' +
        '<div class="ds-ct-title" id="overlay-ds-copy-toast-title"></div>' +
        '<div class="ds-ct-sub" id="overlay-ds-copy-toast-sub"></div>' +
        '</div>';
      document.body.appendChild(el);
    }
    var titleEl = document.getElementById('overlay-ds-copy-toast-title');
    var subEl = document.getElementById('overlay-ds-copy-toast-sub');
    if (titleEl) titleEl.textContent = title || 'Keywords copied';
    if (subEl) subEl.textContent = subtitle || '';
    el.classList.remove('is-visible');
    void el.offsetWidth;
    el.classList.add('is-visible');
  }

  function returnToProductHunter(hunterUrl) {
    markProductHunterReturned();
    clearGuideSession();

    function closeChatGptTabLater() {
      window.setTimeout(function () {
        try {
          if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
            chrome.runtime.sendMessage({ type: 'overlay-close-chatgpt-tab' });
          }
        } catch (err) { /* ignore */ }
      }, 1400);
    }

    function fallbackNavigate() {
      if (hunterUrl) window.location.href = hunterUrl;
    }

    closeChatGptTabLater();

    try {
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
        chrome.runtime.sendMessage(
          { type: 'overlay-focus-product-hunter', url: hunterUrl },
          function (response) {
            if (chrome.runtime.lastError || !response || !response.ok) {
              fallbackNavigate();
            }
          }
        );
        return;
      }
    } catch (err) { /* ignore */ }
    fallbackNavigate();
  }

  function showGuide(retUrl, resumeState) {
    ensureStyles();
    var existing = document.getElementById('overlay-ds-chatgpt-guide');
    if (existing) existing.remove();

    var hunterUrl = resolveProductHunterUrl(retUrl);
    var stages = [
      {
        title: 'Wait for your list',
        copy: 'ChatGPT is writing. This updates when ready.',
      },
      {
        title: 'Copy your keywords',
        copy: 'One tap copies the whole list.',
      },
      {
        title: 'Keywords copied',
        copy: 'Heading back to Product Hunter…',
      },
    ];
    var stage = resumeState && resumeState.stage != null ? resumeState.stage : 0;
    var copied = !!(resumeState && resumeState.copied);
    var returning = false;

    var root = document.createElement('div');
    root.id = 'overlay-ds-chatgpt-guide';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', 'DropSync Product Hunter guide');

    root.innerHTML =
      '<div class="ds-g-brand"><span aria-hidden="true">\uD83D\uDD17</span> DropSync / Product Hunter</div>' +
      '<div class="ds-g-title" id="overlay-ds-guide-title"></div>' +
      '<p class="ds-g-copy" id="overlay-ds-guide-copy"></p>' +
      '<div class="ds-g-actions">' +
      '<button type="button" class="ds-g-btn ds-g-primary" id="overlay-ds-copy-keywords" hidden>Copy keywords</button>' +
      '</div>' +
      '<div class="ds-g-toast" id="overlay-ds-guide-toast" hidden></div>';

    document.body.appendChild(root);

    var titleEl = document.getElementById('overlay-ds-guide-title');
    var copyEl = document.getElementById('overlay-ds-guide-copy');
    var copyBtn = document.getElementById('overlay-ds-copy-keywords');
    var toast = document.getElementById('overlay-ds-guide-toast');

    function flash(msg) {
      if (!toast) return;
      toast.hidden = false;
      toast.textContent = msg;
      window.setTimeout(function () {
        toast.hidden = true;
      }, 2500);
    }

    function beginAutoReturn() {
      if (returning) return;
      returning = true;
      copied = true;
      stage = 2;
      saveGuideSession(retUrl, { stage: 2, copied: true, returning: true });
      renderStage();
      if (copyBtn) copyBtn.hidden = true;
      showCopyToast('Keywords copied', 'Taking you back to Product Hunter…');
      window.setTimeout(function () {
        returnToProductHunter(hunterUrl);
      }, 1300);
    }

    function renderStage() {
      var current = stages[stage] || stages[0];
      if (titleEl) titleEl.textContent = current.title;
      if (copyEl) copyEl.textContent = current.copy;
      if (copyBtn) copyBtn.hidden = stage !== 1;
    }

    renderStage();

    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        var text = getLastAssistantText();
        if (!text || text.length < 20) {
          flash('Still waiting for the list — give ChatGPT a moment.');
          stage = 0;
          renderStage();
          return;
        }
        function ok() {
          beginAutoReturn();
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(ok, function () {
            flash('Could not copy automatically — try again in a moment.');
          });
        } else {
          flash('Could not copy automatically — try again in a moment.');
        }
      });
    }

    if (copied && stage >= 2 && !(resumeState && resumeState.returning)) {
      beginAutoReturn();
    } else if (resumeState && resumeState.returning) {
      window.setTimeout(function () {
        returnToProductHunter(hunterUrl);
      }, 400);
    }

    var tries = 0;
    var watch = window.setInterval(function () {
      tries += 1;
      if (stage > 0) {
        window.clearInterval(watch);
        return;
      }
      var text = getLastAssistantText();
      if ((text && text.length > 80) || tries > 90) {
        stage = 1;
        saveGuideSession(retUrl, { stage: 1, copied: false });
        renderStage();
        window.clearInterval(watch);
      }
    }, 1000);
  }

  function runAutofill(prompt, attempt) {
    var el = findComposer();
    if (!el) {
      if (attempt < 50) {
        window.setTimeout(function () {
          runAutofill(prompt, attempt + 1);
        }, 300);
      }
      return;
    }

    setComposerText(el, prompt);
    window.setTimeout(function () {
      submitPrompt(el);
      window.setTimeout(function () {
        var again = findComposer();
        if (again) submitPrompt(again);
      }, 600);
    }, 350);
  }

  var prompt = readParam(PARAM).trim();
  var fromHunter = readParam(FROM_PARAM) === 'ph' || !!prompt;
  var retUrl = readParam(RET_PARAM);

  if (prompt) {
    if (fromHunter) saveGuideSession(retUrl);
    scrubParams();
    function start() {
      var session = loadGuideSession() || { ret: retUrl };
      showGuide(session.ret || retUrl, session);
      runAutofill(prompt, 0);
    }
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', start);
    } else {
      start();
    }
    return;
  }

  /* Persist coach if user navigates inside ChatGPT mid-flow */
  var session = loadGuideSession();
  if (session && session.active) {
    function resume() {
      showGuide(session.ret || '', session);
    }
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', resume);
    } else {
      resume();
    }
  }
})();
