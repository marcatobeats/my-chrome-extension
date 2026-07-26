(function () {
  const FAST_POLL_MS = 120;
  const NORMAL_POLL_MS = 350;

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  function pollMs(fastMode) {
    return fastMode ? FAST_POLL_MS : NORMAL_POLL_MS;
  }

  function setInputValue(input, value) {
    input.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    input.focus();
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    input.style.border = '3px solid #DFFF00';
  }

  const skuValueSetter =
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set || null;

  function setSkuValue(input, value) {
    const sku = String(value || '').trim().slice(0, 50);
    if (!input || !sku) return false;
    input.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    input.focus();
    if (skuValueSetter) skuValueSetter.call(input, sku);
    else input.value = sku;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    input.dispatchEvent(new Event('blur', { bubbles: true }));
    input.style.border = '3px solid #22c55e';
    return true;
  }

  function normalizeLabel(text) {
    return String(text || '')
      .replace(/\*/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function canonicalLabel(label) {
    const key = normalizeLabel(label);
    if (key === 'included components' || key === 'components included') return 'components included';
    if (key === 'country of origin' || key === 'country/region of origin') return 'country/region of manufacture';
    if (key === 'ean' || key === 'barcode' || key === 'gtin') return 'upc';
    if (key === 'manufacturer part number') return 'mpn';
    return key;
  }

  function normalizeValue(text) {
    return String(text || '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase()
      .replace(/does not apply/i, 'does not apply')
      .replace(/"/g, '');
  }

  function valuesMatch(a, b) {
    const na = normalizeValue(a);
    const nb = normalizeValue(b);
    if (!na || !nb) return false;
    if (na === nb) return true;
    if (na.includes(nb) || nb.includes(na)) return true;
    const naWords = na.split(/[\s,/]+/).filter(Boolean);
    const nbWords = nb.split(/[\s,/]+/).filter(Boolean);
    if (naWords.length && nbWords.length && naWords[0] === nbWords[0]) return true;
    return false;
  }

  function labelsMatch(a, b) {
    const ca = canonicalLabel(a);
    const cb = canonicalLabel(b);
    if (!ca || !cb) return false;
    if (ca === cb) return true;
    if (ca.includes(cb) || cb.includes(ca)) return true;
    return false;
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

  function findTitleInput() {
    return (
      document.querySelector('.smry.summary__title input[name="title"]') ||
      document.querySelector('input[name="title"]') ||
      document.querySelector('[data-testid="title"] input')
    );
  }

  function findPriceInput() {
    const selectors = [
      '.smry.summary__price input[name="price"]',
      '[data-testid="price"] input',
      'input[name="price"]',
      'input[aria-label*="price" i]',
      '.summary__price input',
    ];
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (el) return el;
    }
    return null;
  }

  function isDraftFormReady() {
    return !!(
      findTitleInput() ||
      findPriceInput() ||
      findSkuInput() ||
      document.getElementById('se-rte-frame__summary')
    );
  }

  function getAttributesContainer() {
    return (
      document.querySelector('.smry.summary__attributes') ||
      document.querySelector('.summary__attributes') ||
      document.querySelector('.summary__attributes--section-container') ||
      null
    );
  }

  async function scrollToAttributesContainer() {
    const container = getAttributesContainer();
    if (container) {
      container.scrollIntoView({ block: 'start', inline: 'nearest' });
      await sleep(200);
      return true;
    }
    return false;
  }

  async function scrollToSection(testIds, fastMode) {
    if (testIds.includes('attributes') || testIds.includes('ATTRIBUTES')) {
      const ok = await scrollToAttributesContainer();
      if (ok) return true;
    }

    for (const id of testIds) {
      if (id === 'summary') continue;
      const el = document.querySelector(`[data-testid="${id}"]`);
      if (el) {
        el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        if (!fastMode) await sleep(200);
        return true;
      }
    }
    return false;
  }

  function expandDraftAttributeButtons() {
    const scope = getAttributesContainer();
    if (!scope) return;

    let clicked = 0;
    scope.querySelectorAll('button, a[role="button"], span[role="button"]').forEach((el) => {
      if (clicked >= 2) return;
      if (el.dataset?.ecomExpandClicked === '1') return;
      const text = (el.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
      if (text.length > 24) return;
      if (/condition definition|shipping|return|payment/.test(text)) return;
      if (
        text === 'show more' ||
        text === 'see more' ||
        text === 'see all' ||
        text === 'view all'
      ) {
        try {
          el.dataset.ecomExpandClicked = '1';
          el.click();
          clicked += 1;
        } catch (_) {}
      }
    });

    const trackBtn = scope.querySelector('button[_track*="ShowMore"]');
    if (trackBtn && trackBtn.dataset?.ecomExpandClicked !== '1') {
      try {
        trackBtn.dataset.ecomExpandClicked = '1';
        trackBtn.click();
      } catch (_) {}
    }
  }

  function clickSelectAllAspects() {
    const container = document.querySelector('.summary__extracted-aspects');
    if (!container) return false;
    const selectAll = container.querySelector('button.fake-link');
    if (selectAll) {
      selectAll.click();
      return true;
    }
    container.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
      try {
        cb.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      } catch (_) {}
    });
    return true;
  }

  function getAttributeSections() {
    let sections = [...document.querySelectorAll('.summary__attributes--section-container')];
    if (!sections.length) {
      const grid = document.querySelector('.smry.summary__attributes .summary__attributes-gridview');
      if (grid?.children?.length) {
        sections = [...grid.children].filter((el) => el.classList.contains('se-panel-section'));
      }
    }
    return sections;
  }

  function getAttributeFieldsets(scope = 'all') {
    const sections = getAttributeSections();
    const fieldsets = [];

    if (sections.length) {
      sections.forEach((section) => {
        const heading = section.querySelector('h3') || section.querySelector('legend');
        const headingText = (heading?.innerText || heading?.textContent || '').toLowerCase();
        const isOptional = headingText.includes('optional') || headingText.includes('additional');
        if (scope === 'required' && isOptional) return;
        if (scope === 'optional' && !isOptional && sections.length > 1) return;
        section.querySelectorAll('fieldset').forEach((fs) => fieldsets.push(fs));
      });
    }

    if (!fieldsets.length) {
      document
        .querySelectorAll('.smry.summary__attributes fieldset, .summary__attributes fieldset')
        .forEach((fs) => fieldsets.push(fs));
    }

    return fieldsets;
  }

  function getFieldLabel(fieldset) {
    const dropdownLabel = fieldset.querySelector('[id*="item-specific-dropdown-label"]');
    if (dropdownLabel) return (dropdownLabel.textContent || '').trim();

    const tooltipBtn = fieldset.querySelector('.tooltip__host, .fake-link.tooltip__host');
    if (tooltipBtn) return (tooltipBtn.textContent || '').trim();

    const legend = fieldset.querySelector('legend');
    if (legend) return (legend.textContent || '').trim();

    const label = fieldset.querySelector('label');
    return label ? (label.textContent || '').trim() : '';
  }

  function detectFieldType(fieldset) {
    const hasEnterOwn =
      fieldset.querySelector(
        '[class*="filter-menu"] input[aria-label*="nter your own" i], [class*="filter-menu"] input[placeholder*="enter your own" i], [class*="filter-menu"] input[id*="search-box-input-textbox"]'
      ) !== null;
    const hasCheckbox = fieldset.querySelector('[class*="checkbox"]') !== null;

    if (hasEnterOwn) return hasCheckbox ? 'multiSelect' : 'singleSelect';

    if (
      fieldset.querySelector(
        '[class*="filter-menu"] input[aria-label="Search"], [class*="filter-menu"] input[aria-label*="Search or enter" i]'
      )
    ) {
      return hasCheckbox ? 'multiSelectWithNoSearch' : 'singleSelectWithNoSearch';
    }

    if (
      fieldset.querySelector('.se-textbox--input input, .summary__attributes--value > .se-field input.textbox__control')
    ) {
      const input = fieldset.querySelector('.se-textbox--input input, input.textbox__control');
      if (input && !input.closest('.filter-menu') && !input.closest('.se-filter-list') && !input.closest('.fake-menu-button__menu')) {
        return 'inputRequired';
      }
    }

    if (fieldset.querySelector('.btn--tertiary, .summary__attributes-gridview--btn, .summary__attributes--pill')) {
      return 'singleSelectWithLimitedOptions';
    }

    if (
      fieldset.querySelector(
        '.filter-button, .se-expand-button__button, .fake-menu-button__button, .filter-menu-button'
      )
    ) {
      return 'singleSelect';
    }

    const plainInput = fieldset.querySelector('input[type="text"]:not([type="hidden"])');
    if (plainInput && !plainInput.closest('.filter-menu') && !plainInput.closest('.fake-menu-button__menu')) {
      return 'inputRequired';
    }

    return 'unknown';
  }

  function getFieldCurrentValue(fieldset, type) {
    if (type === 'inputRequired') {
      const input = fieldset.querySelector('.se-textbox--input input, input.textbox__control, input[type="text"]');
      const val = (input?.value || '').trim();
      return val || null;
    }

    if (type === 'singleSelectWithLimitedOptions') {
      const selected = fieldset.querySelector('.btn--primary, .summary__attributes-gridview--btn.btn--primary');
      return selected ? (selected.textContent || '').trim() : null;
    }

    const cell =
      fieldset.querySelector('.filter-button__cell, .btn__text, .se-expand-button__button-text, [class$="n__cell"]');
    if (!cell) return null;
    const text = (cell.textContent || '').trim();
    if (!text || /^show all$/i.test(text)) return null;
    return text;
  }

  function isFieldFilled(fieldset) {
    const type = detectFieldType(fieldset);
    const current = getFieldCurrentValue(fieldset, type);
    return current != null && current !== '';
  }

  function countAttributeFieldsets() {
    return getAttributeFieldsets('all').length;
  }

  async function waitForAttributeFields(minCount = 3, timeoutMs = 30000, pollMs = 500) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      await scrollToAttributesContainer();
      expandDraftAttributeButtons();
      const count = countAttributeFieldsets();
      if (count >= minCount) return count;
      await sleep(pollMs);
    }
    return countAttributeFieldsets();
  }

  async function prepareAttributesSection(fastClone = false) {
    await scrollToAttributesContainer();
    clickSelectAllAspects();
    if (fastClone) {
      await sleep(150);
      expandDraftAttributeButtons();
      await sleep(200);
      expandDraftAttributeButtons();
      return waitForAttributeFields(1, 15000, 200);
    }
    await sleep(400);
    expandDraftAttributeButtons();
    await sleep(700);
    expandDraftAttributeButtons();
    await sleep(700);
    expandDraftAttributeButtons();
    return waitForAttributeFields(3, 25000);
  }

  function trimValueForField(value, maxLen = 65) {
    const text = String(value || '').replace(/\s+/g, ' ').trim();
    if (text.length <= maxLen) return text;
    return text.slice(0, maxLen);
  }

  function splitMultiValue(value) {
    if (Array.isArray(value)) return value.map((v) => trimValueForField(v)).filter(Boolean);
    return String(value || '')
      .split(/[,;|]/)
      .map((v) => trimValueForField(v))
      .filter(Boolean);
  }

  function dispatchInputEvents(input) {
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function findFieldsetByLabel(label) {
    const target = canonicalLabel(label);
    for (const fieldset of getAttributeFieldsets('all')) {
      const fieldLabel = getFieldLabel(fieldset);
      if (labelsMatch(fieldLabel, target)) return fieldset;
    }
    return null;
  }

  function getOptionText(node) {
    if (!node) return '';
    const clipped = node.querySelector('.textual-display.clipped');
    let text = (node.textContent || '').trim();
    if (clipped) text = text.replace(clipped.textContent || '', '').trim();
    return text;
  }

  async function openFieldDropdown(fieldset) {
    const btn =
      fieldset.querySelector('.filter-button') ||
      fieldset.querySelector('.se-expand-button__button') ||
      fieldset.querySelector('.fake-menu-button__button') ||
      fieldset.querySelector('button[aria-haspopup="listbox"]') ||
      fieldset.querySelector('button[aria-expanded]');
    if (!btn) return null;
    btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    btn.click();
    await sleep(globalThis.__ecomCloneFastFill ? 180 : 450);
    return btn;
  }

  async function fillInputRequired(fieldset, value) {
    const input =
      fieldset.querySelector('.se-textbox--input input.textbox__control') ||
      fieldset.querySelector('.summary__attributes--value input.textbox__control') ||
      fieldset.querySelector('input[type="text"]:not([type="hidden"])');
    if (!input || input.closest('.filter-menu') || input.closest('.fake-menu-button__menu')) return false;
    setInputValue(input, value);
    dispatchInputEvents(input);
    input.blur();
    await sleep(200);
    return !!(input.value || '').trim();
  }

  async function fillSingleSelectLimited(fieldset, value) {
    const buttons = fieldset.querySelectorAll('.btn--tertiary, .summary__attributes-gridview--btn, .summary__attributes--pill');
    for (const btn of buttons) {
      if (valuesMatch(btn.textContent, value)) {
        btn.click();
        await sleep(250);
        return true;
      }
    }

    await openFieldDropdown(fieldset);
    const searchInput =
      fieldset.querySelector('.se-search-box input, .se-filter-list input, .filter-menu input[type="text"]') ||
      document.querySelector('.fake-menu-button__menu:not([hidden]) input[type="text"]');
    if (searchInput) {
      setInputValue(searchInput, value);
      dispatchInputEvents(searchInput);
      await sleep(globalThis.__ecomCloneFastFill ? 220 : 500);
    }

    const options = document.querySelectorAll(
      '.menu__item[role="menuitemradio"], .menu__item[role="menuitem"], [role="option"], .se-filter-list .menu__item'
    );
    for (const opt of options) {
      if (valuesMatch(getOptionText(opt), value)) {
        opt.click();
        await sleep(250);
        return true;
      }
    }

    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    return false;
  }

  async function fillSingleSelect(fieldset, value) {
    if (await fillSingleSelectLimited(fieldset, value)) return true;

    await openFieldDropdown(fieldset);
    const searchInput =
      fieldset.querySelector(
        '.se-search-box input, .se-filter-list__search-box input, .filter-menu input[type="text"], input[id*="search-box-input-textbox"]'
      ) ||
      document.querySelector(
        '.fake-menu-button__menu:not([hidden]) input[type="text"], .filter-menu__content-container input[type="text"]'
      );

    if (searchInput) {
      setInputValue(searchInput, value);
      dispatchInputEvents(searchInput);
      await sleep(globalThis.__ecomCloneFastFill ? 250 : 600);
    }

    const options = document.querySelectorAll(
      '.menu__item[role="menuitemradio"], .menu__item[role="menuitem"], [role="option"], .se-filter-list .menu__item, .listbox__option'
    );
    for (const opt of options) {
      if (valuesMatch(getOptionText(opt), value)) {
        opt.click();
        await sleep(250);
        return true;
      }
    }

    if (searchInput && (searchInput.value || '').trim()) {
      searchInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await sleep(400);
      if ((searchInput.value || '').trim()) return true;
    }

    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    return false;
  }

  async function fillMultiSelect(fieldset, _label, value) {
    const values = splitMultiValue(value);
    if (!values.length) return false;

    await openFieldDropdown(fieldset);
    let filledAny = false;
    for (const val of values) {
      const searchInput =
        fieldset.querySelector('.se-search-box input, .se-filter-list input, .filter-menu input[type="text"]') ||
        document.querySelector('.fake-menu-button__menu:not([hidden]) input[type="text"]');
      if (searchInput) {
        setInputValue(searchInput, val);
        dispatchInputEvents(searchInput);
        await sleep(400);
      }

      const options = document.querySelectorAll(
        '.filter-menu__item, .menu__item[role="menuitem"], .se-checkbox-group__option, [role="option"]'
      );
      for (const opt of options) {
        const text = getOptionText(opt.querySelector('.filter-menu__text') || opt.querySelector('label') || opt);
        if (valuesMatch(text, val)) {
          opt.click();
          filledAny = true;
          await sleep(200);
          break;
        }
      }
    }

    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    return filledAny;
  }

  async function fillOneSpec(label, value) {
    const trimmed = trimValueForField(value);
    if (!label || !trimmed) return { ok: false, reason: 'empty' };

    const fieldset = findFieldsetByLabel(label);
    if (!fieldset) return { ok: false, reason: 'no field' };

    if (isFieldFilled(fieldset)) {
      const current = getFieldCurrentValue(fieldset, detectFieldType(fieldset));
      if (current && valuesMatch(current, trimmed)) return { ok: true, method: 'already' };
    }

    const type = detectFieldType(fieldset);
    fieldset.scrollIntoView({ block: 'nearest', inline: 'nearest' });

    let ok = false;
    if (type === 'inputRequired') ok = await fillInputRequired(fieldset, trimmed);
    else if (type === 'singleSelectWithLimitedOptions') ok = await fillSingleSelectLimited(fieldset, trimmed);
    else if (type === 'multiSelect' || type === 'multiSelectWithNoSearch') ok = await fillMultiSelect(fieldset, label, trimmed);
    else ok = await fillSingleSelect(fieldset, trimmed);

    return ok ? { ok: true, method: type } : { ok: false, reason: 'fill failed', type };
  }

  async function waitFor(findFn, maxAttempts, fastMode) {
    const delay = pollMs(fastMode);
    for (let i = 0; i < maxAttempts; i++) {
      const el = findFn();
      if (el) return el;
      await sleep(delay);
    }
    return null;
  }

  async function fillTitle(value, fastMode = true) {
    let title = String(value || '').trim();
    if (!title) return { ok: false, field: 'title', reason: 'empty' };
    if (title.length > 80) title = title.slice(0, 77) + '...';

    const input = await waitFor(findTitleInput, fastMode ? 40 : 50, fastMode);
    if (input) {
      setInputValue(input, title);
      return { ok: true, field: 'title', value: title };
    }
    return { ok: false, field: 'title', reason: 'not found' };
  }

  async function fillSku(value, fastMode = true) {
    const sku = String(value || '').trim().slice(0, 50);
    if (!sku || sku === '[object Object]' || /^\[object/i.test(sku)) {
      return { ok: false, field: 'sku', reason: 'invalid sku value' };
    }

    const input = await waitFor(findSkuInput, fastMode ? 40 : 50, fastMode);
    if (input) {
      setSkuValue(input, sku);
      globalThis.EcomSkuStatusWidget?.refresh?.();
      return { ok: true, field: 'sku', value: sku };
    }
    return { ok: false, field: 'sku', reason: 'not found' };
  }

  function countDraftImages() {
    return document.querySelectorAll(
      '.uploader-thumbnails img, .summary__photos img, [class*="photo"] img[src*="ebayimg"], [data-testid*="photo"] img, .drag-drop-zone img[src*="ebayimg"]'
    ).length;
  }

  function sellLikeCopyStatus() {
    const title = (findTitleInput()?.value || '').trim();
    const images = countDraftImages();
    const attrCount = countAttributeFieldsets();
    const copyComplete = title.length > 5 && images >= 1 && attrCount >= 3;
    return {
      copyComplete,
      title: !!title,
      images,
      attributes: attrCount,
      status: `Copying — title: ${title ? 'ok' : '…'}, photos: ${images}, specifics: ${attrCount}`,
    };
  }

  async function fillPrice(value, fastMode = true, noScroll = false) {
    const price = String(value ?? '').trim();
    if (!price || price === '0') return { ok: false, field: 'price', reason: 'empty' };

    if (!noScroll) await scrollToSection(['price', 'format'], fastMode);
    const input = await waitFor(findPriceInput, fastMode ? 24 : 30, fastMode);
    if (input) {
      if (noScroll) {
        input.focus();
        input.value = price;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
      } else {
        setInputValue(input, price);
      }
      return { ok: true, field: 'price', value: price };
    }
    return { ok: false, field: 'price', reason: 'not found' };
  }

  async function fillDescription(html, fastMode = true) {
    if (!html) return { ok: false, field: 'description', reason: 'empty' };

    await scrollToSection(['description'], fastMode);
    const descSection =
      document.querySelector('.smry.summary__description') ||
      document.querySelector('.summary__description') ||
      document.getElementById('se-rte-frame__summary')?.closest('.smry, .summary__description, section');
    if (descSection) {
      descSection.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    const delay = pollMs(fastMode);
    const maxAttempts = fastMode ? 28 : 40;

    for (let i = 0; i < maxAttempts; i++) {
      const frame = document.getElementById('se-rte-frame__summary');
      if (frame) {
        try {
          const doc = frame.contentDocument || frame.contentWindow?.document;
          const editor = doc?.body?.querySelector('.se-rte-editor__rich');
          if (editor) {
            frame.scrollIntoView({ block: 'nearest' });
            editor.innerHTML = html;
            editor.focus();
            editor.dispatchEvent(new Event('input', { bubbles: true }));
            editor.dispatchEvent(new Event('change', { bubbles: true }));
            frame.style.border = '3px solid #DFFF00';
            return { ok: true, field: 'description' };
          }
        } catch (err) {
          console.warn('[StoreCloner] description fill', err);
        }
      }
      await sleep(delay);
    }
    return { ok: false, field: 'description', reason: 'editor not found' };
  }

  async function fillItemSpecifics(specs, fastMode = true, fullItemSpecifics = false, cloneFast = false) {
    if (!Array.isArray(specs) || !specs.length) {
      return { ok: false, field: 'itemSpecifics', reason: 'none scraped' };
    }

    try {
      sessionStorage.setItem('ecom_clone_pause_photo_block', '1');
    } catch (_) {}
    globalThis.__ecomPausePhotoBlocker = true;

    try {
      const thorough = fullItemSpecifics || (!fastMode && !cloneFast);
      const cloneFastMode = cloneFast && fastMode;

      let fieldCount = await prepareAttributesSection(cloneFastMode);
      console.log('[StoreCloner] attribute fieldsets found:', fieldCount);
      if (fieldCount < 2) {
        fieldCount = await prepareAttributesSection(false);
        console.log('[StoreCloner] attribute fieldsets after full prepare:', fieldCount);
      }
      if (fieldCount < 1) {
        return { ok: false, field: 'itemSpecifics', reason: 'attribute fields not on draft yet', fieldCount: 0 };
      }

      await sleep(cloneFastMode ? 350 : thorough ? 1200 : 600);

      let filled = 0;
      let missed = 0;
      const missedLabels = [];
      const perSpecDelay = cloneFastMode ? 70 : thorough ? 300 : 120;
      const retryDelay = cloneFastMode ? 120 : thorough ? 350 : 180;

      for (const spec of specs) {
        const label = (spec.label || spec.name || '').trim();
        const value = spec.value;
        if (!label || value == null || value === '') continue;

        const result = await fillOneSpec(label, value);
        if (result.ok) {
          filled += 1;
        } else {
          missed += 1;
          missedLabels.push(label);
        }

        if (filled % 5 === 0) await scrollToAttributesContainer();
        await sleep(perSpecDelay);
      }

      if (!cloneFastMode || missedLabels.length) {
        expandDraftAttributeButtons();
        await sleep(cloneFastMode ? 200 : 400);
        await scrollToAttributesContainer();

        for (const spec of specs) {
          const label = (spec.label || spec.name || '').trim();
          const value = spec.value;
          if (!label || value == null || value === '') continue;
          if (!missedLabels.includes(label)) continue;

          const result = await fillOneSpec(label, value);
          if (result.ok) {
            filled += 1;
            missed -= 1;
            const idx = missedLabels.indexOf(label);
            if (idx >= 0) missedLabels.splice(idx, 1);
          }
          await sleep(retryDelay);
        }
      }

      await scrollToAttributesContainer();

      console.log(
        '[StoreCloner] item specifics filled:',
        filled,
        'missed:',
        missed,
        'scraped:',
        specs.length,
        missedLabels.slice(0, 15)
      );
      return { ok: filled > 0, field: 'itemSpecifics', filled, total: specs.length, missed, missedLabels };
    } finally {
      globalThis.__ecomPausePhotoBlocker = false;
      try {
        sessionStorage.removeItem('ecom_clone_pause_photo_block');
      } catch (_) {}
    }
  }

  async function fillListing(data) {
    const fastMode = data.fastMode !== false;
    const noScroll = data.noScroll === true;
    const only = Array.isArray(data.only) ? new Set(data.only) : null;
    const shouldFill = (field) => !only || only.has(field);

    const results = [];
    const tasks = [];

    if (shouldFill('title') && data.title) {
      tasks.push(fillTitle(data.title, fastMode).then((r) => results.push(r)));
    }
    if (shouldFill('price') && data.price) {
      tasks.push(fillPrice(data.price, fastMode, noScroll).then((r) => results.push(r)));
    }
    if (shouldFill('description') && data.description) {
      tasks.push(fillDescription(data.description, fastMode).then((r) => results.push(r)));
    }
    if (shouldFill('sku') && data.sku) tasks.push(fillSku(data.sku, fastMode).then((r) => results.push(r)));

    await Promise.all(tasks);

    if (shouldFill('itemSpecifics') && data.itemSpecifics) {
      results.push(
        await fillItemSpecifics(data.itemSpecifics, fastMode, data.fullItemSpecifics === true)
      );
    }

    return { results };
  }

  const MAX_CLONE_IMAGES = 12;

  function canonicalEbayImageKey(url) {
    const u = String(url || '').split('?')[0].trim();
    if (!u) return '';
    const g = u.match(/\/images\/g\/([^/]+)\//i);
    if (g) return `g:${g[1].toLowerCase()}`;
    return u.replace(/\/s-l\d+\./gi, '/s-l1600.').toLowerCase();
  }

  function findUploaderInput() {
    return (
      document.querySelector('#fehelix-uploader') ||
      document.querySelector('.smry.summary__photos input[type="file"]') ||
      document.querySelector('[class*="uploader"] input[type="file"]') ||
      document.querySelector('input[type="file"][accept*="image"]')
    );
  }

  function base64ToFile(dataUrl, filename) {
    const [meta, b64] = String(dataUrl || '').split(',');
    if (!b64) return null;
    const mime = meta.match(/data:(.*?);base64/i)?.[1] || 'image/jpeg';
    const bin = atob(b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new File([arr], filename, { type: mime, lastModified: Date.now() });
  }

  async function waitForUploaderInput(maxMs = 25000) {
    const start = Date.now();
    while (Date.now() - start < maxMs) {
      const el = findUploaderInput();
      if (el) return el;
      await sleep(120);
    }
    return null;
  }

  function injectFilesToUploader(input, files) {
    const dt = new DataTransfer();
    for (const file of files) dt.items.add(file);
    globalThis.__ecomAllowClonePhotoUpload?.(true);
    try {
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    } finally {
      globalThis.__ecomAllowClonePhotoUpload?.(false);
    }
  }

  function photoThumbnailTiles() {
    return document.querySelectorAll(
      '.uploader-thumbnails li, .uploader-thumbnails__thumbnail, [class*="uploader-thumbnails"] [class*="thumbnail"], .uploader-thumbnails-ux__thumbnail'
    );
  }

  function findRemovePhotoButton(tile) {
    if (!tile) return null;
    return (
      tile.querySelector(
        'button[aria-label*="Remove"], button[aria-label*="Delete"], button[aria-label*="remove"], [class*="delete"], [class*="remove"]'
      ) || tile.querySelector('button')
    );
  }

  async function clearAllDraftPhotos() {
    let cleared = 0;
    for (let guard = 0; guard < 50; guard++) {
      if (countDraftImages() === 0) break;
      const tiles = photoThumbnailTiles();
      let clicked = false;
      for (const tile of tiles) {
        const btn = findRemovePhotoButton(tile);
        if (btn) {
          btn.click();
          cleared += 1;
          clicked = true;
          await sleep(140);
          break;
        }
      }
      if (!clicked) break;
    }
    return { ok: true, cleared, remaining: countDraftImages() };
  }

  async function enforcePhotoCount(maxCount) {
    const target = Number(maxCount) || 0;
    if (!target) return { ok: false, reason: 'no target' };
    let trimmed = 0;
    for (let guard = 0; guard < 60; guard++) {
      const n = countDraftImages();
      if (n <= target) return { ok: true, count: n, trimmed, target };
      const tiles = photoThumbnailTiles();
      const last = tiles[tiles.length - 1];
      const btn = findRemovePhotoButton(last);
      if (!btn) break;
      btn.click();
      trimmed += 1;
      await sleep(140);
    }
    return { ok: true, count: countDraftImages(), trimmed, target };
  }

  function cloneOwnPhotosMode() {
    try {
      return sessionStorage.getItem('ecom_clone_own_photos') === '1';
    } catch (_) {
      return false;
    }
  }

  async function purgeAllSellLikePhotos(maxMs = 90000) {
    const start = Date.now();
    while (Date.now() - start < maxMs) {
      if (countDraftImages() === 0) return true;
      await clearAllDraftPhotos();
      await sleep(180);
    }
    return countDraftImages() === 0;
  }

  /**
   * DropFlow batch inject — sole photo source on clone drafts (sell-like + stock blocked).
   */
  async function instantClonePhotos(base64Images) {
    const sources = Array.isArray(base64Images) ? base64Images.slice(0, MAX_CLONE_IMAGES) : [];
    if (!sources.length) return { ok: false, reason: 'no images' };

    if (sessionStorage.getItem('ecom_clone_photos_injected') === '1') {
      const target = Number(sessionStorage.getItem('ecom_clone_photo_target') || 0);
      return { ok: true, skipped: true, count: countDraftImages(), target };
    }

    try {
      sessionStorage.setItem('ecom_clone_own_photos', '1');
    } catch (_) {}

    document
      .querySelector('[class*="uploader-ui"], .smry.summary__photos, .summary__photos')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });

    const clean = await purgeAllSellLikePhotos();
    if (!clean) {
      return { ok: false, reason: `sell-like photos still present (${countDraftImages()})` };
    }

    const input = await waitForUploaderInput(20000);
    if (!input) return { ok: false, reason: 'uploader not found' };

    const files = [];
    const seen = new Set();
    for (const src of sources) {
      if (typeof src !== 'string' || !src.startsWith('data:')) continue;
      const sig = src.slice(0, 120) + ':' + src.length;
      if (seen.has(sig)) continue;
      seen.add(sig);
      const file = base64ToFile(src, `clone_${files.length}.jpg`);
      if (file) files.push(file);
    }
    if (!files.length) return { ok: false, reason: 'no valid image files' };

    sessionStorage.setItem('ecom_clone_photo_target', String(files.length));

    try {
      injectFilesToUploader(input, files);
    } catch (err) {
      sessionStorage.removeItem('ecom_clone_photo_target');
      return { ok: false, reason: err.message };
    }

    sessionStorage.setItem('ecom_clone_photos_injected', '1');
    await sleep(500);

    const finalCount = countDraftImages();
    console.log('[StoreCloner] batch inject', files.length, 'photos, draft shows', finalCount);
    return { ok: true, count: finalCount, target: files.length };
  }

  /**
   * DropFlow-style batch photo inject — one DataTransfer change event for all files.
   */
  async function uploadImagesBatch(base64Images, opts = {}) {
    if (sessionStorage.getItem('ecom_clone_photos_injected') === '1' && opts.force !== true) {
      return { ok: true, skipped: true, reason: 'already injected' };
    }

    const sources = Array.isArray(base64Images) ? base64Images.slice(0, MAX_CLONE_IMAGES) : [];
    if (!sources.length) return { ok: false, reason: 'no images' };

    const existing = countDraftImages();
    const expected = Number(opts.expected) || sources.length;
    if (!cloneOwnPhotosMode() && existing >= Math.max(1, expected)) {
      return { ok: true, skipped: true, reason: 'photos already present', count: existing };
    }

    document
      .querySelector('[class*="uploader-ui"], .smry.summary__photos, .summary__photos')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });

    const input = await waitForUploaderInput();
    if (!input) return { ok: false, reason: 'uploader not found' };

    const files = [];
    const seen = new Set();
    for (let i = 0; i < sources.length; i++) {
      const src = sources[i];
      if (typeof src !== 'string' || !src.startsWith('data:')) continue;
      const sig = src.slice(0, 120) + ':' + src.length;
      if (seen.has(sig)) continue;
      seen.add(sig);
      const file = base64ToFile(src, `clone_${files.length}.jpg`);
      if (file) files.push(file);
    }
    if (!files.length) return { ok: false, reason: 'no valid image files' };

    try {
      injectFilesToUploader(input, files);
      sessionStorage.setItem('ecom_clone_photos_injected', '1');
      console.log('[StoreCloner] batch injected', files.length, 'photos');
      return { ok: true, count: files.length };
    } catch (err) {
      console.warn('[StoreCloner] batch inject failed, per-file fallback', err);
      let count = 0;
      for (let i = 0; i < files.length; i++) {
        try {
          injectFilesToUploader(input, [files[i]]);
          count += 1;
          await sleep(80);
        } catch (e) {
          console.warn('[StoreCloner] image inject failed', i, e);
        }
      }
      if (count) sessionStorage.setItem('ecom_clone_photos_injected', '1');
      return count ? { ok: true, count, fallback: true } : { ok: false, reason: err.message };
    }
  }

  async function dedupeDraftPhotos() {
    const tiles = document.querySelectorAll(
      '.uploader-thumbnails li, .uploader-thumbnails__thumbnail, [class*="uploader-thumbnails"] [class*="thumbnail"], .uploader-thumbnails-ux__thumbnail'
    );
    const seen = new Set();
    let removed = 0;

    for (const tile of tiles) {
      const img = tile.querySelector('img[src*="ebayimg"]');
      if (!img) continue;
      const key = canonicalEbayImageKey(img.src);
      if (!key) continue;
      if (seen.has(key)) {
        const btn =
          tile.querySelector(
            'button[aria-label*="Remove"], button[aria-label*="Delete"], button[aria-label*="remove"], [class*="delete"], [class*="remove"]'
          ) || tile.querySelector('button');
        if (btn) {
          btn.click();
          removed += 1;
          await sleep(120);
        }
      } else {
        seen.add(key);
      }
    }

    return { ok: true, removed, remaining: seen.size };
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.type === 'store_cloner_wait_ready') {
      sendResponse({ ready: isDraftFormReady() });
      return false;
    }

    if (message.type === 'store_cloner_sell_like_status') {
      sendResponse(sellLikeCopyStatus());
      return false;
    }

    if (message.type === 'store_cloner_wait_attributes') {
      if (message.light === true) {
        expandDraftAttributeButtons();
        const count = countAttributeFieldsets();
        const min = Number(message.minCount) || 1;
        sendResponse({ ready: count >= min, count });
        return false;
      }
      prepareAttributesSection(message.fast === true)
        .then((count) => {
          const min = Number(message.minCount) || 3;
          sendResponse({ ready: count >= min, count });
        })
        .catch((err) => sendResponse({ ready: false, reason: err.message }));
      return true;
    }

    if (message.type === 'store_cloner_init_sku' || message.type === 'store_cloner_fill_sku') {
      if (message.sku) {
        applyCloneSkuContext({
          sku: message.sku,
          asin: message.asin,
          itemNumber: message.itemNumber,
          imageUrl: message.imageUrl,
        });
      }
      fillSku(message.sku, message.fastMode !== false)
        .then((res) => {
          enforceCloneSku().catch(() => {});
          sendResponse(res);
        })
        .catch((err) => sendResponse({ ok: false, reason: err.message }));
      return true;
    }

    if (message.type === 'store_cloner_fill_listing') {
      fillListing(message.data || {})
        .then(sendResponse)
        .catch((err) => sendResponse({ ok: false, reason: err.message }));
      return true;
    }

    if (message.type === 'store_cloner_instant_photos') {
      instantClonePhotos(message.images || [])
        .then((result) => sendResponse(result))
        .catch((err) => sendResponse({ ok: false, reason: err.message }));
      return true;
    }

    if (message.type === 'store_cloner_clear_photos') {
      clearAllDraftPhotos()
        .then((result) => sendResponse(result))
        .catch((err) => sendResponse({ ok: false, reason: err.message }));
      return true;
    }

    if (message.type === 'store_cloner_enforce_photo_count') {
      enforcePhotoCount(message.max)
        .then((result) => sendResponse(result))
        .catch((err) => sendResponse({ ok: false, reason: err.message }));
      return true;
    }

    if (message.type === 'store_cloner_upload_images') {
      uploadImagesBatch(message.images || [], { expected: message.expected })
        .then((result) => sendResponse(result))
        .catch((err) => sendResponse({ ok: false, reason: err.message }));
      return true;
    }

    if (message.type === 'store_cloner_dedupe_photos') {
      dedupeDraftPhotos()
        .then((result) => sendResponse(result))
        .catch((err) => sendResponse({ ok: false, reason: err.message }));
      return true;
    }

    if (message.type === 'store_cloner_fill_item_specifics') {
      const cloneFast = message.cloneFast === true;
      const fastMode = cloneFast || message.fastMode !== false;
      const full = message.fullItemSpecifics === true || (!cloneFast && message.fullItemSpecifics !== false && !fastMode);
      globalThis.__ecomCloneFastFill = cloneFast;
      fillItemSpecifics(message.itemSpecifics || [], fastMode, full, cloneFast)
        .then((result) => sendResponse({ ok: result.ok, ...result }))
        .catch((err) => sendResponse({ ok: false, reason: err.message }))
        .finally(() => {
          globalThis.__ecomCloneFastFill = false;
        });
      return true;
    }

    return false;
  });

  function isBadSkuValue(val) {
    const t = String(val || '').trim();
    return !t || t === '[object Object]' || /^(\[object Object\])+$/.test(t);
  }

  function isTrackerSku(val) {
    return globalThis.EcomTrackerSku?.isTrackerSku?.(val) || false;
  }

  let cloneSkuContext = { sku: '', asin: '', itemNumber: '', imageUrl: '' };
  let cloneSkuFrozen = false;

  function cloneStoragePatch(data, keys) {
    if (!cloneSkuContext.sku || !cloneSkuContext.asin) return data;
    const patch = {
      competitor_amazon_asin: cloneSkuContext.asin,
      competitor_scraped_sku: cloneSkuContext.sku,
      competitor_scraped_sku_for: cloneSkuContext.itemNumber,
      competitor_sku_source: 'draft_tab',
      last_listing_product_data: {
        sku: cloneSkuContext.sku,
        customLabel: cloneSkuContext.sku,
        custom_label: cloneSkuContext.sku,
        amazonAsin: cloneSkuContext.asin,
        itemNumber: cloneSkuContext.itemNumber,
        listingType: 'snipe_item',
        images: [],
        main_hd_images: [],
        main_sd_images: [],
        processedImages: [],
        imageUrls: [],
      },
      listedProductData: {
        sku: cloneSkuContext.sku,
        customLabel: cloneSkuContext.sku,
        custom_label: cloneSkuContext.sku,
        amazonAsin: cloneSkuContext.asin,
        itemNumber: cloneSkuContext.itemNumber,
        listingType: 'snipe_item',
        images: [],
        main_hd_images: [],
        main_sd_images: [],
        processedImages: [],
        imageUrls: [],
      },
    };

    const out = data && typeof data === 'object' ? { ...data } : {};
    const keyList = Array.isArray(keys)
      ? keys
      : typeof keys === 'string'
        ? [keys]
        : keys && typeof keys === 'object'
          ? Object.keys(keys)
          : Object.keys(patch);

    if (!keys || (typeof keys === 'object' && !Array.isArray(keys) && keys !== null)) {
      return { ...out, ...patch };
    }

    for (const key of keyList) {
      if (Object.prototype.hasOwnProperty.call(patch, key)) {
        out[key] = patch[key];
      }
    }
    return out;
  }

  function isolateCloneStorage() {
    if (globalThis.__ecomCloneStorageIsolated || !chrome?.storage?.local) return;
    globalThis.__ecomCloneStorageIsolated = true;
    const origGet = chrome.storage.local.get.bind(chrome.storage.local);
    chrome.storage.local.get = function (keys, callback) {
      if (typeof keys === 'function') {
        return origGet((data) => keys(cloneStoragePatch(data, null)));
      }
      const finish = (data) => cloneStoragePatch(data, keys);
      if (typeof callback === 'function') {
        return origGet(keys, (data) => callback(finish(data)));
      }
      const maybePromise = origGet(keys);
      if (maybePromise && typeof maybePromise.then === 'function') {
        return maybePromise.then(finish);
      }
      return maybePromise;
    };
  }

  function hijackSkuInput(input) {
    if (!input || input.dataset.ecomSkuHijacked || !cloneSkuContext.sku) return;
    input.dataset.ecomSkuHijacked = '1';
    const proto = HTMLInputElement.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, 'value');
    if (!desc?.get || !desc?.set) return;

    Object.defineProperty(input, 'value', {
      configurable: true,
      enumerable: true,
      get() {
        return desc.get.call(this);
      },
      set(next) {
        const want = cloneSkuContext.sku;
        const asin = cloneSkuContext.asin;
        let v = next;
        if (want && asin) {
          const s = String(v ?? '').trim();
          const bad = !s || s === '[object Object]' || /^\[object/i.test(s);
          let curAsin = '';
          try {
            curAsin = globalThis.EcomTrackerSku?.decodeAsin?.(s) || '';
          } catch (_) {}
          const wrong = !bad && s !== want && curAsin !== asin;
          if (bad || wrong) v = want;
        }
        desc.set.call(this, v);
      },
    });
  }

  function applyCloneSkuContext(ctx) {
    const asin = String(ctx?.asin || '').trim().toUpperCase();
    const sku =
      String(ctx?.sku || '').trim().slice(0, 50) ||
      (asin && globalThis.EcomTrackerSku?.encodeSku?.(asin)) ||
      '';
    if (!sku || !asin) return;

    if (cloneSkuFrozen && cloneSkuContext.asin && cloneSkuContext.asin !== asin) {
      return;
    }

    cloneSkuFrozen = true;
    cloneSkuContext = {
      sku,
      asin,
      itemNumber: String(ctx.itemNumber || '').trim(),
      imageUrl: String(ctx.imageUrl || '').trim(),
    };
    globalThis.__ecomCloneDraftSku = { sku, asin, itemNumber: cloneSkuContext.itemNumber };
    globalThis.EcomDraftSkuSession?.write?.({
      sku,
      asin,
      itemNumber: cloneSkuContext.itemNumber,
    });
    try {
      sessionStorage.setItem('ecom_clone_own_photos', '1');
    } catch (_) {}
    isolateCloneStorage();
    lockSkuField();
  }

  function skuFieldMatches(input) {
    if (!input || !cloneSkuContext.sku) return false;
    const cur = String(input.value || '').trim();
    if (cur === cloneSkuContext.sku) return true;
    const TS = globalThis.EcomTrackerSku || {};
    const curAsin = TS.decodeAsin?.(cur) || '';
    return curAsin && curAsin === cloneSkuContext.asin;
  }

  async function enforceCloneSku() {
    if (!cloneSkuContext.sku) return false;
    const input = findSkuInput();
    if (!input) return false;

    const expect = cloneSkuContext.sku;
    const cur = String(input.value || '').trim();

    if (skuFieldMatches(input)) return false;
    if (isBadSkuValue(cur) || cur !== expect) {
      setSkuValue(input, expect);
      globalThis.EcomSkuStatusWidget?.refresh?.();
      return true;
    }
    return false;
  }

  function lockSkuField() {
    const input = findSkuInput();
    if (!input || !cloneSkuContext.sku) return;
    hijackSkuInput(input);
    if (input.dataset.ecomSkuLocked) return;
    input.dataset.ecomSkuLocked = '1';

    const force = () => {
      if (!cloneSkuContext.sku) return;
      if (!skuFieldMatches(input) || isBadSkuValue(input.value)) {
        setSkuValue(input, cloneSkuContext.sku);
        globalThis.EcomSkuStatusWidget?.refresh?.();
      }
    };

    force();
    input.addEventListener('input', () => {
      if (isBadSkuValue(input.value) || !skuFieldMatches(input)) force();
    });
    input.addEventListener('change', force);
    new MutationObserver(force).observe(input, { attributes: true, attributeFilter: ['value'] });
    const guard = setInterval(() => {
      if (!cloneSkuContext.sku) {
        clearInterval(guard);
        return;
      }
      force();
    }, 200);
    setTimeout(() => clearInterval(guard), 180000);
  }

  globalThis.__ecomEnforceCloneSku = () => enforceCloneSku();

  function bootstrapDraftSku() {
    const apply = (res) => {
      if (!res?.ok) return;
      applyCloneSkuContext({
        sku: res.sku,
        asin: res.asin,
        itemNumber: res.itemNumber,
        imageUrl: res.imageUrl,
      });
      enforceCloneSku().catch(() => {});
    };

    const sess = globalThis.EcomDraftSkuSession?.read?.();
    if (sess?.asin) {
      applyCloneSkuContext(sess);
      enforceCloneSku().catch(() => {});
    }

    const pull = () =>
      chrome.runtime.sendMessage(
        { type: 'clone_suite_resolve_draft_sku', url: location.href },
        apply
      );
    pull();
    [100, 300, 600, 1200, 2500, 5000].forEach((ms) => setTimeout(pull, ms));
  }

  async function applyTrackerSkuFromStorage() {
    if (cloneSkuContext.sku) {
      return enforceCloneSku();
    }

    const input = findSkuInput();
    if (!input) return false;
    const cur = (input.value || '').trim();
    if (!isBadSkuValue(cur)) return false;

    return false;
  }

  let skuFixAttempts = 0;
  const skuFixTimer = setInterval(() => {
    skuFixAttempts += 1;
    if (skuFixAttempts > 360) {
      clearInterval(skuFixTimer);
      return;
    }
    if (cloneSkuContext.sku) {
      enforceCloneSku().catch(() => {});
    }
  }, 120);

  function watchSkuInput() {
    const input = findSkuInput();
    if (!input || input.dataset.ecomSkuWatch) return;
    input.dataset.ecomSkuWatch = '1';
    const bump = () => {
      if (cloneSkuContext.sku) {
        enforceCloneSku().catch(() => {});
        return;
      }
      if (isBadSkuValue(input.value)) applyTrackerSkuFromStorage().catch(() => {});
    };
    const obs = new MutationObserver(bump);
    obs.observe(input, { attributes: true, attributeFilter: ['value'] });
    input.addEventListener('input', bump);
  }

  setInterval(watchSkuInput, 1000);
  watchSkuInput();
  bootstrapDraftSku();

  console.log('[StoreCloner] listing_fill.js ready');
})();
