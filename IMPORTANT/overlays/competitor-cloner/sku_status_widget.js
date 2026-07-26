/**
 * Draft listing SKU status — Fetching / Found / Invalid (per-tab bound ASIN).
 */
(function () {
  if (globalThis.__ecomSkuStatusWidget) return;
  globalThis.__ecomSkuStatusWidget = true;

  const TS = globalThis.EcomTrackerSku || {};
  const WIDGET_ID = 'ecom-sku-status-widget';
  const MAX_FETCH_MS = 120000;
  const startedAt = Date.now();

  let lastRenderKey = '';
  let lastFoundKey = '';
  let storageCtx = null;

  function decodeAsin(val) {
    return TS.decodeAsin?.(val) || '';
  }

  function encodeSku(asin) {
    return TS.encodeSku?.(asin) || '';
  }

  function isTrackerSku(val) {
    return TS.isTrackerSku?.(val) || false;
  }

  function isBadSku(val) {
    const t = String(val || '').trim();
    return !t || t === '[object Object]' || /^(\[object Object\])+$/i.test(t) || /^\[object/i.test(t);
  }

  function findSkuInput() {
    const selectors = [
      'input[name="customLabel"]',
      'input[name*="customLabel" i]',
      'input[id*="customLabel" i]',
      'input[aria-label*="Custom label" i]',
      '.smry.summary__title input[name="customLabel"]',
    ];
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (el) return el;
    }
    return null;
  }

  function spinnerSvg() {
    return `<svg class="ecom-sku-spin" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="42" stroke-dashoffset="12"/>
    </svg>`;
  }

  function checkSvg() {
    return `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path fill="currentColor" d="M9.55 17.2 4.8 12.45l1.4-1.42 3.35 3.35 8.25-8.25 1.4 1.42z"/>
    </svg>`;
  }

  function xSvg() {
    return `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path fill="currentColor" d="M6.4 18.65 5.35 17.6 10.95 12 5.35 6.4 6.4 5.35 12 10.95 17.6 5.35 18.65 6.4 13.05 12l5.6 5.6-1.05 1.05L12 13.05z"/>
    </svg>`;
  }

  function injectStyles() {
    if (document.getElementById('ecom-sku-status-styles')) return;
    const style = document.createElement('style');
    style.id = 'ecom-sku-status-styles';
    style.textContent = `
      #${WIDGET_ID} {
        position: fixed;
        right: 18px;
        bottom: 18px;
        z-index: 2147483646;
        display: flex;
        align-items: flex-start;
        gap: 10px;
        min-width: 260px;
        max-width: 340px;
        padding: 12px 14px;
        border-radius: 14px;
        font-family: "Segoe UI", system-ui, -apple-system, sans-serif;
        font-size: 13px;
        line-height: 1.35;
        color: #0f172a;
        background: rgba(255, 255, 255, 0.97);
        border: 1px solid rgba(15, 23, 42, 0.1);
        box-shadow: 0 14px 44px rgba(15, 23, 42, 0.2);
        pointer-events: auto;
      }
      #${WIDGET_ID} .ecom-sku-icon {
        flex: 0 0 32px;
        width: 32px;
        height: 32px;
        border-radius: 9px;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      #${WIDGET_ID} .ecom-sku-body { flex: 1; min-width: 0; }
      #${WIDGET_ID} .ecom-sku-title { font-weight: 700; font-size: 13px; }
      #${WIDGET_ID} .ecom-sku-detail {
        margin-top: 4px;
        font-size: 11.5px;
        color: #475569;
        word-break: break-word;
      }
      #${WIDGET_ID} .ecom-sku-detail code {
        font-family: Consolas, "SF Mono", monospace;
        font-size: 10.5px;
        background: rgba(15, 23, 42, 0.06);
        padding: 1px 5px;
        border-radius: 4px;
      }
      #${WIDGET_ID} .ecom-sku-detail a { color: #2563eb; text-decoration: none; font-weight: 600; }
      #${WIDGET_ID} .ecom-sku-detail a:hover { text-decoration: underline; }
      #${WIDGET_ID}.ecom-sku--fetching { border-color: rgba(79, 70, 229, 0.35); }
      #${WIDGET_ID}.ecom-sku--fetching .ecom-sku-icon { background: #eef2ff; color: #4f46e5; }
      #${WIDGET_ID}.ecom-sku--found { border-color: rgba(21, 128, 61, 0.35); }
      #${WIDGET_ID}.ecom-sku--found .ecom-sku-icon { background: #dcfce7; color: #15803d; }
      #${WIDGET_ID}.ecom-sku--invalid { border-color: rgba(185, 28, 28, 0.35); }
      #${WIDGET_ID}.ecom-sku--invalid .ecom-sku-icon { background: #fee2e2; color: #b91c1c; }
      #${WIDGET_ID}.ecom-sku--idle { display: none; }
      @keyframes ecom-sku-spin { to { transform: rotate(360deg); } }
      .ecom-sku-spin { animation: ecom-sku-spin 0.85s linear infinite; }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function render(state, title, detail, iconHtml) {
    const el = document.getElementById(WIDGET_ID) || (() => {
      injectStyles();
      const node = document.createElement('div');
      node.id = WIDGET_ID;
      node.setAttribute('role', 'status');
      node.setAttribute('aria-live', 'polite');
      (document.body || document.documentElement).appendChild(node);
      return node;
    })();

    const key = `${state}|${title}|${detail}`;
    if (key === lastRenderKey) return;
    lastRenderKey = key;

    el.className = `ecom-sku--${state}`;
    el.innerHTML =
      `<div class="ecom-sku-icon">${iconHtml}</div>` +
      `<div class="ecom-sku-body">` +
      `<div class="ecom-sku-title">${title}</div>` +
      `<div class="ecom-sku-detail">${detail}</div>` +
      `</div>`;
  }

  function isDraftListingPage() {
    const u = String(location.href || '');
    if (/prelist\/identify|prelist\/suggest/i.test(u)) return false;
    return /lstng|\/sl\/list|smart\/create|SellLikeItem/i.test(u);
  }

  function applyResolvedSku(hit, source) {
    const asin = String(hit.asin || '').trim().toUpperCase();
    const sku = String(hit.sku || '').trim() || encodeSku(asin);
    if (!asin || !sku) return null;
    globalThis.EcomDraftSkuSession?.write?.({
      sku,
      asin,
      itemNumber: hit.itemNumber || '',
    });
    globalThis.__ecomCloneDraftSku = { sku, asin, itemNumber: hit.itemNumber || '' };
    globalThis.__ecomEnforceCloneSku?.();
    return { active: true, asin, sku, source, forItem: hit.itemNumber || '' };
  }

  async function resolveContext() {
    const sess = globalThis.EcomDraftSkuSession?.read?.();
    if (sess?.asin) {
      return applyResolvedSku(sess, 'session');
    }

    // Pipeline seeds this key from the isolated injection world
    try {
      const raw = sessionStorage.getItem('clone_pipeline_ctx');
      if (raw) {
        const data = JSON.parse(raw);
        if (data?.asin && data?.sku) {
          return applyResolvedSku(data, 'pipeline_ctx');
        }
      }
    } catch (_) {}

    const draftCtx = globalThis.__ecomCloneDraftSku;
    if (draftCtx?.asin) {
      return applyResolvedSku(draftCtx, 'draft_tab');
    }

    const fieldVal = String(findSkuInput()?.value || '').trim();
    if (isTrackerSku(fieldVal)) {
      const asin = decodeAsin(fieldVal);
      const sku = encodeSku(asin) || fieldVal;
      return applyResolvedSku({ asin, sku, itemNumber: '' }, 'field');
    }

    const resolved = await new Promise((resolve) => {
      chrome.runtime.sendMessage(
        { type: 'clone_suite_resolve_draft_sku', url: location.href },
        (res) => resolve(res?.ok ? res : null)
      );
    });
    if (resolved) {
      return applyResolvedSku(resolved, 'background');
    }

    const sourceItem = globalThis.EcomDraftSkuSession?.sourceItemFromUrl?.() || '';
    if (sourceItem) {
      const itemSku = await new Promise((resolve) => {
        chrome.runtime.sendMessage(
          { type: 'clone_suite_get_item_sku', itemNumber: sourceItem },
          (res) => resolve(res?.ok ? res : null)
        );
      });
      if (itemSku) {
        return applyResolvedSku({ ...itemSku, itemNumber: sourceItem }, 'item_map');
      }
    }

    if (isDraftListingPage()) {
      // Only keep the spinner when a clone session expects an ASIN
      try {
        const raw =
          sessionStorage.getItem('ecom_clone_draft_sku') ||
          sessionStorage.getItem('clone_pipeline_ctx');
        if (raw) {
          const data = JSON.parse(raw);
          if (data?.asin) {
            chrome.runtime.sendMessage({ type: 'clone_suite_resolve_draft_sku', url: location.href });
            return { active: true, asin: '', sku: '', retrying: true };
          }
        }
      } catch (_) {}
      return { active: false };
    }

    return { active: false };
  }

  function evaluate(ctx, fieldVal) {
    const val = String(fieldVal || '').trim();
    const expectedAsin = String(ctx.asin || '').trim().toUpperCase();
    const expectedSku = String(ctx.sku || '').trim() || encodeSku(expectedAsin);
    const amazonUrl = expectedAsin
      ? `https://www.amazon.com/dp/${encodeURIComponent(expectedAsin)}`
      : '';

    if (!ctx.active) {
      return { state: 'idle' };
    }

    if (ctx.retrying || !expectedAsin || !expectedSku) {
      globalThis.__ecomEnforceCloneSku?.();
      return {
        state: 'fetching',
        title: 'Applying SKU',
        detail: 'Syncing this tab with its Amazon ASIN…',
        icon: spinnerSvg(),
      };
    }

    const fieldAsin = decodeAsin(val);
    const matches = val === expectedSku || fieldAsin === expectedAsin;

    if (matches && isTrackerSku(val)) {
      return {
        state: 'found',
        title: 'SKU Found',
        detail:
          `<strong>${expectedAsin}</strong> · <code>${expectedSku}</code> · ` +
          `<a href="${amazonUrl}" target="_blank" rel="noopener">Open Amazon</a>`,
        icon: checkSvg(),
        stable: true,
      };
    }

    if (fieldAsin && fieldAsin !== expectedAsin && isTrackerSku(val)) {
      globalThis.__ecomEnforceCloneSku?.();
      return {
        state: 'fetching',
        title: 'Fixing SKU',
        detail: `Blocking wrong ASIN <code>${fieldAsin}</code> — setting <code>${expectedAsin}</code>`,
        icon: spinnerSvg(),
      };
    }

    if (Date.now() - startedAt > MAX_FETCH_MS) {
      return {
        state: 'invalid',
        title: 'SKU timeout',
        detail: `Could not set <code>${expectedSku}</code> on custom label.`,
        icon: xSvg(),
      };
    }

    globalThis.__ecomEnforceCloneSku?.();

    const badNote = isBadSku(val) ? ' (replacing bad value)' : '';
    return {
      state: 'fetching',
      title: 'Applying SKU',
      detail:
        `ASIN <code>${expectedAsin}</code> → label <code>${expectedSku}</code>${badNote}`,
      icon: spinnerSvg(),
    };
  }

  async function refresh() {
    try {
      storageCtx = await resolveContext();
      const input = findSkuInput();
      const result = evaluate(storageCtx, input?.value || '');

      if (result.state === 'idle') {
        const el = document.getElementById(WIDGET_ID);
        if (el) el.className = 'ecom-sku--idle';
        lastRenderKey = '';
        lastFoundKey = '';
        return result;
      }

      if (result.state === 'found') {
        const foundKey = `${storageCtx.asin}|${storageCtx.sku}`;
        if (lastFoundKey && lastFoundKey !== foundKey) {
          globalThis.__ecomEnforceCloneSku?.();
        }
        lastFoundKey = foundKey;
      }

      render(result.state, result.title, result.detail, result.icon);
      return result;
    } catch (err) {
      render('invalid', 'SKU error', String(err.message || err), xSvg());
      return { state: 'invalid' };
    }
  }

  function watchSkuField() {
    const input = findSkuInput();
    if (!input || input.dataset.ecomSkuStatusWatch) return;
    input.dataset.ecomSkuStatusWatch = '1';
    const bump = () => refresh();
    input.addEventListener('input', bump);
    input.addEventListener('change', bump);
    new MutationObserver(bump).observe(input, { attributes: true, attributeFilter: ['value'] });
  }

  const poll = setInterval(() => {
    watchSkuField();
    refresh();
  }, 250);

  setTimeout(() => clearInterval(poll), MAX_FETCH_MS + 5000);

  globalThis.EcomSkuStatusWidget = { refresh };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => refresh());
  } else {
    refresh();
  }
})();
