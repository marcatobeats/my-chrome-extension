/**
 * Listing Preflight — intelligent readiness gate before "List it".
 *
 * Reads the live DOM (no timer-guesses). Shows a real-time toast stack
 * for each check: Checking → Found/Pass or Fail.
 *
 * API: await globalThis.EcomListingPreflight.run(opts)
 *   opts: { expectedSku?, expectedPrice?, expectedTitle?, minPhotos?, requireUpc? }
 */
(function () {
  if (globalThis.EcomListingPreflight) return;

  const ROOT_ID = 'ecom-preflight-root';
  const STYLE_ID = 'ecom-preflight-styles';
  const EXACT_NEW = 'new';

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  function norm(s) {
    return String(s || '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function firstLineLower(text) {
    return norm(String(text || '').split('\n')[0]).toLowerCase();
  }

  /* ── Toast UI ── */

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const s = document.createElement('style');
    s.id = STYLE_ID;
    s.textContent = `
      #${ROOT_ID} {
        position: fixed;
        left: 16px;
        bottom: 16px;
        z-index: 2147483647;
        display: flex;
        flex-direction: column;
        gap: 0;
        width: min(340px, calc(100vw - 32px));
        max-height: min(42vh, 360px);
        overflow-y: auto;
        overflow-x: hidden;
        pointer-events: none;
        font-family: system-ui, "Segoe UI", sans-serif;
        border-radius: 14px;
        box-shadow: 0 12px 40px rgba(0,0,0,.45);
        background: rgba(15,17,21,.92);
        border: 1px solid rgba(255,255,255,.1);
        padding: 6px;
        scrollbar-width: thin;
      }
      #${ROOT_ID} .pf-card {
        background: transparent;
        color: #f4f4f5;
        border-radius: 10px;
        padding: 7px 9px;
        box-shadow: none;
        border: 1px solid transparent;
        opacity: 0;
        transform: translateY(6px);
        animation: pfIn .18s ease forwards;
        margin: 0;
      }
      #${ROOT_ID} .pf-card[data-state="pass"] {
        border-color: rgba(0,200,83,.35);
        background: rgba(16,34,24,.55);
      }
      #${ROOT_ID} .pf-card[data-state="fail"] {
        border-color: rgba(255,59,48,.45);
        background: rgba(42,18,18,.55);
      }
      #${ROOT_ID} .pf-card[data-state="checking"] {
        border-color: rgba(64,156,255,.35);
        background: rgba(20,28,40,.55);
      }
      #${ROOT_ID} .pf-card[data-state="ready"] {
        border-color: rgba(0,200,83,.7);
        background: rgba(13,59,36,.65);
      }
      #${ROOT_ID} .pf-row {
        display: flex;
        align-items: flex-start;
        gap: 8px;
      }
      #${ROOT_ID} .pf-icon {
        width: 16px;
        height: 16px;
        flex: 0 0 16px;
        margin-top: 1px;
      }
      #${ROOT_ID} .pf-icon.spin {
        animation: pfSpin .7s linear infinite;
        color: #4ea1ff;
      }
      #${ROOT_ID} .pf-icon.ok { color: #00c853; }
      #${ROOT_ID} .pf-icon.bad { color: #ff3b30; }
      #${ROOT_ID} .pf-title {
        font-size: 12px;
        font-weight: 800;
        letter-spacing: .01em;
        line-height: 1.2;
      }
      #${ROOT_ID} .pf-detail {
        margin-top: 2px;
        font-size: 11px;
        font-weight: 500;
        color: rgba(244,244,245,.7);
        line-height: 1.3;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }
      #${ROOT_ID} .pf-head {
        font-size: 10px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: .06em;
        color: rgba(244,244,245,.5);
        margin-bottom: 4px;
      }
      @keyframes pfIn {
        to { opacity: 1; transform: translateY(0); }
      }
      @keyframes pfSpin {
        to { transform: rotate(360deg); }
      }
    `;
    (document.head || document.documentElement).appendChild(s);
  }

  function root() {
    ensureStyles();
    let el = document.getElementById(ROOT_ID);
    if (!el) {
      el = document.createElement('div');
      el.id = ROOT_ID;
      (document.documentElement || document.body).appendChild(el);
    }
    return el;
  }

  function pruneCards(keep = 8) {
    const r = root();
    const cards = [...r.querySelectorAll('.pf-card')];
    while (cards.length > keep) {
      const old = cards.shift();
      old?.remove();
    }
    // Keep newest in view
    r.scrollTop = r.scrollHeight;
  }

  function appendCard(card) {
    root().appendChild(card);
    pruneCards(8);
  }

  function svgSpin() {
    return `<svg class="pf-icon spin" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.5"
        stroke-linecap="round" stroke-dasharray="42" stroke-dashoffset="12"/>
    </svg>`;
  }

  function svgOk() {
    return `<svg class="pf-icon ok" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="currentColor" d="M9.55 17.2 4.8 12.45l1.4-1.42 3.35 3.35 8.25-8.25 1.4 1.42z"/>
    </svg>`;
  }

  function svgBad() {
    return `<svg class="pf-icon bad" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="currentColor" d="M6.4 18.65 5.35 17.6 10.95 12 5.35 6.4 6.4 5.35 12 10.95 17.6 5.35 18.65 6.4 13.05 12l5.6 5.6-1.05 1.05L12 13.05z"/>
    </svg>`;
  }

  function makeCard(title, detail, state) {
    const card = document.createElement('div');
    card.className = 'pf-card';
    card.dataset.state = state;
    const icon =
      state === 'checking' ? svgSpin() : state === 'pass' || state === 'ready' ? svgOk() : svgBad();
    card.innerHTML = `
      <div class="pf-row">
        ${icon}
        <div>
          <div class="pf-title"></div>
          <div class="pf-detail"></div>
        </div>
      </div>`;
    card.querySelector('.pf-title').textContent = title;
    card.querySelector('.pf-detail').textContent = detail || '';
    return card;
  }

  function showBanner(title, detail) {
    const r = root();
    const existing = r.querySelector('[data-role="banner"]');
    if (existing) existing.remove();
    const card = makeCard(title, detail, 'checking');
    card.dataset.role = 'banner';
    card.insertAdjacentHTML(
      'afterbegin',
      '<div class="pf-head">Preflight</div>'
    );
    r.appendChild(card);
    pruneCards(8);
    return card;
  }

  function updateCard(card, state, title, detail) {
    if (!card) return;
    card.dataset.state = state;
    const row = card.querySelector('.pf-row');
    if (row) {
      const iconHtml =
        state === 'checking' ? svgSpin() : state === 'pass' || state === 'ready' ? svgOk() : svgBad();
      const wrap = document.createElement('div');
      wrap.innerHTML = iconHtml;
      const oldIcon = row.querySelector('.pf-icon');
      if (oldIcon) oldIcon.replaceWith(wrap.firstChild);
    }
    const t = card.querySelector('.pf-title');
    const d = card.querySelector('.pf-detail');
    if (t && title != null) t.textContent = title;
    if (d && detail != null) d.textContent = detail;
  }

  async function toastCheck(label, detailChecking, runner) {
    const card = makeCard(`Checking ${label}…`, detailChecking || 'Reading live page', 'checking');
    appendCard(card);
    await sleep(180);
    let result;
    try {
      result = await runner();
    } catch (err) {
      result = { ok: false, detail: err && err.message ? err.message : String(err) };
    }
    if (result && result.ok) {
      updateCard(
        card,
        'pass',
        `Found · ${label}`,
        result.detail || 'Looks correct'
      );
    } else {
      updateCard(
        card,
        'fail',
        `Blocked · ${label}`,
        (result && result.detail) || 'Check failed'
      );
    }
    await sleep(220);
    return result || { ok: false, detail: 'unknown' };
  }

  /* ── DOM readers ── */

  function findTitleInput() {
    return (
      document.querySelector('.smry.summary__title input[name="title"]') ||
      document.querySelector('input[name="title"]') ||
      document.querySelector('[data-testid="title"] input')
    );
  }

  function findSkuInput() {
    const sels = [
      'input[name="customLabel"]',
      'input[name*="customLabel" i]',
      'input[id*="customLabel" i]',
      'input[aria-label*="Custom label" i]',
      '.smry.summary__title input[name="customLabel"]',
    ];
    for (const sel of sels) {
      try {
        const el = document.querySelector(sel);
        if (el) return el;
      } catch (_) {}
    }
    return null;
  }

  function findPriceInput() {
    return (
      document.querySelector('.smry.summary__price input[name="price"]') ||
      document.querySelector('input[name="price"]') ||
      document.querySelector('[data-testid="price"] input')
    );
  }

  function findUpcInput() {
    const byName =
      document.querySelector('input[name="upc" i]') ||
      document.querySelector('input[aria-label="UPC" i]') ||
      document.querySelector('input[aria-label*="UPC" i]');
    if (byName) return byName;

    const labels = [...document.querySelectorAll('label, span, div')].filter((el) => {
      const t = norm(el.childNodes.length ? el.childNodes[0]?.textContent : el.textContent);
      return t === 'UPC' || /^UPC$/i.test(t);
    });
    for (const lab of labels.slice(0, 12)) {
      const forId = lab.getAttribute && lab.getAttribute('for');
      if (forId) {
        const input = document.getElementById(forId);
        if (input && (input.tagName === 'INPUT' || input.tagName === 'TEXTAREA')) return input;
      }
      const near =
        lab.parentElement?.querySelector('input, textarea') ||
        lab.closest('div')?.querySelector('input, textarea');
      if (near) return near;
    }
    return document.querySelector('input[value="Does Not Apply"]') || null;
  }

  function countPhotos() {
    const byAria = document.querySelectorAll(
      'button[aria-label^="Edit or view photo"], button[aria-label*="Edit or view photo"]'
    ).length;
    if (byAria > 0) return byAria;

    const section =
      document.querySelector('.smry.summary__photos') ||
      document.querySelector('.summary__photos') ||
      document.querySelector('[class*="summary__photos"]');
    if (section) {
      const m = (section.innerText || '').match(/(\d+)\s+out of\s+\d+\s+photos/i);
      if (m) {
        const n = parseInt(m[1], 10);
        if (Number.isFinite(n)) return n;
      }
      const imgs = section.querySelectorAll(
        'img[src*="ebayimg"], img[src*="i.ebay"], img[src^="blob:"], img[src^="data:"]'
      ).length;
      if (imgs > 0) return imgs;
    }

    return document.querySelectorAll(
      '.uploader-thumbnails img[src*="ebayimg"], .summary__photos img[src*="ebayimg"], img[src*="ebayimg"][class*="thumb"]'
    ).length;
  }

  async function readDescriptionText() {
    try {
      const frame = document.getElementById('se-rte-frame__summary');
      if (frame) {
        const doc = frame.contentDocument || frame.contentWindow?.document;
        const editor =
          doc?.body?.querySelector('.se-rte-editor__rich') ||
          doc?.body?.querySelector('.se-rte-editor') ||
          doc?.body;
        const text = norm((editor?.innerText || editor?.textContent || '').replace(/<[^>]+>/g, ' '));
        if (text) return text;
      }
    } catch (_) {}
    const ta = document.querySelector('textarea[name*="description" i], textarea[aria-label*="Description" i]');
    return norm(ta?.value || '');
  }

  function readConditionCommitted() {
    const section =
      document.querySelector('.smry.summary__condition') ||
      document.querySelector('.summary__condition');
    if (!section) return '';
    const valueBtn =
      section.querySelector('#summary-condition-field-value') ||
      section.querySelector('button.smry--value[name="condition"]') ||
      section.querySelector('button[name="condition"].smry--value');
    if (valueBtn) return firstLineLower(valueBtn.textContent);
    const pressed = section.querySelector('button[aria-pressed="true"], button.selected');
    if (pressed) return firstLineLower(pressed.textContent);
    return '';
  }

  function findListItButton() {
    const btn =
      document.querySelector('button[_track*="listItCallToAction"]') ||
      document.querySelector('button.btn.btn--large.btn--primary[aria-label="List it"]');
    if (btn) return btn;
    return (
      [...document.querySelectorAll('button')].find(
        (el) => norm(el.textContent).toLowerCase() === 'list it'
      ) || null
    );
  }

  function findBlockingModal() {
    for (const dialog of document.querySelectorAll('[role="dialog"], .lightbox-dialog, .dialog')) {
      const text = (dialog.textContent || '').toLowerCase();
      if (!text) continue;
      if (text.includes('item condition')) return 'Condition modal still open';
      if (dialog.offsetParent === null && getComputedStyle(dialog).display === 'none') continue;
      // Ignore tiny/help tips; flag obvious blockers
      if (text.includes('fix these') || text.includes('required') && text.includes('before')) {
        return 'Required-field dialog open';
      }
    }
    return null;
  }

  function findPageError() {
    const notice = document.querySelector('.page-notice__main, .page-notice--attention, [class*="page-notice"]');
    if (!notice) return null;
    const msg = norm(notice.textContent);
    if (!msg) return null;
    // Ignore soft informational blurbs
    if (/prefilled the country of origin/i.test(msg)) return null;
    if (msg.length < 8) return null;
    if (/error|fix|required|unable|can't|cannot|invalid/i.test(msg)) return msg.slice(0, 140);
    return null;
  }

  function pricesClose(a, b) {
    const na = Number(String(a).replace(/[^0-9.]/g, ''));
    const nb = Number(String(b).replace(/[^0-9.]/g, ''));
    if (!Number.isFinite(na) || !Number.isFinite(nb)) return false;
    return Math.abs(na - nb) < 0.02;
  }

  /* ── Gate ── */

  async function run(opts) {
    const o = opts || {};
    const minPhotos = Number.isFinite(o.minPhotos) ? o.minPhotos : 1;
    const requireUpc = o.requireUpc !== false; // default: UPC field must exist with a value
    const results = [];
    const blockers = [];

    const banner = showBanner(
      'Scanning listing…',
      'Verifying fields on the live page before List it'
    );

    // Title
    results.push(
      await toastCheck('Title', 'Looking for item title field', async () => {
        const input = findTitleInput();
        if (!input) return { ok: false, detail: 'Title input not found' };
        const val = norm(input.value);
        if (val.length < 8) return { ok: false, detail: `Title too short (${val.length} chars)` };
        if (o.expectedTitle) {
          const exp = norm(o.expectedTitle).slice(0, 40).toLowerCase();
          if (exp && !val.toLowerCase().includes(exp.slice(0, 24))) {
            return { ok: false, detail: `Title mismatch — saw “${val.slice(0, 48)}…”` };
          }
        }
        return { ok: true, detail: val.slice(0, 64) + (val.length > 64 ? '…' : '') };
      })
    );

    // Photos
    results.push(
      await toastCheck('Photos', 'Counting uploaded images', async () => {
        const n = countPhotos();
        if (n < minPhotos) {
          return { ok: false, detail: `Only ${n} photo(s) — need at least ${minPhotos}` };
        }
        return { ok: true, detail: `${n} photo(s) on the draft` };
      })
    );

    // Price
    results.push(
      await toastCheck('Price', 'Reading item price', async () => {
        const input = findPriceInput();
        if (!input) return { ok: false, detail: 'Price input not found' };
        const val = norm(input.value);
        if (!val) return { ok: false, detail: 'Price is empty' };
        if (o.expectedPrice != null && o.expectedPrice !== '' && !pricesClose(val, o.expectedPrice)) {
          return {
            ok: false,
            detail: `Expected $${o.expectedPrice}, saw $${val}`,
          };
        }
        return { ok: true, detail: `$${val}` };
      })
    );

    // Description
    results.push(
      await toastCheck('Description', 'Opening description editor content', async () => {
        const text = await readDescriptionText();
        if (!text || text.length < 40) {
          return { ok: false, detail: text ? `Too short (${text.length} chars)` : 'Description empty' };
        }
        return { ok: true, detail: `${text.length} characters ready` };
      })
    );

    // SKU / Custom label
    results.push(
      await toastCheck('SKU', 'Reading Custom label (SKU)', async () => {
        const input = findSkuInput();
        if (!input) {
          if (o.expectedSku) return { ok: false, detail: 'SKU field not found' };
          return { ok: true, detail: 'No SKU field — skipped' };
        }
        const val = norm(input.value);
        if (!val) return { ok: false, detail: 'Custom label is empty' };
        if (/^\[object/i.test(val)) return { ok: false, detail: 'Invalid SKU value' };
        if (o.expectedSku && val !== norm(o.expectedSku)) {
          return { ok: false, detail: `Expected ${o.expectedSku}, saw ${val}` };
        }
        return { ok: true, detail: val };
      })
    );

    // Condition
    results.push(
      await toastCheck('Condition', 'Confirming item condition is New', async () => {
        const modal = findBlockingModal();
        if (modal && /condition/i.test(modal)) {
          return { ok: false, detail: modal };
        }
        const committed = readConditionCommitted();
        if (committed !== EXACT_NEW) {
          return {
            ok: false,
            detail: committed ? `Saw “${committed}” — need exactly New` : 'Condition not set to New',
          };
        }
        return { ok: true, detail: 'New — confirmed on page' };
      })
    );

    // UPC
    results.push(
      await toastCheck('UPC', 'Reading UPC / product identifier', async () => {
        const input = findUpcInput();
        if (!input) {
          if (requireUpc) return { ok: false, detail: 'UPC field not found on page' };
          return { ok: true, detail: 'UPC field not present — skipped' };
        }
        const val = norm(input.value);
        if (!val) return { ok: false, detail: 'UPC is empty' };
        // "Does Not Apply" is a valid intentional value on many dropship listings
        if (/does not apply/i.test(val)) {
          return { ok: true, detail: 'Does Not Apply (accepted)' };
        }
        if (val.length < 3) return { ok: false, detail: `UPC looks invalid: ${val}` };
        return { ok: true, detail: val.slice(0, 32) };
      })
    );

    // Page errors / modals
    results.push(
      await toastCheck('Page health', 'Scanning for errors and open dialogs', async () => {
        const modal = findBlockingModal();
        if (modal) return { ok: false, detail: modal };
        const err = findPageError();
        if (err) return { ok: false, detail: err };
        return { ok: true, detail: 'No blocking errors' };
      })
    );

    // List it button present
    results.push(
      await toastCheck('List it button', 'Locating final submit control', async () => {
        const btn = findListItButton();
        if (!btn) return { ok: false, detail: 'List it button not on page' };
        if (btn.disabled) return { ok: false, detail: 'List it is disabled' };
        const track = btn.getAttribute('_track') || '';
        return {
          ok: true,
          detail: track ? `Ready · ${track}` : 'Ready · primary List it',
        };
      })
    );

    for (const r of results) {
      if (!r.ok) blockers.push(r.detail || 'failed check');
    }

    const ok = blockers.length === 0;
    if (ok) {
      updateCard(
        banner,
        'ready',
        'All checks passed',
        'Listing is ready — scrolling to List it'
      );
    } else {
      updateCard(
        banner,
        'fail',
        'Preflight blocked listing',
        blockers[0] || 'One or more checks failed'
      );
    }

    console.log('[Preflight]', ok ? 'PASS' : 'FAIL', { blockers, results });

    return {
      ok,
      blockers,
      results,
      listIt: findListItButton(),
    };
  }

  function clear() {
    const el = document.getElementById(ROOT_ID);
    if (el) el.remove();
  }

  /** Mid-fill progress toast (Found / Blocked) — used while dumping fill steps. */
  async function step(label, detail, ok) {
    ensureStyles();
    const card = makeCard(
      ok ? `Found · ${label}` : `Blocked · ${label}`,
      detail || (ok ? 'Looks correct' : 'Check failed'),
      ok ? 'pass' : 'fail'
    );
    appendCard(card);
    await sleep(160);
    return { ok: !!ok, detail };
  }

  async function announce(title, detail) {
    const banner = showBanner(title, detail || '');
    await sleep(120);
    return banner;
  }

  globalThis.EcomListingPreflight = { run, clear, step, announce };
  console.log('[Preflight] ready');
})();
