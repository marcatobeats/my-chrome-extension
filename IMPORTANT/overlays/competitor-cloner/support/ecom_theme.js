/**
 * Global EcomSniper theme — system / light / dark, synced via chrome.storage.local.
 */
(function (global) {
  const MODE_KEY = 'ecom_ui_theme_mode';
  const RESOLVED_CACHE = 'ecom_ui_theme_resolved';
  const LEGACY_KEYS = ['clone_ui_theme', 'ecom_popup_theme'];
  const MODES = ['system', 'light', 'dark'];

  function systemPrefersDark() {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  }

  function resolveMode(mode) {
    if (mode === 'light') return 'light';
    if (mode === 'dark') return 'dark';
    return systemPrefersDark() ? 'dark' : 'light';
  }

  function normalizeMode(mode) {
    return MODES.includes(mode) ? mode : 'system';
  }

  function cacheResolved(mode, resolved) {
    try {
      localStorage.setItem(MODE_KEY, mode);
      localStorage.setItem(RESOLVED_CACHE, resolved);
    } catch (_) {}
  }

  function apply(mode) {
    const normalized = normalizeMode(mode);
    const resolved = resolveMode(normalized);
    const root = document.documentElement;
    root.setAttribute('data-theme', resolved);
    root.setAttribute('data-theme-mode', normalized);
    root.style.colorScheme = resolved;
    cacheResolved(normalized, resolved);
    updateToggle(normalized, resolved);
    return { mode: normalized, resolved };
  }

  function findToggle() {
    return (
      document.getElementById('theme_toggle') ||
      document.getElementById('themeToggle') ||
      document.querySelector('[data-ecom-theme-toggle]')
    );
  }

  function updateToggle(mode, resolved) {
    const btn = findToggle();
    if (!btn) return;

    btn.hidden = false;
    btn.removeAttribute('aria-hidden');
    btn.tabIndex = 0;

    const labels = {
      system: 'System theme (' + resolved + ')',
      light: 'Light theme',
      dark: 'Dark theme',
    };

    btn.setAttribute('data-theme-mode', mode);
    document.documentElement.setAttribute('data-theme-mode', mode);
    btn.setAttribute('aria-pressed', resolved === 'dark' ? 'true' : 'false');
    btn.title = labels[mode] || 'Theme';
    btn.setAttribute('aria-label', 'Theme: ' + (labels[mode] || mode) + '. Click to change.');

    if (btn.id === 'themeToggle' && !btn.querySelector('svg')) {
      btn.textContent = mode === 'system' ? 'Auto' : mode === 'light' ? 'Dark' : 'Light';
    }
  }

  function migrateMode(raw) {
    if (MODES.includes(raw)) return raw;
    if (raw === 'light' || raw === 'dark') return raw;
    return 'system';
  }

  async function loadMode() {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.get([MODE_KEY, ...LEGACY_KEYS], (data) => {
          if (data[MODE_KEY]) {
            resolve(migrateMode(data[MODE_KEY]));
            return;
          }
          if (data.clone_ui_theme) {
            resolve(migrateMode(data.clone_ui_theme));
            return;
          }
          if (data.ecom_popup_theme) {
            resolve(migrateMode(data.ecom_popup_theme));
            return;
          }
          resolve('system');
        });
      } catch (_) {
        resolve(migrateMode(localStorage.getItem(MODE_KEY) || 'system'));
      }
    });
  }

  async function saveMode(mode) {
    const normalized = normalizeMode(mode);
    const resolved = resolveMode(normalized);
    const payload = {
      [MODE_KEY]: normalized,
      clone_ui_theme: resolved,
      ecom_popup_theme: resolved,
    };
    try {
      await chrome.storage.local.set(payload);
    } catch (_) {}
    cacheResolved(normalized, resolved);
    return normalized;
  }

  function nextMode(current) {
    const i = MODES.indexOf(normalizeMode(current));
    return MODES[(i + 1) % MODES.length];
  }

  let systemListener = null;

  function watchSystem() {
    if (systemListener) return;
    try {
      systemListener = window.matchMedia('(prefers-color-scheme: dark)');
      const handler = () => {
        const mode = document.documentElement.getAttribute('data-theme-mode') || 'system';
        if (mode === 'system') apply('system');
      };
      if (systemListener.addEventListener) {
        systemListener.addEventListener('change', handler);
      } else if (systemListener.addListener) {
        systemListener.addListener(handler);
      }
    } catch (_) {}
  }

  function bindToggle() {
    const btn = findToggle();
    if (!btn || btn.dataset.ecomThemeBound === '1') return;
    btn.dataset.ecomThemeBound = '1';
    btn.addEventListener('click', async () => {
      const current = document.documentElement.getAttribute('data-theme-mode') || 'system';
      const mode = nextMode(current);
      await saveMode(mode);
      apply(mode);
    });
  }

  function listenStorage() {
    try {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local') return;
        if (!changes[MODE_KEY] && !changes.clone_ui_theme && !changes.ecom_popup_theme) return;
        const mode = changes[MODE_KEY]?.newValue || changes.clone_ui_theme?.newValue || changes.ecom_popup_theme?.newValue;
        if (mode) apply(migrateMode(mode));
      });
    } catch (_) {}
  }

  async function init(options) {
    const mode = await loadMode();
    apply(mode);
    watchSystem();
    listenStorage();
    if (!options || options.bindToggle !== false) bindToggle();
    return mode;
  }

  global.EcomTheme = {
    MODE_KEY,
    MODES,
    init,
    apply,
    loadMode,
    saveMode,
    resolveMode,
    nextMode,
    bindToggle,
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      init().catch(() => {});
    });
  } else {
    init().catch(() => {});
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
