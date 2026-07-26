/**
 * Tracker / Auto Order SKU format: Custom label = btoa(Amazon ASIN).
 * Shared by content scripts (globalThis) and background (importScripts).
 *
 * Sources match EcomSniper magnifier / EbayRelist (507aeccd.js):
 * 1) Visible Custom Label / value text ending with == (or =)
 * 2) description data-label
 * 3) Amazon /dp/ link in description
 * 4) Item specifics Custom Label / ASIN
 */
(function (root) {
  const ASIN_RE = /^[A-Z0-9]{10}$/i;

  function normalizeAsin(val) {
    const t = String(val || '').trim().toUpperCase();
    return ASIN_RE.test(t) ? t : '';
  }

  function decodeAsin(sku) {
    const t = String(sku || '').trim();
    if (!t) return '';
    const direct = normalizeAsin(t);
    if (direct) return direct;
    try {
      return normalizeAsin(atob(t));
    } catch (_) {
      return '';
    }
  }

  function encodeSku(asin) {
    const a = normalizeAsin(asin);
    return a ? btoa(a) : '';
  }

  function isTrackerSku(val) {
    const t = String(val || '').trim();
    if (!t || t === '[object Object]' || /^\[object/i.test(t)) return false;
    if (/^\d{10,}$/.test(t)) return false;
    return !!decodeAsin(t);
  }

  /** Canonical btoa(ASIN) — never pass through ambiguous encoded strings. */
  function canonicalFromEncoded(encoded) {
    const asin = decodeAsin(encoded);
    if (!asin) return { ok: false };
    return { ok: true, asin, sku: encodeSku(asin) };
  }

  function extractAsinFromText(text) {
    const hay = String(text || '');
    const patterns = [
      /amazon\.[a-z.]+\/(?:gp\/product|dp|product)\/([A-Z0-9]{10})/gi,
      /amzn\.[a-z.]+\/[A-Za-z0-9]+\/dp\/([A-Z0-9]{10})/gi,
      /\/dp\/([A-Z0-9]{10})/gi,
      /asin["'\s:=]+([A-Z0-9]{10})/gi,
    ];
    for (const re of patterns) {
      let m;
      while ((m = re.exec(hay))) {
        const asin = normalizeAsin(m[1]);
        if (asin) return asin;
      }
    }
    return '';
  }

  /** All data-label values — description often embeds Tracker SKU here (EcomSniper .footerss). */
  function extractDataLabelSku(html) {
    const hay = String(html || '');
    const re = /data-label\s*=\s*["']([A-Za-z0-9+/=]{8,80})["']/gi;
    let m;
    while ((m = re.exec(hay))) {
      const canon = canonicalFromEncoded(m[1].trim());
      if (canon.ok) return canon.sku;
    }
    return '';
  }

  /**
   * EcomSniper `_a70343d07`: scan value cells for text ending with ==,
   * or the Custom Label row value.
   */
  function findEncodedSkuInDocument(doc) {
    const root = doc || (typeof document !== 'undefined' ? document : null);
    if (!root?.querySelectorAll) return '';

    const valueNodes = root.querySelectorAll(
      '.ux-labels-values__values-content, .ux-labels-values__values, [data-testid="ux-labels-values"] dd'
    );
    for (const node of valueNodes) {
      const text = (node.innerText || node.textContent || '').trim();
      if (!text) continue;
      if (text.endsWith('==') || (text.endsWith('=') && text.length >= 12 && !/\s/.test(text))) {
        const canon = canonicalFromEncoded(text);
        if (canon.ok) return canon.sku;
      }
    }

    const rows = root.querySelectorAll(
      '.ux-layout-section__row, .ux-layout-section-evo__col, .ux-labels-values, [data-testid="ux-labels-values"]'
    );
    for (const row of rows) {
      const label = (
        row.querySelector('.ux-labels-values__labels-content, .ux-labels-values__labels, dt')
          ?.innerText ||
        row.innerText ||
        ''
      )
        .toLowerCase()
        .trim();
      if (!label.includes('custom label') && label !== 'sku') continue;
      const valEl = row.querySelector(
        '.ux-labels-values__values-content, .ux-labels-values__values, dd'
      );
      const val = (valEl?.innerText || valEl?.textContent || '').trim();
      if (!val) continue;
      const canon = canonicalFromEncoded(val);
      if (canon.ok) return canon.sku;
    }

    return '';
  }

  function extractUpcFromText(text) {
    const hay = String(text || '');
    const labeled =
      hay.match(/(?:UPC|EAN|GTIN)\s*[:#]?\s*([0-9]{8,14})/i) ||
      hay.match(/"upc"\s*:\s*"([0-9]{8,14})"/i);
    if (labeled?.[1]) return labeled[1].replace(/\D/g, '');
    return '';
  }

  function resultFromAsin(asin, source) {
    const a = normalizeAsin(asin);
    if (!a) return { ok: false };
    return { ok: true, asin: a, sku: encodeSku(a), source };
  }

  function tryEncoded(encoded, source) {
    const canon = canonicalFromEncoded(encoded);
    if (!canon.ok) return null;
    return { ok: true, asin: canon.asin, sku: canon.sku, source };
  }

  /**
   * Strict priority — matches EcomSniper “Look up this SKU” / magnifier sources.
   */
  function resolveFromHints(hints) {
    const h = hints || {};

    const tries = [
      [h.domSku, 'dom_base64'],
      [h.pageJsonSku, 'page_json'],
      [h.specSku, 'item_specifics'],
      [h.encodedSku, 'encoded'],
    ];

    for (const [enc, source] of tries) {
      const hit = tryEncoded(enc, source);
      if (hit) return hit;
    }

    const descSku = extractDataLabelSku(h.descriptionHtml);
    if (descSku) {
      const hit = tryEncoded(descSku, 'description_data_label');
      if (hit) return hit;
    }

    const descAsin = extractAsinFromText(h.descriptionHtml);
    if (descAsin) return resultFromAsin(descAsin, 'amazon_link');

    if (Array.isArray(h.itemSpecifics)) {
      for (const row of h.itemSpecifics) {
        const label = String(row.label || row.name || '').toLowerCase();
        const val = String(row.value || row.val || '').trim();
        if (!label.includes('custom label') && label !== 'sku' && !label.includes('asin')) continue;
        if (label.includes('asin')) {
          const asin = normalizeAsin(val) || decodeAsin(val);
          if (asin) return resultFromAsin(asin, 'spec_asin');
        }
        const hit = tryEncoded(val, 'spec_custom_label');
        if (hit) return hit;
      }
    }

    const upc =
      h.upc || extractUpcFromText(h.specsText) || extractUpcFromText(h.descriptionHtml);
    if (upc) return { ok: false, needsUpcLookup: true, upc, source: 'upc_pending' };

    return { ok: false, source: 'none' };
  }

  const api = {
    normalizeAsin,
    isTrackerSku,
    decodeAsin,
    encodeSku,
    canonicalFromEncoded,
    extractAsinFromText,
    extractDataLabelSku,
    findEncodedSkuInDocument,
    extractUpcFromText,
    resolveFromHints,
    resultFromAsin,
  };

  root.EcomTrackerSku = api;
})(typeof globalThis !== 'undefined' ? globalThis : self);
