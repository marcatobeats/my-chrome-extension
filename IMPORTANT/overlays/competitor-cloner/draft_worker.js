/**
 * Draft page worker — ONE sequential fill pass. Blocks stock photo uploads until we inject.
 */
(function () {
  if (globalThis.__cloneDraftWorker) return;
  globalThis.__cloneDraftWorker = true;

  const POLL = 150;
  const MAX_PHOTOS = 12;
  const EXACT_NEW = 'new';
  const SKIP_SPEC = /^(upc|ean|gtin|barcode|isbn|product id|product identifier)/i;

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  function log(step, detail) {
    console.log('[ClonePipeline]', step, detail ?? '');
  }

  function firstLine(text) {
    return String(text || '')
      .split('\n')[0]
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function isExactNewLabel(text) {
    return firstLine(text) === EXACT_NEW;
  }

  function isWrongConditionLabel(text) {
    const t = firstLine(text);
    if (!t) return false;
    if (t === EXACT_NEW) return false;
    return /^(new with|new without|open box|used|pre-owned|refurbished|for parts)/.test(t);
  }

  /* ── Block stock DataTransfer photo uploads (3c3dd135.js) ── */
  (function installUploadGate() {
    if (HTMLInputElement.prototype.__clonePipelineGated) return;
    HTMLInputElement.prototype.__clonePipelineGated = true;
    let allow = false;
    globalThis.__clonePipelineAllowUpload = (v) => {
      allow = !!v;
    };
    const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'files');
    if (!desc?.get || !desc?.set) return;
    Object.defineProperty(HTMLInputElement.prototype, 'files', {
      configurable: true,
      enumerable: true,
      get() {
        return desc.get.call(this);
      },
      set(next) {
        if (!allow && this.type === 'file' && next?.length > 0) {
          const accept = String(this.accept || '').toLowerCase();
          const id = String(this.id || '');
          if (accept.includes('image') || id === 'fehelix-uploader' || this.closest?.('[class*="photo"], [class*="uploader"]')) {
            return;
          }
        }
        desc.set.call(this, next);
      },
    });
  })();

  /** React-safe write — no scroll/focus (avoids UPC/title focus fighting). */
  function setInputValue(input, value) {
    if (!input) return false;
    const next = String(value ?? '');
    if (String(input.value ?? '').trim() === next.trim()) return true;

    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    if (setter) setter.call(input, next);
    else input.value = next;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    input.dispatchEvent(new Event('blur', { bubbles: true }));
    return true;
  }

  function fullClick(el) {
    if (!el) return;
    const opts = { bubbles: true, cancelable: true, view: window };
    try {
      el.dispatchEvent(new MouseEvent('mousedown', opts));
    } catch (_) {}
    try {
      el.dispatchEvent(new MouseEvent('mouseup', opts));
    } catch (_) {}
    try {
      el.click();
    } catch (_) {}
  }

  async function waitFor(fn, timeoutMs = 90000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const el = fn();
      if (el) return el;
      await sleep(POLL);
    }
    return null;
  }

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
      'input[aria-label*="custom label" i]',
      '.smry.summary__title input[name="customLabel"]',
      'input[placeholder*="Custom label" i]',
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
    const sels = [
      '.smry.summary__price input[name="price"]',
      'input[name="price"]',
      '[data-testid="price"] input',
      '.summary__price input',
    ];
    for (const sel of sels) {
      const el = document.querySelector(sel);
      if (el) return el;
    }
    return null;
  }

  function findUploader() {
    return (
      document.querySelector('#fehelix-uploader') ||
      document.querySelector('.smry.summary__photos input[type="file"]') ||
      document.querySelector('[class*="uploader"] input[type="file"]') ||
      document.querySelector('input[type="file"][accept*="image"]')
    );
  }

  function countPhotos() {
    // Current eBay draft UI: photo tiles are buttons ("Edit or view photo N"), not ebayimg thumbs.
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
      '.uploader-thumbnails img[src*="ebayimg"], .summary__photos img[src*="ebayimg"], img[src*="ebayimg"]'
    ).length;
  }

  function photoTiles() {
    return document.querySelectorAll(
      '.uploader-thumbnails li, .uploader-thumbnails__thumbnail, [class*="uploader-thumbnails"] [class*="thumbnail"]'
    );
  }

  async function clearAllPhotos(maxMs = 60000) {
    const start = Date.now();
    while (Date.now() - start < maxMs) {
      if (countPhotos() === 0) return true;
      let clicked = false;
      for (const tile of photoTiles()) {
        const btn =
          tile.querySelector(
            'button[aria-label*="Remove"], button[aria-label*="Delete"], [class*="remove"], [class*="delete"]'
          ) || tile.querySelector('button');
        if (btn) {
          btn.click();
          clicked = true;
          await sleep(160);
          break;
        }
      }
      if (!clicked) await sleep(200);
    }
    return countPhotos() === 0;
  }

  function base64ToFile(dataUrl, name) {
    const [meta, b64] = String(dataUrl || '').split(',');
    if (!b64) return null;
    const mime = meta.match(/data:(.*?);base64/i)?.[1] || 'image/jpeg';
    const bin = atob(b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new File([arr], name, { type: mime, lastModified: Date.now() });
  }

  async function injectPhotos(base64List) {
    const sources = Array.isArray(base64List) ? base64List.slice(0, MAX_PHOTOS) : [];
    if (!sources.length) return { ok: false, count: 0, reason: 'no images' };

    let input = findUploader();
    for (let i = 0; i < 80 && !input; i++) {
      await sleep(200);
      input = findUploader();
    }
    if (!input) return { ok: false, count: 0, reason: 'uploader missing' };

    const files = [];
    const seen = new Set();
    for (const src of sources) {
      if (typeof src !== 'string' || !src.startsWith('data:')) continue;
      const sig = src.length + ':' + src.slice(0, 80);
      if (seen.has(sig)) continue;
      seen.add(sig);
      const f = base64ToFile(src, `img_${files.length}.jpg`);
      if (f) files.push(f);
    }
    if (!files.length) return { ok: false, count: 0, reason: 'no valid files' };

    const dt = new DataTransfer();
    for (const f of files) dt.items.add(f);

    globalThis.__clonePipelineAllowUpload?.(true);
    try {
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    } finally {
      globalThis.__clonePipelineAllowUpload?.(false);
    }

    await sleep(1200);
    // Upload event fired — count with current eBay UI readers (do not fail the whole pipeline here).
    return { ok: true, count: countPhotos(), target: files.length };
  }

  function normLabel(s) {
    return String(s || '')
      .replace(/\*/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function labelsMatch(a, b) {
    const x = normLabel(a);
    const y = normLabel(b);
    if (!x || !y) return false;
    if (x === y) return true;
    return x.includes(y) || y.includes(x);
  }

  function shouldSkipSpec(label) {
    return SKIP_SPEC.test(normLabel(label));
  }

  function getAttrFieldsets() {
    const out = [];
    document
      .querySelectorAll('.smry.summary__attributes fieldset, .summary__attributes fieldset')
      .forEach((fs) => out.push(fs));
    return out;
  }

  function expandAttributesOnce() {
    const scope =
      document.querySelector('.smry.summary__attributes') ||
      document.querySelector('.summary__attributes');
    if (!scope) return;
    let clicked = 0;
    scope.querySelectorAll('button, a[role="button"]').forEach((el) => {
      if (clicked >= 2) return;
      if (el.dataset?.ecomExpandClicked === '1') return;
      const t = (el.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
      if (t.length > 24) return;
      if (/condition definition|shipping|return|payment/.test(t)) return;
      if (t === 'show more' || t === 'see more' || t === 'see all' || t === 'view all') {
        try {
          el.dataset.ecomExpandClicked = '1';
          el.click();
          clicked += 1;
        } catch (_) {}
      }
    });
    const extracted = document.querySelector('.summary__extracted-aspects button.fake-link');
    if (extracted && extracted.dataset?.ecomExpandClicked !== '1') {
      try {
        extracted.dataset.ecomExpandClicked = '1';
        extracted.click();
      } catch (_) {}
    }
  }

  function fieldLabel(fs) {
    const l =
      fs.querySelector('[id*="item-specific-dropdown-label"]') ||
      fs.querySelector('legend') ||
      fs.querySelector('label');
    return (l?.textContent || '').trim();
  }

  async function fillOneSpec(label, value) {
    const val = String(value || '').trim().slice(0, 65);
    if (!label || !val || shouldSkipSpec(label)) return false;

    let fieldset = null;
    for (const fs of getAttrFieldsets()) {
      if (labelsMatch(fieldLabel(fs), label)) {
        fieldset = fs;
        break;
      }
    }
    if (!fieldset) return false;

    const textInput =
      fieldset.querySelector('.se-textbox--input input') ||
      fieldset.querySelector('input.textbox__control') ||
      fieldset.querySelector('input[type="text"]:not([type="hidden"])');
    if (textInput && !textInput.closest('.filter-menu')) {
      if (String(textInput.value || '').trim().toLowerCase() === val.toLowerCase()) return true;
      setInputValue(textInput, val);
      await sleep(80);
      return true;
    }

    const btn =
      fieldset.querySelector('.filter-button') ||
      fieldset.querySelector('.fake-menu-button__button') ||
      fieldset.querySelector('button[aria-haspopup="listbox"]');
    if (btn) {
      btn.click();
      await sleep(300);
      const search =
        fieldset.querySelector('.se-search-box input, .filter-menu input[type="text"]') ||
        document.querySelector('.fake-menu-button__menu:not([hidden]) input[type="text"]');
      if (search) {
        setInputValue(search, val);
        await sleep(300);
      }
      for (const opt of document.querySelectorAll('[role="option"], .menu__item')) {
        const t = (opt.textContent || '').trim();
        if (t && (t.toLowerCase() === val.toLowerCase() || t.toLowerCase().includes(val.toLowerCase()))) {
          opt.click();
          await sleep(120);
          document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
          return true;
        }
      }
      if (search) {
        search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        await sleep(150);
      }
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    }

    for (const pill of fieldset.querySelectorAll('.btn--tertiary, .summary__attributes--pill')) {
      if ((pill.textContent || '').toLowerCase().includes(val.toLowerCase())) {
        pill.click();
        return true;
      }
    }
    return false;
  }

  async function waitTitle(minLen = 8, timeoutMs = 90000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const el = findTitleInput();
      if (el && (el.value || '').trim().length >= minLen) return (el.value || '').trim();
      await sleep(POLL);
    }
    return '';
  }

  function seedSkuSession(sku, asin, itemNumber) {
    const label = String(sku || '').trim().slice(0, 50);
    const a = String(asin || '').trim().toUpperCase();
    if (!label || !a) return;
    const payload = { sku: label, asin: a, itemNumber: String(itemNumber || '').trim() };
    try {
      sessionStorage.setItem('ecom_clone_draft_sku', JSON.stringify(payload));
      sessionStorage.setItem('clone_pipeline_ctx', JSON.stringify(payload));
    } catch (_) {}
    globalThis.__ecomCloneDraftSku = payload;
    globalThis.EcomDraftSkuSession?.write?.(payload);
    globalThis.EcomSkuStatusWidget?.refresh?.();
  }

  async function fillSku(sku, asin, itemNumber) {
    const label = String(sku || '').trim().slice(0, 50);
    if (!label) return false;

    seedSkuSession(label, asin, itemNumber);

    // Don't block the whole listing for a late Custom Label field
    const input = await waitFor(findSkuInput, 12000);
    if (!input) {
      log('sku field not ready yet — continuing, will retry');
      return false;
    }
    setInputValue(input, label);
    seedSkuSession(label, asin, itemNumber);
    globalThis.EcomSkuStatusWidget?.refresh?.();
    return true;
  }

  async function retrySkuLater(sku, asin, itemNumber) {
    for (let i = 0; i < 20; i++) {
      if (await fillSku(sku, asin, itemNumber)) return true;
      await sleep(500);
    }
    return false;
  }

  async function fillTitle(title) {
    let t = String(title || '').trim();
    if (!t) return false;
    if (t.length > 80) t = t.slice(0, 80);
    const input = await waitFor(findTitleInput, 30000);
    if (!input) return false;
    // Always set scraped title — SellLike often truncates / leaves incomplete
    setInputValue(input, t);
    return true;
  }

  async function resolveUndercutListPrice(data) {
    const PP = globalThis.EcomPriceParse;
    let undercut = 0.05;
    try {
      const settings = await chrome.storage.local.get('competitor_repricer_settings');
      undercut = Math.max(0.01, Number(settings.competitor_repricer_settings?.undercut) || 0.05);
    } catch (_) {}

    const live = PP?.parseLivePrice
      ? PP.parseLivePrice(data?.price)
      : parseFloat(String(data?.price || '').replace(/[^0-9.]/g, ''));

    if (Number.isFinite(live) && live > 0) {
      const listed = PP?.undercut ? PP.undercut(live, undercut) : (live - undercut).toFixed(2);
      if (listed) return listed;
    }
    return String(data?.listPrice || '').trim();
  }

  async function fillPrice(price) {
    const p = String(price ?? '').replace(/[^0-9.]/g, '').trim();
    if (!p) return false;
    const input = await waitFor(findPriceInput, 20000);
    if (!input) return false;
    setInputValue(input, p);
    return true;
  }

  async function releaseDescriptionFocus() {
    try {
      const frame = document.getElementById('se-rte-frame__summary');
      if (frame) {
        const doc = frame.contentDocument || frame.contentWindow?.document;
        doc?.activeElement?.blur?.();
        doc?.body?.querySelector('.se-rte-editor__rich, .se-rte-editor')?.blur?.();
        frame.blur?.();
      }
    } catch (_) {}
    try {
      document.activeElement?.blur?.();
    } catch (_) {}
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(150);
  }

  async function descriptionHasContent() {
    const frame = document.getElementById('se-rte-frame__summary');
    if (!frame) return false;
    try {
      const doc = frame.contentDocument || frame.contentWindow?.document;
      const editor = doc?.body?.querySelector('.se-rte-editor__rich, .se-rte-editor');
      const html = (editor?.innerHTML || '').replace(/<[^>]+>/g, '').trim();
      return html.length > 40;
    } catch (_) {
      return false;
    }
  }

  async function fillDescription(html, maxMs = 20000) {
    const content = String(html || '').trim();
    if (!content) return { ok: false, skipped: true, reason: 'no html scraped' };

    if (await descriptionHasContent()) {
      await releaseDescriptionFocus();
      return { ok: true, skipped: true, reason: 'already from sell-like' };
    }

    const start = Date.now();
    while (Date.now() - start < maxMs) {
      const frame = document.getElementById('se-rte-frame__summary');
      if (frame) {
        try {
          const doc = frame.contentDocument || frame.contentWindow?.document;
          const editor =
            doc?.body?.querySelector('.se-rte-editor__rich') ||
            doc?.body?.querySelector('.se-rte-editor') ||
            doc?.body;
          if (editor) {
            editor.innerHTML = content;
            editor.dispatchEvent(new Event('input', { bubbles: true }));
            editor.dispatchEvent(new Event('change', { bubbles: true }));
            await sleep(300);
            if (await descriptionHasContent()) {
              await releaseDescriptionFocus();
              return { ok: true };
            }
          }
        } catch (_) {}
      }
      await sleep(250);
    }
    return { ok: false, reason: 'description editor timeout' };
  }

  async function fillAllSpecifics(specs) {
    const list = Array.isArray(specs) ? specs : [];
    if (!list.length) return { filled: 0, total: 0, skipped: 0 };

    expandAttributesOnce();
    await sleep(400);
    expandAttributesOnce();
    await sleep(300);

    let filled = 0;
    let skipped = 0;
    for (const spec of list) {
      const label = (spec.label || spec.name || '').trim();
      const value = spec.value;
      if (!label || value == null || value === '') continue;
      if (shouldSkipSpec(label)) {
        skipped += 1;
        continue;
      }
      if (await fillOneSpec(label, value)) filled += 1;
      await sleep(60);
    }

    return { filled, total: list.length, skipped };
  }

  /* ── CONDITION — exact "New" only ── */

  function findConditionSection() {
    return (
      document.querySelector('.smry.summary__condition') ||
      document.querySelector('.summary__condition')
    );
  }

  function findConditionModal() {
    for (const dialog of document.querySelectorAll('[role="dialog"], .lightbox-dialog, .dialog')) {
      if ((dialog.textContent || '').toLowerCase().includes('item condition')) return dialog;
    }
    return null;
  }

  function findConditionDoneButton(scope) {
    const root = scope || document;
    return (
      root.querySelector('[_track="0.CONDITION.1.Exit"] [_track*="2.Done"]') ||
      root.querySelector('[_track*="2.Done"]') ||
      [...root.querySelectorAll('button, a, .fake-link')].find(
        (el) => (el.textContent || '').trim().toLowerCase() === 'done'
      ) ||
      null
    );
  }

  function isUnsetConditionLabel(text) {
    const t = firstLine(text);
    return (
      !t ||
      t === '—' ||
      t === '–' ||
      t === '-' ||
      t === '=' ||
      t === '…' ||
      t === '...' ||
      t === 'select' ||
      t === 'choose' ||
      /^add the condition/.test(t) ||
      /^provide a condition/.test(t)
    );
  }

  function findExactNewPill() {
    const chips = document.querySelectorAll(
      'button.condition-recommendation-value, .condition-recommendation-value.btn'
    );
    for (const btn of chips) {
      if (isExactNewLabel(btn.textContent)) return btn;
    }
    for (const btn of document.querySelectorAll(
      '.condition-recommendation button, .smry.summary__condition button'
    )) {
      if (btn.id === 'summary-condition-field-value') continue;
      if (btn.name === 'condition' && btn.classList.contains('smry--value')) continue;
      if (btn.classList.contains('condition-recommendation-more-values')) continue;
      if (isExactNewLabel(btn.textContent)) return btn;
    }
    return null;
  }

  function findMoreConditionsButton() {
    return (
      document.querySelector('button.condition-recommendation-more-values') ||
      [...document.querySelectorAll('.condition-recommendation button, .smry.summary__condition button')].find(
        (btn) => {
          const t = (btn.textContent || '').trim();
          return t === '...' || t === '…';
        }
      ) ||
      null
    );
  }

  function findExactNewRadio(scope) {
    const root = scope || document;
    for (const radio of root.querySelectorAll('input[type="radio"]')) {
      const label =
        radio.closest('label') ||
        (radio.id ? root.querySelector(`label[for="${radio.id}"]`) : null) ||
        radio.parentElement;
      if (isExactNewLabel(label?.textContent)) return radio;
    }
    return null;
  }

  function readCommittedConditionLabel() {
    const section = findConditionSection();
    if (!section) return '';

    // Summary value button — ignore placeholder "—" (unset).
    const valueBtn =
      section.querySelector('#summary-condition-field-value') ||
      section.querySelector('button.smry--value[name="condition"]') ||
      section.querySelector('button[name="condition"].smry--value');
    if (valueBtn) {
      const t = firstLine(valueBtn.textContent);
      if (t && !isUnsetConditionLabel(t)) return t;
    }

    for (const btn of section.querySelectorAll(
      'button[aria-pressed="true"], button.selected, button.btn--primary'
    )) {
      if (btn.id === 'summary-condition-field-value') continue;
      const t = firstLine(btn.textContent);
      if (t && !isUnsetConditionLabel(t)) return t;
    }

    for (const el of section.querySelectorAll('[class*="value"], [class*="cell"]')) {
      if (el.closest('button')) continue;
      const t = firstLine(el.textContent);
      if (t && !isUnsetConditionLabel(t)) return t;
    }
    return '';
  }

  function conditionIsExactNew() {
    if (findConditionModal()) return false;
    const committed = readCommittedConditionLabel();
    if (!committed) return false;
    if (isWrongConditionLabel(committed)) return false;
    return committed === EXACT_NEW;
  }

  function selectRadio(radio) {
    if (!radio) return;
    const label =
      radio.closest('label') ||
      (radio.id ? document.querySelector(`label[for="${radio.id}"]`) : null);
    if (label) fullClick(label);
    fullClick(radio);
    radio.checked = true;
    radio.dispatchEvent(new Event('input', { bubbles: true }));
    radio.dispatchEvent(new Event('change', { bubbles: true }));
  }

  async function confirmConditionModal() {
    const modal = findConditionModal();
    if (!modal) return true;

    const radio = findExactNewRadio(modal);
    if (!radio) return false;
    if (!radio.checked) selectRadio(radio);
    await sleep(300);

    const doneBtn = findConditionDoneButton(modal) || findConditionDoneButton(document);
    if (!doneBtn) return false;
    fullClick(doneBtn);
    await sleep(700);

    for (let i = 0; i < 20; i++) {
      if (!findConditionModal() && conditionIsExactNew()) return true;
      if (!findConditionModal()) break;
      await sleep(200);
    }
    return conditionIsExactNew();
  }

  async function fillCondition() {
    const section = await waitFor(findConditionSection, 20000);
    if (!section) {
      log('condition: section not found');
      return false;
    }

    try {
      section.scrollIntoView({ block: 'center', inline: 'nearest' });
    } catch (_) {}
    await sleep(400);

    if (conditionIsExactNew()) {
      log('condition: already New');
      return true;
    }

    if (findConditionModal()) {
      if (!(await confirmConditionModal())) return false;
      if (conditionIsExactNew()) return true;
    }

    // Wait for recommendation chip — it may not exist until the section is on-screen.
    let pill = findExactNewPill();
    for (let i = 0; i < 40 && !pill; i++) {
      await sleep(250);
      pill = findExactNewPill();
    }

    if (pill) {
      log('condition: clicking New recommendation');
      try {
        pill.scrollIntoView({ block: 'center', inline: 'nearest' });
      } catch (_) {}
      await sleep(200);
      // Live eBay UI responds to native click() (proven); fullClick alone was missing the chip earlier.
      try {
        pill.click();
      } catch (_) {
        fullClick(pill);
      }
      const start = Date.now();
      while (Date.now() - start < 10000) {
        if (conditionIsExactNew()) {
          log('condition: New locked in');
          return true;
        }
        if (findConditionModal()) {
          if (await confirmConditionModal()) return conditionIsExactNew();
        }
        await sleep(300);
      }
      log('condition: New click did not stick, retrying once');
      try {
        pill.click();
      } catch (_) {
        fullClick(pill);
      }
      await sleep(1200);
      if (conditionIsExactNew()) {
        log('condition: New locked in (retry)');
        return true;
      }
    } else {
      log('condition: New recommendation chip not found');
    }

    const more = findMoreConditionsButton();
    const valueEdit =
      section.querySelector('#summary-condition-field-value') ||
      section.querySelector('button.smry--value[name="condition"]');
    if (more) {
      fullClick(more);
      await sleep(700);
    } else if (valueEdit) {
      fullClick(valueEdit);
      await sleep(700);
    }

    if (findConditionModal()) {
      if (!(await confirmConditionModal())) {
        log('condition: modal confirm failed');
        return false;
      }
    }

    const ok = conditionIsExactNew();
    log(
      'condition: after fill',
      ok ? 'New' : `not New (saw “${readCommittedConditionLabel() || 'empty'}”)`
    );
    return ok;
  }

  /* ── SUBMIT — DropFlow PASS 13 (requires foreground tab to scroll) ── */

  async function focusThisTab() {
    try {
      await chrome.runtime.sendMessage({ type: 'clone_pipeline_focus_tab' });
    } catch (_) {}
    await sleep(800);
  }

  async function scrollIntoCenter(el) {
    if (!el) return;
    try {
      el.scrollIntoView({ block: 'center', inline: 'nearest' });
    } catch (_) {
      try {
        el.scrollIntoView();
      } catch (_) {}
    }
    await sleep(120);
  }

  function findListItButton() {
    const btn =
      document.querySelector('button[_track*="listItCallToAction"]') ||
      document.querySelector('[value="List item"]') ||
      document.querySelector('button.btn.btn--large.btn--primary[aria-label="List it"]');
    if (btn) return btn;

    for (const el of document.querySelectorAll('button')) {
      if ((el.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase() === 'list it') return el;
    }
    return null;
  }

  /** Operator-visible glow so every run shows we locked onto List it (not a guess). */
  function glowListItTarget(btn) {
    try {
      const OLD = document.getElementById('__clone_list_it_glow');
      if (OLD) OLD.remove();
      const styleId = '__clone_list_it_glow_style';
      if (!document.getElementById(styleId)) {
        const s = document.createElement('style');
        s.id = styleId;
        s.textContent = `
          @keyframes __cloneListItPulse {
            0%, 100% { box-shadow: 0 0 0 3px rgba(0,200,83,.55), 0 0 22px 6px rgba(0,200,83,.45); }
            50% { box-shadow: 0 0 0 6px rgba(0,200,83,.85), 0 0 36px 12px rgba(0,200,83,.55); }
          }
          #__clone_list_it_glow {
            position: fixed; pointer-events: none; z-index: 2147483646;
            border: 3px solid #00c853; border-radius: 14px;
            animation: __cloneListItPulse 1s ease-in-out infinite;
            box-sizing: border-box;
          }
          #__clone_list_it_glow .__tag {
            position: absolute; left: 0; top: -30px;
            background: #00c853; color: #fff;
            font: 800 13px/1.2 system-ui,Segoe UI,sans-serif;
            padding: 6px 10px; border-radius: 8px; white-space: nowrap;
            box-shadow: 0 2px 8px rgba(0,0,0,.28);
          }
        `;
        (document.head || document.documentElement).appendChild(s);
      }

      const pad = 6;
      const box = document.createElement('div');
      box.id = '__clone_list_it_glow';
      const tag = document.createElement('div');
      tag.className = '__tag';
      tag.textContent = 'TARGET · List it';
      box.appendChild(tag);
      document.documentElement.appendChild(box);

      const sync = () => {
        if (!btn.isConnected) return;
        const r = btn.getBoundingClientRect();
        box.style.left = Math.max(0, r.left - pad) + 'px';
        box.style.top = Math.max(0, r.top - pad) + 'px';
        box.style.width = Math.max(0, r.width + pad * 2) + 'px';
        box.style.height = Math.max(0, r.height + pad * 2) + 'px';
      };
      sync();
      window.addEventListener('scroll', sync, true);
      window.addEventListener('resize', sync);
      setTimeout(() => {
        try {
          box.remove();
        } catch (_) {}
        window.removeEventListener('scroll', sync, true);
        window.removeEventListener('resize', sync);
      }, 12000);
    } catch (_) {}
  }

  async function submitListIt() {
    log('submit: bringing tab to foreground');
    await focusThisTab();
    await releaseDescriptionFocus();

    // Scroll to bottom / CTA so List it is on screen for the operator
    try {
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' });
    } catch (_) {
      try {
        window.scrollTo(0, document.documentElement.scrollHeight);
      } catch (_) {}
    }
    await sleep(500);

    const cta = document.querySelector('[class*="smry summary__cta"]');
    if (cta) {
      log('submit: scroll CTA section');
      try {
        cta.scrollIntoView({ block: 'center', inline: 'nearest' });
      } catch (_) {}
      await sleep(800);
    }

    let btn = findListItButton();
    for (let i = 0; i < 30 && !btn; i++) {
      if (cta) {
        try {
          cta.scrollIntoView({ block: 'center', inline: 'nearest' });
        } catch (_) {}
      } else {
        try {
          window.scrollTo(0, document.documentElement.scrollHeight);
        } catch (_) {}
      }
      await sleep(300);
      btn = findListItButton();
    }

    if (!btn) {
      log('submit: button not found');
      return { ok: false, reason: 'List it button not found' };
    }

    log('submit: glow + click', btn.getAttribute('_track') || btn.className);
    await scrollIntoCenter(btn);
    glowListItTarget(btn);
    await sleep(900);
    fullClick(btn);

    await sleep(8000);

    const err = document.querySelector('.page-notice__main');
    if (err) {
      const msg = (err.textContent || '').trim();
      if (msg) return { ok: false, reason: msg };
    }
    return { ok: true };
  }

  async function execute(payload) {
    const steps = {};
    const data = payload || {};
    const sku = String(data.sku || '').trim();
    const asin = String(data.asin || '').trim().toUpperCase();
    const itemNumber = String(data.itemNumber || '').trim();
    const hasSku = !!(sku && asin);
    const photos = Array.isArray(data.images) ? data.images.filter((x) => typeof x === 'string' && x.startsWith('data:')) : [];
    const specs = Array.isArray(data.itemSpecifics) ? data.itemSpecifics : [];

    log('start', {
      asin: asin || '(none)',
      itemNumber,
      photos: photos.length,
      specifics: specs.length,
      hasDescription: !!(data.description && String(data.description).trim()),
    });

    const PF = globalThis.EcomListingPreflight;
    const note = async (label, detail, ok) => {
      try {
        if (PF?.step) await PF.step(label, detail, ok);
      } catch (_) {}
    };
    try {
      await PF?.announce?.(
        'Intelligent fill starting…',
        'Live checks as each field is written — then final preflight before List it'
      );
    } catch (_) {}

    try {
      globalThis.EcomCompetitorPriceHud?.show?.(data);
    } catch (_) {}

    // 1) Title — prefer scraped / queue title (SellLike often truncates)
    const sellTitle = await waitTitle(8, 45000);
    if (data.title) {
      steps.title = await fillTitle(data.title);
    } else {
      steps.title = sellTitle.length >= 8;
    }
    if (!steps.title && sellTitle.length >= 8) steps.title = true;
    if (!steps.title) throw new Error('Title not ready');
    log('title ok');
    await note('Title', (findTitleInput()?.value || '').slice(0, 64), true);

    // 2) Photos — ALWAYS inject scraped images (SellLike leaves 0/24 empty often)
    await sleep(400);
    if (photos.length) {
      await clearAllPhotos(60000);
      const photoRes = await injectPhotos(photos);
      steps.photos = photoRes.count || 0;
      if (!photoRes.ok) throw new Error(photoRes.reason || 'Photo inject failed');
      log('photos injected', steps.photos);
      await note('Photos', `${Math.max(steps.photos, countPhotos())} on page`, true);
    } else {
      steps.photos = countPhotos();
      log('photos missing from scrape — draft shows', steps.photos);
      if (steps.photos === 0) {
        throw new Error('No photos scraped and draft has 0 photos — cannot list empty');
      }
      await note('Photos', `${steps.photos} already on draft`, true);
    }

    // 3) Item specifics
    if (specs.length) {
      const specRes = await fillAllSpecifics(specs);
      steps.specificsFilled = specRes.filled;
      steps.specificsTotal = specRes.total;
      steps.specificsSkipped = specRes.skipped;
      log('specifics', `${specRes.filled}/${specRes.total}`);
      await note('Item specifics', `${specRes.filled}/${specRes.total} filled`, true);
    } else {
      steps.specificsFilled = 0;
      steps.specificsTotal = 0;
      log('specifics — none scraped');
      await note('Item specifics', 'None scraped — continuing', true);
    }

    // 4) Price — always competitor BIN − undercut (never break-even / SellLike junk)
    const listPrice = await resolveUndercutListPrice(data);
    data.listPrice = listPrice;
    try {
      globalThis.EcomCompetitorPriceHud?.show?.(data);
    } catch (_) {}
    steps.price = await fillPrice(listPrice);
    if (!steps.price) throw new Error('Price field not found');
    log('price ok', listPrice, '(from competitor', data.price, ')');
    await note('Price', `$${listPrice}`, true);
    try {
      globalThis.EcomCompetitorPriceHud?.show?.(data);
    } catch (_) {}

    // 5) Description
    if (data.description) {
      const descRes = await fillDescription(data.description);
      steps.description = descRes.ok || descRes.skipped;
      steps.descriptionDetail = descRes.reason || (descRes.ok ? 'filled' : 'failed');
    } else {
      steps.description = true;
      steps.descriptionDetail = 'kept from sell-like / empty scrape';
    }
    log('description', steps.descriptionDetail);
    await note('Description', steps.descriptionDetail, !!steps.description);
    await releaseDescriptionFocus();
    await sleep(300);

    // 6) Custom Label (SKU) — only when we have Tracker ASIN
    if (hasSku) {
      seedSkuSession(sku, asin, itemNumber);
      steps.sku = await fillSku(sku, asin, itemNumber);
      if (!steps.sku) steps.sku = await retrySkuLater(sku, asin, itemNumber);
      log('sku', steps.sku ? 'ok' : 'field missing');
      await note('SKU', steps.sku ? sku : 'field missing', !!steps.sku);
    } else {
      steps.sku = false;
      log('sku skipped — no ASIN');
      await note('SKU', 'No ASIN — skipped', true);
    }

    // 7) Condition = New
    steps.condition = await fillCondition();
    if (!steps.condition) throw new Error('Condition must be exactly "New"');
    log('condition ok');
    await note('Condition', 'New — confirmed on page', true);
    if (findConditionModal()) {
      await confirmConditionModal();
      await sleep(300);
    }

    if (hasSku) await fillSku(sku, asin, itemNumber);

    // 8) Preflight gate — live DOM proofs + operator toasts (no timer-guessing)
    if (!PF || typeof PF.run !== 'function') {
      throw new Error('Preflight module missing — reload the extension');
    }
    log('preflight: starting');
    const gate = await PF.run({
      expectedSku: hasSku ? sku : '',
      expectedPrice: listPrice,
      expectedTitle: data.title || '',
      minPhotos: 1,
      requireUpc: true,
    });
    steps.preflight = !!gate.ok;
    steps.preflightBlockers = gate.blockers || [];
    if (!gate.ok) {
      const why = (gate.blockers && gate.blockers[0]) || 'Preflight checks failed';
      throw new Error('Preflight blocked List it — ' + why);
    }
    log('preflight: all checks passed');

    // 9) List it (glow + click only after gate passes)
    const submitRes = await submitListIt();
    steps.listed = !!submitRes.ok;
    steps.listDetail = submitRes.reason || (submitRes.ok ? 'listed' : 'failed');
    if (!submitRes.ok) throw new Error(submitRes.reason || 'List item failed');
    log('listed');
    await note('List it', 'Clicked — publishing', true);

    try {
      sessionStorage.setItem('clone_pipeline_done', '1');
    } catch (_) {}

    return {
      ok: true,
      ...steps,
      specificsFilled: steps.specificsFilled || 0,
      specificsTotal: steps.specificsTotal || 0,
      photos: steps.photos,
      description: steps.description,
      listed: steps.listed,
    };
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.type !== 'clone_pipeline_execute') return false;
    execute(message.payload || {})
      .then((result) => {
        log('done', result?.ok ? 'ok' : result?.reason || result?.error || 'failed');
        sendResponse(result);
      })
      .catch((err) => {
        console.error('[ClonePipeline] FAILED', err && err.message ? err.message : err);
        log('FAILED', err && err.message ? err.message : String(err));
        sendResponse({ ok: false, reason: err.message, error: err.message });
      });
    return true;
  });

  console.log('[ClonePipeline] draft_worker ready');
})();
