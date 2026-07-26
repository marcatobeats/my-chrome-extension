/**
 * Scrape eBay purchase history page for sold counts (deep sold check).
 * Counts Quantity × rows inside the chosen day window — not just row count.
 */
(function () {
  const MONTHS = {
    jan: 0,
    january: 0,
    feb: 1,
    february: 1,
    mar: 2,
    march: 2,
    apr: 3,
    april: 3,
    may: 4,
    jun: 5,
    june: 5,
    jul: 6,
    july: 6,
    aug: 7,
    august: 7,
    sep: 8,
    sept: 8,
    september: 8,
    oct: 9,
    october: 9,
    nov: 10,
    november: 10,
    dec: 11,
    december: 11,
  };

  function parseSoldNumber(text) {
    const m = String(text || '').match(/(\d+(?:\.\d+)?)\s*([KMB])?/i);
    if (!m) return null;
    let n = parseFloat(m[1]);
    const unit = (m[2] || '').toUpperCase();
    if (unit === 'K') n *= 1000;
    else if (unit === 'M') n *= 1000000;
    else if (unit === 'B') n *= 1000000000;
    return Math.round(n);
  }

  function ymd(year, monthIndex, day) {
    if (!Number.isFinite(year) || !Number.isFinite(monthIndex) || !Number.isFinite(day)) return null;
    if (monthIndex < 0 || monthIndex > 11 || day < 1 || day > 31) return null;
    const d = new Date(year, monthIndex, day, 12, 0, 0, 0);
    if (d.getFullYear() !== year || d.getMonth() !== monthIndex || d.getDate() !== day) return null;
    return d;
  }

  function normalizeYear(raw) {
    const n = parseInt(raw, 10);
    if (!Number.isFinite(n)) return null;
    if (String(raw).length <= 2) return 2000 + n;
    return n;
  }

  function parseRowDate(text) {
    const t = String(text || '').trim();
    if (!t) return null;

    const now = new Date();
    const lower = t.toLowerCase();

    if (/\btoday\b/.test(lower)) return ymd(now.getFullYear(), now.getMonth(), now.getDate());
    if (/\byesterday\b/.test(lower)) {
      const y = new Date(now);
      y.setDate(y.getDate() - 1);
      return ymd(y.getFullYear(), y.getMonth(), y.getDate());
    }

    const rel = lower.match(/\b(\d+)\s+(minute|hour|day|week|month)s?\s+ago\b/);
    if (rel) {
      const n = parseInt(rel[1], 10);
      const unit = rel[2];
      const d = new Date(now);
      if (unit === 'minute') d.setMinutes(d.getMinutes() - n);
      else if (unit === 'hour') d.setHours(d.getHours() - n);
      else if (unit === 'day') d.setDate(d.getDate() - n);
      else if (unit === 'week') d.setDate(d.getDate() - n * 7);
      else if (unit === 'month') d.setMonth(d.getMonth() - n);
      return d;
    }

    // Mar-18-26 / Mar-18-2026
    let m = t.match(/\b([A-Za-z]{3,9})[-\s]+(\d{1,2})[-\s,]+(\d{2,4})\b/);
    if (m && MONTHS[m[1].toLowerCase()] != null) {
      const d = ymd(normalizeYear(m[3]), MONTHS[m[1].toLowerCase()], parseInt(m[2], 10));
      if (d) return d;
    }

    // 18-Mar-26 / 18 Mar 2026
    m = t.match(/\b(\d{1,2})[-\s]+([A-Za-z]{3,9})[-\s,]+(\d{2,4})\b/);
    if (m && MONTHS[m[2].toLowerCase()] != null) {
      const d = ymd(normalizeYear(m[3]), MONTHS[m[2].toLowerCase()], parseInt(m[1], 10));
      if (d) return d;
    }

    // Mar 18 (no year) — assume current year, roll back one year if still in the future
    m = t.match(/\b([A-Za-z]{3,9})[-\s]+(\d{1,2})(?!\s*\d)\b/);
    if (m && MONTHS[m[1].toLowerCase()] != null && !/\b\d{4}\b/.test(t)) {
      let year = now.getFullYear();
      let d = ymd(year, MONTHS[m[1].toLowerCase()], parseInt(m[2], 10));
      if (d && d.getTime() > now.getTime() + 86400000) {
        d = ymd(year - 1, MONTHS[m[1].toLowerCase()], parseInt(m[2], 10));
      }
      if (d) return d;
    }

    // 03/18/2026 or 18/03/2026
    m = t.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/);
    if (m) {
      const a = parseInt(m[1], 10);
      const b = parseInt(m[2], 10);
      const y = normalizeYear(m[3]);
      let d = ymd(y, a - 1, b);
      if (!d || a > 12) d = ymd(y, b - 1, a);
      if (d) return d;
    }

    // 2026-03-18
    m = t.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
    if (m) {
      const d = ymd(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10));
      if (d) return d;
    }

    return null;
  }

  function headerTotalSold() {
    const bodyText = document.body?.innerText || '';
    const patterns = [
      /(\d+(?:\.\d+)?\s*[KMB]?)\s+(?:items?\s+)?sold/i,
      /sold\s*[:\-]?\s*(\d+(?:\.\d+)?\s*[KMB]?)/i,
      /(\d+(?:\.\d+)?\s*[KMB]?)\s+sales?/i,
    ];
    for (const re of patterns) {
      const m = bodyText.match(re);
      if (m) {
        const n = parseSoldNumber(m[1]);
        if (n != null) return n;
      }
    }
    return null;
  }

  function looksLikeSaleRow(text) {
    const t = String(text || '').replace(/\s+/g, ' ').trim();
    if (!t || t.length < 6) return false;
    if (/user id|date of purchase|^quantity$|^price$/i.test(t) && t.length < 80) return false;
    if (/sign in|log in|captcha|cookie/i.test(t) && t.length < 60) return false;

    const hasPrice = /(?:US\s*)?\$\s*\d|\d+[.,]\d{2}|£\s*\d|€\s*\d/i.test(t);
    const hasBuyer = /\*{2,}|\banonymous\b|private/i.test(t);
    const hasDate =
      parseRowDate(t) != null ||
      /\btoday\b|\byesterday\b|\bago\b|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.test(t);
    const hasQty = /(?:qty|quantity)\s*[:#]?\s*\d+/i.test(t) || /\b\d{1,3}\b/.test(t);

    return (hasPrice || hasBuyer) && (hasDate || hasQty);
  }

  function collectRows() {
    const selectors = [
      'table.app-table tbody tr',
      '.app-table tbody tr',
      'table[class*="purchase"] tbody tr',
      '[class*="purchase-history"] tr',
      '[class*="purchaseHistory"] tr',
      '[class*="purchase-history"] li',
      '.app-table__row',
      '[data-testid*="purchase"] tr',
      'table tbody tr',
    ];

    for (const sel of selectors) {
      const rows = Array.from(document.querySelectorAll(sel)).filter((row) =>
        looksLikeSaleRow(row.textContent || '')
      );
      if (rows.length) return rows;
    }
    return [];
  }

  function dateFromRow(row, cells, hay) {
    const timeEl = row.querySelector && row.querySelector('time[datetime]');
    if (timeEl) {
      const attr = timeEl.getAttribute('datetime');
      if (attr) {
        const d = new Date(attr);
        if (!Number.isNaN(d.getTime())) return d;
      }
      const labeled = parseRowDate(timeEl.textContent || '');
      if (labeled) return labeled;
    }

    for (const c of cells) {
      const d = parseRowDate(c);
      if (d) return d;
    }
    return parseRowDate(hay);
  }

  function qtyFromRow(row, cells, hay) {
    const table = row.closest && row.closest('table');
    if (table) {
      const headers = Array.from(table.querySelectorAll('thead th, thead td, tr:first-child th')).map((el) =>
        (el.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase()
      );
      const qtyIdx = headers.findIndex((h) => /^(qty|quantity)$/.test(h) || /\bquantity\b/.test(h));
      if (qtyIdx >= 0) {
        const tds = row.querySelectorAll('td, th');
        if (tds[qtyIdx]) {
          const n = parseInt(String(tds[qtyIdx].textContent || '').trim(), 10);
          if (Number.isFinite(n) && n >= 1 && n <= 9999) return n;
        }
      }
      const dateIdx = headers.findIndex((h) => /date|purchase/i.test(h));
      for (let i = 0; i < cells.length; i++) {
        if (i === dateIdx) continue;
        if (/^\$/.test(cells[i]) || /us\s*\$/i.test(cells[i])) continue;
        if (/^\d{1,4}$/.test(cells[i])) {
          const n = parseInt(cells[i], 10);
          if (n >= 1 && n <= 99) return n;
        }
      }
    }

    const labeled = hay.match(/(?:qty|quantity)\s*[:#]?\s*(\d{1,5})/i);
    if (labeled) return Math.max(1, parseInt(labeled[1], 10));
    return 1;
  }

  function scrapePurchaseHistory(days) {
    const windowDays = Math.max(1, Number(days) || 30);
    const bodyText = document.body?.innerText || '';
    const emptyPage =
      /no purchases have been made|no purchase history|there (?:are|is) no (?:purchases|sales|transactions)|hasn['’]?t been purchased|has not been purchased|this listing has no|0 purchases/i.test(
        bodyText
      );

    if (emptyPage) {
      return {
        ok: true,
        empty: true,
        totalSold: 0,
        soldRecent: 0,
        soldRecentDays: windowDays,
        transactionCount: 0,
        datedRows: 0,
        undatedQty: 0,
        rowCount: 0,
        qtyTotal: 0,
      };
    }

    const cutoff = Date.now() - windowDays * 24 * 60 * 60 * 1000;
    const totalSold = headerTotalSold();
    const rows = collectRows();

    const seen = new Set();
    let soldRecent = 0;
    let transactionCount = 0;
    let qtyTotal = 0;
    let datedRows = 0;
    let undatedQty = 0;

    for (const row of rows) {
      const text = (row.textContent || '').replace(/\s+/g, ' ').trim();
      if (!text) continue;

      const cells = Array.from(row.querySelectorAll('td, th, [class*="cell"]'))
        .map((el) => (el.textContent || '').replace(/\s+/g, ' ').trim())
        .filter(Boolean);
      const hay = cells.length ? cells.join(' | ') : text;
      const qty = qtyFromRow(row, cells, hay);
      const d = dateFromRow(row, cells, hay);

      const key = (d ? d.toISOString().slice(0, 10) : 'nodate') + '|' + qty + '|' + hay.slice(0, 64);
      if (seen.has(key)) continue;
      seen.add(key);

      transactionCount += 1;
      qtyTotal += qty;

      if (!d) {
        undatedQty += qty;
        continue;
      }

      datedRows += 1;
      if (d.getTime() >= cutoff) soldRecent += qty;
    }

    let recent = soldRecent;
    if (datedRows === 0 && undatedQty > 0) recent = undatedQty;
    else if (datedRows > 0) recent = soldRecent + undatedQty;

    return {
      ok: true,
      empty: transactionCount === 0,
      totalSold: totalSold != null ? totalSold : qtyTotal || null,
      soldRecent: transactionCount ? recent : 0,
      soldRecentDays: windowDays,
      transactionCount,
      datedRows,
      undatedQty,
      rowCount: rows.length,
      qtyTotal,
    };
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.type === 'clone_scrape_purchase_history') {
      sendResponse(scrapePurchaseHistory(message.days));
      return false;
    }
  });

  console.log('[StoreCloner] sold_history.js ready');
})();
