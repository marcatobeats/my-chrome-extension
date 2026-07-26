(function () {
  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  function parsePrice(raw) {
    if (raw == null) return NaN;
    const n = parseFloat(String(raw).replace(/[^\d.,]/g, '').replace(',', '.'));
    return Number.isFinite(n) ? n : 0;
  }

  function isGridReady() {
    return document.querySelectorAll('table[id*="gridData"]').length > 0;
  }

  function getListingRows() {
    return Array.from(document.querySelectorAll('table[id*="gridData"] tbody'));
  }

  function findRowByItemNumber(itemNumber) {
    const target = String(itemNumber || '').trim();
    if (!target) return null;
    for (const row of getListingRows()) {
      const gridRow = row.querySelector('.grid-row');
      const id = gridRow?.getAttribute('data-id') || '';
      if (id === target) return row;
      const listingIdCell = row.querySelector('td[class*="listingId"]');
      if (listingIdCell && listingIdCell.textContent.trim() === target) return row;
    }
    return null;
  }

  function readSkuFromRow(row) {
    if (!row) return '';
    const selectors = [
      'td[class*="customLabel"]',
      'td[class*="custom-label"]',
      'td[class*="custom_label"]',
      'td[class*="sku"]',
      'td[column="customLabel"]',
      '[data-column="customLabel"]',
      '[data-field="customLabel"]',
    ];
    for (const sel of selectors) {
      const el = row.querySelector(sel);
      const val = (el?.textContent || '').trim();
      if (val && val !== '—' && val !== '-' && val !== '–') return val;
    }

    const gridRow = row.querySelector('.grid-row');
    if (gridRow) {
      for (const attr of ['data-custom-label', 'data-customlabel', 'data-sku', 'data-skulabel']) {
        const v = gridRow.getAttribute(attr);
        if (v && String(v).trim()) return String(v).trim();
      }
    }

    return '';
  }

  function readRowData(row) {
    if (!row) return null;
    const titleEl = row.querySelector('div[class*="title__text"]');
    const title = (titleEl?.textContent || '').trim();

    let priceRaw = '';
    const strike = row.querySelector('td[class*="price"] [class*="sh-strikethrough"]');
    const current = row.querySelector('td[class*="price"] [class*="price__current"]');
    if (strike) priceRaw = strike.textContent.trim();
    else if (current) priceRaw = current.textContent.trim();
    else {
      const priceCell = row.querySelector('td[class*="price"]');
      priceRaw = (priceCell?.textContent || '').trim();
    }

    const gridRow = row.querySelector('.grid-row');
    let itemNumber =
      row.querySelector('td[class*="listingId"]')?.textContent?.trim() ||
      gridRow?.getAttribute('data-id') ||
      '';

    const sku = readSkuFromRow(row);

    return {
      itemNumber,
      title,
      sku,
      competitorSku: sku,
      price: parsePrice(priceRaw),
      priceRaw,
    };
  }

  function scanCurrentPage() {
    return getListingRows()
      .map(readRowData)
      .filter((r) => r && r.itemNumber);
  }

  function hasNextPage() {
    const next = document.querySelector('.pagination__next');
    if (!next) return false;
    return next.getAttribute('aria-disabled') !== 'true';
  }

  async function goNextPage() {
    const next = document.querySelector('.pagination__next');
    if (!next || next.getAttribute('aria-disabled') === 'true') {
      return { ok: false, hasNext: false };
    }
    next.click();
    await sleep(2500);
    return { ok: true, hasNext: hasNextPage() };
  }

  function focusInputEnd(input) {
    const len = input.value.length;
    input.focus();
    if (input.setSelectionRange) input.setSelectionRange(len, len);
  }

  async function waitForInput(column, editButton, timeoutMs = 15000) {
    return new Promise((resolve, reject) => {
      const start = Date.now();
      const poll = setInterval(() => {
        const input = document.querySelector(`input[name="members[0][${column}]"]`);
        if (input) {
          clearInterval(poll);
          observer?.disconnect();
          resolve(input);
          return;
        }
        if (Date.now() - start > timeoutMs) {
          clearInterval(poll);
          observer?.disconnect();
          reject(new Error('Input not found for ' + column));
          return;
        }
        editButton?.click();
      }, 400);

      const observer = new MutationObserver(() => {
        const input = document.querySelector(`input[name="members[0][${column}]"]`);
        if (input) {
          clearInterval(poll);
          observer.disconnect();
          resolve(input);
        }
      });
      observer.observe(document.body, { childList: true, subtree: true });
    });
  }

  async function waitForEditClose() {
    return new Promise((resolve) => {
      const selectors = ['.popover-content-wrap', '.quick-edit-modal__input'];
      let wrapper = null;
      for (const sel of selectors) {
        wrapper = document.querySelector(sel);
        if (wrapper) break;
      }
      if (!wrapper) {
        resolve(true);
        return;
      }
      const observer = new MutationObserver(() => {
        let stillOpen = false;
        for (const sel of selectors) {
          if (document.querySelector(sel)) stillOpen = true;
        }
        if (!stillOpen) {
          observer.disconnect();
          resolve(true);
        }
      });
      observer.observe(document.body, { childList: true, subtree: true });
      setTimeout(() => {
        observer.disconnect();
        resolve(true);
      }, 8000);
    });
  }

  async function updateInlineField(row, column, value) {
    const editButton =
      row.querySelector(`td[class*="${column}"] button[data]`) ||
      row.querySelector(`td[class*="${column}"] button[column="${column}"]`);

    if (!editButton) {
      return { ok: false, reason: 'Edit button not found for ' + column };
    }

    editButton.click();
    await sleep(600);

    let input;
    try {
      input = await waitForInput(column, editButton);
    } catch (err) {
      return { ok: false, reason: err.message };
    }

    input.value = String(value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    focusInputEnd(input);
    await sleep(600);

    const submitBtn =
      document.querySelector('form[class*="inline-edit-"] button[type="submit"]') ||
      document.querySelector('form[class*="quick-edit-field"] [type="submit"]');

    if (!submitBtn) {
      return { ok: false, reason: 'Submit button not found' };
    }

    submitBtn.click();
    await waitForEditClose();
    await sleep(800);

    return { ok: true };
  }

  async function updatePriceForItem(itemNumber, newPrice) {
    if (!isGridReady()) {
      return { ok: false, reason: 'Active listings grid not ready' };
    }

    const row = findRowByItemNumber(itemNumber);
    if (!row) {
      return { ok: false, reason: 'Listing row not found for #' + itemNumber };
    }

    const formatted = parsePrice(newPrice).toFixed(2);
    const result = await updateInlineField(row, 'price', formatted);
    if (!result.ok) return result;

    row.style.backgroundColor = '#d4edda';
    return { ok: true, price: formatted };
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message?.type?.startsWith('competitor_repricer_')) return false;

    (async () => {
      switch (message.type) {
        case 'competitor_repricer_ping':
          sendResponse({ ok: true, ready: isGridReady() });
          break;

        case 'competitor_repricer_scan_page':
          sendResponse({
            items: scanCurrentPage(),
            hasNext: hasNextPage(),
            ready: isGridReady(),
          });
          break;

        case 'competitor_repricer_go_next_page':
          sendResponse(await goNextPage());
          break;

        case 'competitor_repricer_update_price':
          sendResponse(
            await updatePriceForItem(message.itemNumber, message.newPrice)
          );
          break;

        default:
          sendResponse({ ok: false, reason: 'Unknown message' });
      }
    })().catch((err) => {
      sendResponse({ ok: false, reason: err.message });
    });

    return true;
  });

  console.log('[CompetitorRepricer] active_listings.js ready');
})();
