/**
 * Popup overlay: OpenAI API key field + toast.
 * Injects into the extension popup; saves to chrome.storage.local.
 */
(function () {
  var STORAGE_KEY = '_overlay_openai_api_key';
  var toastTimer = null;

  function maskKey(key) {
    if (!key || typeof key !== 'string') return '';
    var k = key.trim();
    if (k.length < 12) return '•••• saved';
    return k.slice(0, 7) + '…' + k.slice(-4);
  }

  function ensureToast() {
    var el = document.getElementById('overlay-openai-toast');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'overlay-openai-toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.appendChild(el);
    return el;
  }

  function showToast(message, kind) {
    var el = ensureToast();
    el.textContent = message;
    el.classList.remove('is-visible', 'is-ok', 'is-error');
    if (kind === 'ok') el.classList.add('is-ok');
    if (kind === 'error') el.classList.add('is-error');
    // force reflow so re-show animates
    void el.offsetWidth;
    el.classList.add('is-visible');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove('is-visible');
    }, 2600);
  }

  function setStatus(text, saved) {
    var status = document.getElementById('overlay-openai-key-status');
    if (!status) return;
    status.textContent = text;
    status.classList.toggle('is-saved', !!saved);
    status.classList.toggle('is-empty', !saved);
  }

  function loadKey() {
    chrome.storage.local.get(STORAGE_KEY, function (data) {
      var key = data && data[STORAGE_KEY];
      var input = document.getElementById('overlay-openai-key-input');
      if (key) {
        if (input) input.value = key;
        setStatus('Saved: ' + maskKey(key), true);
      } else {
        setStatus('No key saved yet — Opti titles need this.', false);
      }
    });
  }

  function saveKey() {
    var input = document.getElementById('overlay-openai-key-input');
    var raw = (input && input.value) || '';
    var key = raw.trim();

    if (!key) {
      chrome.storage.local.remove(STORAGE_KEY, function () {
        setStatus('No key saved yet — Opti titles need this.', false);
        showToast('OpenAI key cleared.', 'ok');
      });
      return;
    }

    if (!/^sk-/.test(key)) {
      showToast('That doesn’t look like an OpenAI key (should start with sk-).', 'error');
      return;
    }

    var payload = {};
    payload[STORAGE_KEY] = key;
    chrome.storage.local.set(payload, function () {
      if (chrome.runtime.lastError) {
        showToast('Could not save key: ' + chrome.runtime.lastError.message, 'error');
        return;
      }
      setStatus('Saved: ' + maskKey(key), true);
      showToast('OpenAI key saved.', 'ok');
    });
  }

  function buildPanel() {
    if (document.getElementById('overlay-openai-key-panel')) return;

    var panel = document.createElement('div');
    panel.id = 'overlay-openai-key-panel';
    panel.innerHTML =
      '<h3>OpenAI API key</h3>' +
      '<p class="overlay-openai-hint">Used for Opti-List titles (o3-mini). Pasted key stays on this device only.</p>' +
      '<div id="overlay-openai-key-row">' +
      '<input id="overlay-openai-key-input" type="password" autocomplete="off" spellcheck="false" placeholder="sk-..." />' +
      '<button type="button" id="overlay-openai-key-submit">Save</button>' +
      '</div>' +
      '<div id="overlay-openai-key-status" class="is-empty"></div>';

    // Prefer always-visible status area so the key field isn't stuck inside hidden features.
    var statusBox = document.getElementById('status_container');
    var features = document.getElementById('user_features_containers');
    if (statusBox && statusBox.parentNode) {
      statusBox.parentNode.insertBefore(panel, statusBox.nextSibling);
    } else if (features && features.parentNode) {
      features.insertBefore(panel, features.firstChild);
    } else {
      document.body.insertBefore(panel, document.body.firstChild);
    }

    var input = document.getElementById('overlay-openai-key-input');
    var btn = document.getElementById('overlay-openai-key-submit');
    if (btn) btn.addEventListener('click', saveKey);
    if (input) {
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          saveKey();
        }
      });
    }

    loadKey();
  }

  function boot() {
    buildPanel();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
