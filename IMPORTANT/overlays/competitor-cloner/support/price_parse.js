/**
 * Competitor price parsing — single live BIN price for undercut.
 * Handles eBay variation ranges ("$18.87 to $23.39") and ignores
 * strikethrough / was prices.
 */
(function (root) {
  function moneyToNumber(s) {
    const n = parseFloat(String(s || '').replace(/,/g, '').replace(/[^\d.]/g, ''));
    return Number.isFinite(n) && n > 0 ? n : NaN;
  }

  /**
   * From raw text like "$18.87 to $23.39$20.97" → lowest live range price.
   * Prefer explicit "A to B" / "A – B" range (min). Else first $ amount.
   */
  function parseLivePrice(raw) {
    const text = String(raw || '').replace(/\u00a0/g, ' ');
    if (!text.trim()) return NaN;

    // Explicit sale: "Now $18.87" / "now: $18.87"
    const nowHit = text.match(/\bnow\b\s*:?\s*\$\s*([\d,]+(?:\.\d{1,2})?)/i);
    if (nowHit) {
      const n = moneyToNumber(nowHit[1]);
      if (Number.isFinite(n)) return n;
    }

    const range = text.match(
      /\$\s*([\d,]+(?:\.\d{1,2})?)\s*(?:to|–|—|-)\s*\$?\s*([\d,]+(?:\.\d{1,2})?)/i
    );
    if (range) {
      const a = moneyToNumber(range[1]);
      const b = moneyToNumber(range[2]);
      if (Number.isFinite(a) && Number.isFinite(b)) return Math.min(a, b);
      if (Number.isFinite(a)) return a;
      if (Number.isFinite(b)) return b;
    }

    const matches = [...text.matchAll(/\$\s*([\d,]+(?:\.\d{1,2})?)/g)];
    if (!matches.length) {
      return moneyToNumber(text);
    }
    // First $ is usually the live/low price; strikethrough often comes after
    return moneyToNumber(matches[0][1]);
  }

  /** DOM: drop strikethrough / was / break-even nodes, then parseLivePrice. */
  function parsePriceFromElement(el) {
    if (!el) return NaN;
    try {
      const probe = `${el.className || ''} ${el.id || ''} ${el.textContent || ''}`.toLowerCase();
      if (/break\s*-?\s*even|breakeven/.test(probe)) return NaN;

      const clone = el.cloneNode(true);
      clone
        .querySelectorAll(
          's, del, [class*="STRIKE"], [class*="strike"], [class*="strikethrough"], [class*="ORIGINAL"], [class*="was-price"], .ITALIC'
        )
        .forEach((n) => n.remove());
      // Remove "Was US $…" residual text nodes wrapped in spans
      clone.querySelectorAll('span, div').forEach((n) => {
        const t = (n.textContent || '').trim();
        if (/^was\b/i.test(t) || /break\s*-?\s*even/i.test(t)) n.remove();
      });
      const n = parseLivePrice(clone.textContent || '');
      if (Number.isFinite(n)) return n;
    } catch (_) {}
    return parseLivePrice(el.textContent || '');
  }

  function formatPrice(n) {
    if (!Number.isFinite(n) || n <= 0) return '';
    return (Math.round(n * 100) / 100).toFixed(2);
  }

  function undercut(raw, amount) {
    const n = typeof raw === 'number' ? raw : parseLivePrice(raw);
    const cut = Math.max(0.01, Number(amount) || 0.05);
    if (!Number.isFinite(n) || n <= 0) return '';
    return formatPrice(Math.max(0.99, n - cut));
  }

  root.EcomPriceParse = {
    parseLivePrice,
    parsePriceFromElement,
    formatPrice,
    undercut,
    moneyToNumber,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
