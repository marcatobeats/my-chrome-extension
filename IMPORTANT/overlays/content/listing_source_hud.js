/**
 * Listing price HUD — silent handle while the draft fills.
 * No progress toast. Side handle holds details; brief green pill only on match.
 */
(function () {
  'use strict';

  if (globalThis.__ecomListingSourceHud) return;
  globalThis.__ecomListingSourceHud = true;

  const HUD_ID = 'ecom-listing-source-hud';
  const HANDLE_ID = 'ecom-listing-source-handle';
  const COMPETITOR_KEY = 'ecom_clone_price_hud';
  const AMAZON_STORE = 'opti_amazon_source_hud';
  const SUCCESS_HOLD_MS = 2200;

  let state = { competitor: null, amazon: null };
  /** handle | toast | drawer | docking */
  let uiMode = 'handle';
  let matchLatched = false;
  let toastTimer = null;
  let lastDrawerKey = '';
  let lastToastText = '';

  function esc(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function parseMoney(n) {
    const PP = globalThis.EcomPriceParse;
    if (PP?.parseLivePrice) {
      const v = PP.parseLivePrice(n);
      if (Number.isFinite(v)) return v;
    }
    const v = parseFloat(String(n ?? '').replace(/[^0-9.]/g, ''));
    return Number.isFinite(v) ? v : NaN;
  }

  function money(n) {
    const v = typeof n === 'number' ? n : parseMoney(n);
    if (!Number.isFinite(v)) return '—';
    const PP = globalThis.EcomPriceParse;
    return `$${PP?.formatPrice ? PP.formatPrice(v) : v.toFixed(2)}`;
  }

  function findDraftPriceInput() {
    const selectors = [
      '.smry.summary__price input[name="price"]',
      'input[name="price"]',
      '[data-testid="price"] input',
      '.summary__price input',
    ];
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (el) return el;
    }
    return null;
  }

  function readDraftPrice() {
    return parseMoney(findDraftPriceInput()?.value || '');
  }

  function isOptiAmazon(amazon) {
    if (!amazon) return false;
    const src = String(amazon.source || '').toLowerCase();
    if (src === 'clone') return false;
    return !!(amazon.asin || amazon.amazonUrl);
  }

  function priceOnlyAmazonUrl(url) {
    try {
      const u = new URL(url);
      u.searchParams.set('ecomPriceOnly', '1');
      return u.toString();
    } catch (_) {
      const join = String(url).includes('?') ? '&' : '?';
      return `${url}${join}ecomPriceOnly=1`;
    }
  }

  function injectStyles() {
    if (document.getElementById('ecom-listing-source-hud-styles')) return;
    const style = document.createElement('style');
    style.id = 'ecom-listing-source-hud-styles';
    style.textContent = `
      #${HUD_ID} {
        position: fixed;
        z-index: 2147483646;
        font: 13px/1.4 system-ui, -apple-system, Segoe UI, sans-serif;
        color: #f8fafc;
        overflow: hidden;
        transform-origin: center bottom;
        transition:
          transform 0.45s cubic-bezier(0.22, 1, 0.36, 1),
          opacity 0.35s ease,
          background 0.3s ease,
          border-color 0.3s ease,
          border-radius 0.35s ease,
          width 0.45s cubic-bezier(0.22, 1, 0.36, 1),
          max-width 0.45s cubic-bezier(0.22, 1, 0.36, 1),
          right 0.45s cubic-bezier(0.22, 1, 0.36, 1),
          left 0.45s cubic-bezier(0.22, 1, 0.36, 1),
          top 0.45s cubic-bezier(0.22, 1, 0.36, 1),
          bottom 0.45s cubic-bezier(0.22, 1, 0.36, 1),
          box-shadow 0.3s ease;
      }

      /* Success toast only — never used for progress */
      #${HUD_ID}.is-toast {
        left: 50%;
        right: auto;
        top: auto;
        bottom: 28px;
        width: max-content;
        max-width: min(460px, calc(100vw - 32px));
        transform: translate3d(-50%, 0, 0);
        border-radius: 999px;
        box-shadow: 0 12px 36px rgba(22, 101, 52, 0.4);
        background: #166534;
        border: 1px solid rgba(134, 239, 172, 0.4);
        padding: 0;
      }
      #${HUD_ID} .hud-toast-msg { display: none; }
      #${HUD_ID}.is-toast .hud-toast-msg {
        display: block;
        padding: 12px 22px;
        font: 600 14px/1.3 system-ui, sans-serif;
        color: #ecfdf5;
        text-align: center;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        max-width: min(460px, calc(100vw - 32px));
      }
      #${HUD_ID}.is-toast .hud-drawer { display: none !important; }

      #${HUD_ID}.is-docking {
        pointer-events: none;
        opacity: 0;
        right: 0;
        left: auto;
        bottom: 50%;
        transform: translate3d(36%, 50%, 0) scale(0.18);
        border-radius: 12px;
      }

      /* Full details only in drawer */
      #${HUD_ID}.is-drawer {
        top: 72px;
        right: 18px;
        left: auto;
        bottom: auto;
        width: min(380px, calc(100vw - 28px));
        max-width: min(380px, calc(100vw - 28px));
        transform: translate3d(0, 0, 0);
        background: #0f172a;
        border: 1px solid rgba(148, 163, 184, 0.35);
        border-radius: 14px;
        box-shadow: 0 14px 44px rgba(15, 23, 42, 0.4);
        transform-origin: right center;
      }
      #${HUD_ID}.is-drawer .hud-toast-msg { display: none !important; }
      #${HUD_ID}.is-drawer .hud-drawer { display: block; }

      #${HUD_ID}.is-away {
        opacity: 0;
        pointer-events: none;
        transform: translate3d(120%, 0, 0) scale(0.92);
      }

      #${HANDLE_ID} {
        position: fixed;
        top: 50%;
        right: 0;
        z-index: 2147483646;
        transform: translate3d(100%, -50%, 0);
        opacity: 0;
        pointer-events: none;
        transition:
          transform 0.45s cubic-bezier(0.22, 1, 0.36, 1) 0.04s,
          opacity 0.3s ease 0.04s;
      }
      #${HANDLE_ID}.is-visible {
        transform: translate3d(0, -50%, 0);
        opacity: 1;
        pointer-events: auto;
      }
      #${HANDLE_ID} button {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 6px;
        border: 0;
        cursor: pointer;
        padding: 14px 8px;
        border-radius: 12px 0 0 12px;
        background: #15803d;
        color: #ecfdf5;
        box-shadow: -4px 8px 24px rgba(21, 128, 61, 0.35);
        font: 700 11px/1.2 system-ui, sans-serif;
        writing-mode: vertical-rl;
        text-orientation: mixed;
        letter-spacing: 0.04em;
      }
      #${HANDLE_ID} button:hover { background: #16a34a; }
      #${HANDLE_ID}.is-waiting button {
        background: #334155;
        color: #e2e8f0;
        box-shadow: -4px 8px 24px rgba(15, 23, 42, 0.35);
      }
      #${HANDLE_ID}.is-waiting button:hover { background: #475569; }
      #${HANDLE_ID}.is-alert button {
        background: #991b1b;
        box-shadow: -4px 8px 24px rgba(153, 27, 27, 0.35);
      }
      #${HANDLE_ID}.is-alert button:hover { background: #b91c1c; }
      #${HANDLE_ID} .handle-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #86efac;
        writing-mode: horizontal-tb;
        box-shadow: 0 0 0 3px rgba(134, 239, 172, 0.25);
      }
      #${HANDLE_ID}.is-waiting .handle-dot {
        background: #fbbf24;
        box-shadow: 0 0 0 3px rgba(251, 191, 36, 0.25);
        animation: ecom-hud-pulse 1.6s ease-in-out infinite;
      }
      #${HANDLE_ID}.is-alert .handle-dot {
        background: #fca5a5;
        box-shadow: 0 0 0 3px rgba(252, 165, 165, 0.25);
      }
      @keyframes ecom-hud-pulse {
        0%, 100% { opacity: 1; }
        50% { opacity: 0.45; }
      }
      @media (prefers-reduced-motion: reduce) {
        #${HANDLE_ID}.is-waiting .handle-dot { animation: none; }
      }

      #${HUD_ID} .hud-head {
        display: flex; align-items: center; gap: 8px;
        padding: 10px 12px; background: #1e293b; user-select: none;
      }
      #${HUD_ID} .hud-title { flex: 1; font-weight: 700; font-size: 12px; }
      #${HUD_ID} .hud-close {
        border: 0; background: transparent; color: #94a3b8;
        cursor: pointer; font-size: 16px; padding: 2px 6px; border-radius: 6px;
      }
      #${HUD_ID} .hud-close:hover { background: rgba(148,163,184,.15); color: #fff; }
      #${HUD_ID} .hud-body { padding: 12px; display: grid; gap: 12px; }
      #${HUD_ID} .hud-section-label {
        font-size: 10px; color: #94a3b8; font-weight: 600; margin-bottom: 6px;
      }
      #${HUD_ID} .hud-grid {
        display: grid; grid-template-columns: 1fr 1fr; gap: 8px;
      }
      #${HUD_ID} .hud-card {
        background: rgba(148, 163, 184, 0.1);
        border-radius: 10px; padding: 8px 10px;
      }
      #${HUD_ID} .hud-card .lbl { display: block; font-size: 10px; color: #94a3b8; margin-bottom: 2px; }
      #${HUD_ID} .hud-card .val {
        font-size: 18px; font-weight: 700; font-variant-numeric: tabular-nums;
      }
      #${HUD_ID} .hud-card.is-sell .val { color: #4ade80; }
      #${HUD_ID} .hud-card.is-amazon .val { color: #fbbf24; }
      #${HUD_ID} .hud-profit {
        border-radius: 10px; padding: 10px 12px; font-weight: 700; font-size: 14px;
        display: flex; justify-content: space-between; align-items: baseline; gap: 8px;
      }
      #${HUD_ID} .hud-profit.ok { background: rgba(34, 197, 94, 0.16); color: #86efac; }
      #${HUD_ID} .hud-profit.bad { background: rgba(239, 68, 68, 0.16); color: #fca5a5; }
      #${HUD_ID} .hud-profit .amt { font-size: 22px; font-variant-numeric: tabular-nums; }
      #${HUD_ID} .hud-status {
        border-radius: 8px; padding: 8px 10px; font-size: 12px; font-weight: 600;
      }
      #${HUD_ID} .hud-status.ok { background: rgba(34,197,94,.15); color: #86efac; }
      #${HUD_ID} .hud-status.warn { background: rgba(245,158,11,.15); color: #fcd34d; }
      #${HUD_ID} .hud-status.bad { background: rgba(239,68,68,.15); color: #fca5a5; }
      #${HUD_ID} .hud-meta {
        font-size: 12px; color: #e2e8f0;
        display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
      }
      #${HUD_ID} .hud-id { font-size: 11px; color: #94a3b8; margin-top: 4px; }
      #${HUD_ID} .hud-link { color: #93c5fd; font-size: 11px; text-decoration: none; }
      #${HUD_ID} .hud-link:hover { text-decoration: underline; }
      #${HUD_ID} .hud-amz-frame {
        height: 110px; border-radius: 10px; overflow: hidden;
        border: 1px solid rgba(251, 191, 36, 0.35); background: #fff;
      }
      #${HUD_ID} .hud-amz-frame iframe { width: 100%; height: 100%; border: 0; background: #fff; }
      #${HUD_ID} .hud-row { display: flex; gap: 10px; align-items: flex-start; }
      #${HUD_ID} .hud-thumb {
        width: 52px; height: 52px; border-radius: 8px; object-fit: cover; background: #334155; flex-shrink: 0;
      }
    `;
    document.documentElement.appendChild(style);
  }

  function ensureNodes() {
    injectStyles();
    let el = document.getElementById(HUD_ID);
    if (!el) {
      el = document.createElement('div');
      el.id = HUD_ID;
      el.className = 'is-away';
      el.hidden = true;
      el.innerHTML =
        `<div class="hud-toast-msg" aria-live="polite"></div>` +
        `<div class="hud-drawer"></div>`;
      document.documentElement.appendChild(el);
    }
    let handle = document.getElementById(HANDLE_ID);
    if (!handle) {
      handle = document.createElement('div');
      handle.id = HANDLE_ID;
      handle.innerHTML =
        `<button type="button" title="Open price check">` +
        `<span class="handle-dot" aria-hidden="true"></span>` +
        `<span>Price check</span>` +
        `</button>`;
      handle.querySelector('button')?.addEventListener('click', openDrawer);
      document.documentElement.appendChild(handle);
    }
    return { el, handle };
  }

  function handleTone(status) {
    if (status?.cls === 'ok') return 'ready';
    if (status?.cls === 'bad') return 'alert';
    return 'waiting';
  }

  function applyChrome(status) {
    const { el, handle } = ensureNodes();
    const toastEl = el.querySelector('.hud-toast-msg');

    el.classList.remove('is-toast', 'is-drawer', 'is-docking', 'is-away');
    handle.classList.remove('is-visible', 'is-waiting', 'is-ready', 'is-alert');
    el.hidden = false;

    if (uiMode === 'toast') {
      el.classList.add('is-toast');
      if (toastEl && status?.text && status.text !== lastToastText) {
        toastEl.textContent = status.text;
        lastToastText = status.text;
      }
    } else if (uiMode === 'docking') {
      el.classList.add('is-toast', 'is-docking');
      if (toastEl && status?.text && status.text !== lastToastText) {
        toastEl.textContent = status.text;
        lastToastText = status.text;
      }
      handle.classList.add('is-visible', 'is-ready');
    } else if (uiMode === 'drawer') {
      el.classList.add('is-drawer');
      handle.classList.add('is-visible', `is-${handleTone(status)}`);
    } else if (uiMode === 'handle') {
      el.classList.add('is-drawer', 'is-away');
      handle.classList.add('is-visible', `is-${handleTone(status)}`);
    }
  }

  function openDrawer() {
    clearTimeout(toastTimer);
    matchLatched = false;
    uiMode = 'drawer';
    tick(true);
  }

  function dockToHandle(status) {
    uiMode = 'docking';
    applyChrome(status);
    setTimeout(() => {
      uiMode = 'handle';
      applyChrome(status);
    }, 420);
  }

  function scheduleSuccessDock(status) {
    if (matchLatched) return;
    matchLatched = true;
    clearTimeout(toastTimer);
    uiMode = 'toast';
    applyChrome(status);
    toastTimer = setTimeout(() => {
      dockToHandle(status);
    }, SUCCESS_HOLD_MS);
  }

  function compute() {
    const amazon = isOptiAmazon(state.amazon) ? state.amazon : null;
    const competitor = state.competitor;
    const draft = readDraftPrice();
    const amazonCost = amazon ? parseMoney(amazon.price) : NaN;
    const competitorBin = competitor ? parseMoney(competitor.price) : NaN;
    const ourSell = competitor
      ? parseMoney(competitor.listPrice)
      : Number.isFinite(draft)
        ? draft
        : NaN;
    const sell = Number.isFinite(ourSell) ? ourSell : draft;
    const profit =
      Number.isFinite(sell) && Number.isFinite(amazonCost) ? sell - amazonCost : NaN;
    return { amazon, competitor, draft, amazonCost, competitorBin, ourSell, sell, profit };
  }

  function statusLine(c) {
    if (c.competitor && Number.isFinite(c.ourSell)) {
      if (Math.abs(c.draft - c.ourSell) < 0.005) {
        return { cls: 'ok', text: `Draft matches undercut ${money(c.ourSell)}` };
      }
      if (Number.isFinite(c.draft)) {
        const gap = Math.abs(c.draft - c.ourSell);
        if (gap >= 0.02) {
          return {
            cls: 'bad',
            text: `Draft is ${money(c.draft)} — expected ${money(c.ourSell)}`,
          };
        }
        return { cls: 'warn', text: `Will set draft to ${money(c.ourSell)}` };
      }
      return { cls: 'warn', text: `Will set draft to ${money(c.ourSell)}` };
    }
    if (c.amazon && Number.isFinite(c.draft) && Number.isFinite(c.amazonCost)) {
      return {
        cls: c.profit >= 0 ? 'ok' : 'bad',
        text: `Draft ${money(c.draft)} · Amazon ${money(c.amazonCost)}`,
      };
    }
    if (c.amazon) return { cls: 'warn', text: 'Waiting for draft price…' };
    return null;
  }

  function drawerStatus(c) {
    if (c.competitor && Number.isFinite(c.ourSell)) {
      if (!Number.isFinite(c.draft)) {
        return { cls: 'warn', text: `Will set draft to ${money(c.ourSell)}` };
      }
      if (Math.abs(c.draft - c.ourSell) < 0.005) {
        return { cls: 'ok', text: `Draft matches undercut ${money(c.ourSell)}` };
      }
      return {
        cls: 'bad',
        text: `Draft is ${money(c.draft)} — expected ${money(c.ourSell)}`,
      };
    }
    return statusLine(c);
  }

  function isGreenMatch(status, c) {
    return (
      status?.cls === 'ok' &&
      !!c.competitor &&
      Number.isFinite(c.ourSell) &&
      Number.isFinite(c.draft) &&
      Math.abs(c.draft - c.ourSell) < 0.005
    );
  }

  function buildDrawerHtml(c, status) {
    const title = c.competitor?.title || c.amazon?.title || 'Listing check';
    const itemNumber = c.competitor?.itemNumber || '';
    const img = c.competitor?.image || c.amazon?.image || '';
    const itemUrl =
      c.competitor?.itemUrl ||
      (itemNumber ? `https://www.ebay.com/itm/${itemNumber}` : '');
    const amazonUrl = c.amazon?.amazonUrl || '';
    const frameUrl = amazonUrl ? priceOnlyAmazonUrl(amazonUrl) : '';

    let pricesHtml = '<div class="hud-grid">';
    if (c.competitor) {
      pricesHtml +=
        `<div class="hud-card"><span class="lbl">Competitor</span><span class="val">${esc(money(c.competitorBin))}</span></div>` +
        `<div class="hud-card is-sell"><span class="lbl">Our undercut</span><span class="val">${esc(money(c.ourSell))}</span></div>`;
    }
    if (c.amazon) {
      pricesHtml +=
        `<div class="hud-card is-amazon"><span class="lbl">Amazon cost</span><span class="val">${esc(money(c.amazonCost))}</span></div>` +
        `<div class="hud-card is-sell"><span class="lbl">Sell / draft</span><span class="val">${esc(money(Number.isFinite(c.sell) ? c.sell : c.draft))}</span></div>`;
    }
    pricesHtml += '</div>';

    let profitHtml = '';
    if (Number.isFinite(c.profit)) {
      const ok = c.profit >= 0;
      profitHtml =
        `<div class="hud-profit ${ok ? 'ok' : 'bad'}">` +
        `<span>Profit</span>` +
        `<span class="amt">${ok ? '+' : ''}${esc(money(c.profit))}</span>` +
        `</div>`;
    }

    let amazonFrame = '';
    if (c.amazon && frameUrl) {
      amazonFrame =
        `<div>` +
        `<div class="hud-section-label">Amazon price</div>` +
        `<div class="hud-amz-frame">` +
        `<iframe title="Amazon price" sandbox="allow-scripts allow-same-origin allow-forms" referrerpolicy="no-referrer-when-downgrade" src="${esc(frameUrl)}"></iframe>` +
        `</div>` +
        (amazonUrl
          ? `<a class="hud-link" href="${esc(amazonUrl)}" target="_blank" rel="noopener">Open full Amazon page</a>`
          : '') +
        `</div>`;
    }

    return (
      `<div class="hud-head">` +
      `<div class="hud-title">Listing price check</div>` +
      `<button type="button" class="hud-close" title="Dock" aria-label="Dock">×</button>` +
      `</div>` +
      `<div class="hud-body">` +
      `<div class="hud-row">` +
      (img ? `<img class="hud-thumb" alt="" src="${esc(img)}">` : '') +
      `<div>` +
      `<div class="hud-meta">${esc(title)}</div>` +
      (itemNumber ? `<div class="hud-id">#${esc(itemNumber)}</div>` : '') +
      (c.amazon?.asin ? `<div class="hud-id">ASIN ${esc(c.amazon.asin)}</div>` : '') +
      (itemUrl
        ? `<a class="hud-link" href="${esc(itemUrl)}" target="_blank" rel="noopener">Open competitor</a>`
        : '') +
      `</div></div>` +
      pricesHtml +
      profitHtml +
      amazonFrame +
      (status ? `<div class="hud-status ${status.cls}">${esc(status.text)}</div>` : '') +
      `</div>`
    );
  }

  function syncDrawer(c, status) {
    const drawer = ensureNodes().el.querySelector('.hud-drawer');
    const dStatus = drawerStatus(c);
    const drawerKey = JSON.stringify({
      t: c.competitor?.title || c.amazon?.title,
      id: c.competitor?.itemNumber,
      a: c.amazon?.asin,
      cb: c.competitorBin,
      os: c.ourSell,
      ac: c.amazonCost,
      d: c.draft,
      p: c.profit,
      st: dStatus?.text,
    });
    if (!drawer || drawerKey === lastDrawerKey) return;
    lastDrawerKey = drawerKey;
    drawer.innerHTML = buildDrawerHtml(c, dStatus);
    drawer.querySelector('.hud-close')?.addEventListener('click', () => {
      clearTimeout(toastTimer);
      matchLatched = true;
      dockToHandle(dStatus || status);
    });
  }

  function tick(force) {
    const c = compute();
    if (!c.amazon && !c.competitor) {
      const { el, handle } = ensureNodes();
      el.hidden = true;
      handle.classList.remove('is-visible', 'is-waiting', 'is-ready', 'is-alert');
      uiMode = 'handle';
      matchLatched = false;
      lastDrawerKey = '';
      lastToastText = '';
      clearTimeout(toastTimer);
      return;
    }

    const status = statusLine(c);
    if (!status) return;

    syncDrawer(c, status);

    if (matchLatched && (uiMode === 'toast' || uiMode === 'docking')) {
      applyChrome(status);
      return;
    }
    if (matchLatched && uiMode === 'handle') return;

    if (uiMode === 'drawer') {
      applyChrome(status);
      return;
    }

    if (isGreenMatch(status, c)) {
      scheduleSuccessDock(status);
      return;
    }

    uiMode = 'handle';
    applyChrome(status);
  }

  function resetFlow() {
    clearTimeout(toastTimer);
    matchLatched = false;
    uiMode = 'handle';
    lastDrawerKey = '';
    lastToastText = '';
  }

  function setCompetitor(raw) {
    resetFlow();
    if (!raw || typeof raw !== 'object') {
      state.competitor = null;
    } else {
      state.competitor = {
        itemNumber: String(raw.itemNumber || '').trim(),
        title: String(raw.title || '').trim(),
        price: raw.price,
        listPrice: raw.listPrice,
        image: raw.image || raw.imageUrl || '',
        itemUrl: raw.itemUrl || '',
      };
      try {
        sessionStorage.setItem(COMPETITOR_KEY, JSON.stringify(state.competitor));
      } catch (_) {}
    }
    tick(true);
  }

  function setAmazon(raw) {
    resetFlow();
    if (!isOptiAmazon(raw)) {
      state.amazon = null;
    } else {
      state.amazon = {
        source: raw.source || 'opti',
        asin: String(raw.asin || '').trim().toUpperCase(),
        amazonUrl: raw.amazonUrl || '',
        title: String(raw.title || '').trim(),
        price: raw.price,
        image: raw.image || '',
      };
    }
    tick(true);
  }

  function clearAmazon() {
    state.amazon = null;
    try {
      chrome.storage.local.remove(AMAZON_STORE);
    } catch (_) {}
    tick(true);
  }

  let booted = false;
  async function boot() {
    if (booted) return;
    booted = true;
    let competitor = null;
    let amazon = null;
    try {
      const raw = sessionStorage.getItem(COMPETITOR_KEY);
      if (raw) competitor = JSON.parse(raw);
    } catch (_) {}
    try {
      const data = await chrome.storage.local.get([AMAZON_STORE, 'clone_suite_price_hud']);
      if (data.clone_suite_price_hud) competitor = data.clone_suite_price_hud;
      if (isOptiAmazon(data[AMAZON_STORE])) amazon = data[AMAZON_STORE];
    } catch (_) {}
    // One paint only — avoid session + storage double flash
    if (competitor) {
      state.competitor = {
        itemNumber: String(competitor.itemNumber || '').trim(),
        title: String(competitor.title || '').trim(),
        price: competitor.price,
        listPrice: competitor.listPrice,
        image: competitor.image || competitor.imageUrl || '',
        itemUrl: competitor.itemUrl || '',
      };
    }
    if (amazon) {
      state.amazon = {
        source: amazon.source || 'opti',
        asin: String(amazon.asin || '').trim().toUpperCase(),
        amazonUrl: amazon.amazonUrl || '',
        title: String(amazon.title || '').trim(),
        price: amazon.price,
        image: amazon.image || '',
      };
    }
    tick(true);
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.clone_suite_price_hud) {
      setCompetitor(changes.clone_suite_price_hud.newValue || null);
    }
    if (changes[AMAZON_STORE]) {
      const v = changes[AMAZON_STORE].newValue;
      if (isOptiAmazon(v)) setAmazon(v);
      else {
        state.amazon = null;
        tick(true);
      }
    }
  });

  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type === 'clone_suite_show_price_hud') {
      clearAmazon();
      setCompetitor(message.payload || message);
    }
    if (message?.type === 'opti_amazon_source_captured' || message?.type === 'opti_show_amazon_hud') {
      setAmazon(message.payload || message);
    }
    if (message?.type === 'clone_suite_clear_amazon_hud') {
      clearAmazon();
    }
  });

  setInterval(() => {
    if (!state.competitor && !state.amazon) return;
    tick(false);
  }, 700);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  globalThis.EcomListingSourceHud = {
    showCompetitor: setCompetitor,
    showAmazon: setAmazon,
    clearAmazon,
    openDrawer,
    render: () => tick(true),
  };
  globalThis.EcomCompetitorPriceHud = {
    show: (data) => {
      clearAmazon();
      setCompetitor(data);
    },
    render: () => tick(true),
  };
  globalThis.EcomAmazonSourceHud = { show: setAmazon, render: () => tick(true) };

  console.log('[ListingHUD] silent handle ready');
})();
