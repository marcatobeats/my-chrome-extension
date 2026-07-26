(function () {
  function parseSoldText(text) {
    const m = String(text || '').match(/(\d+(?:\.\d+)?)\s*([KMB])?\s*sold/i);
    if (!m) return null;
    let n = parseFloat(m[1]);
    const unit = (m[2] || '').toUpperCase();
    if (unit === 'K') n *= 1000;
    else if (unit === 'M') n *= 1000000;
    else if (unit === 'B') n *= 1000000000;
    return Math.round(n);
  }

  function extractSoldCount(node) {
    const selectors = [
      '.s-item__quantity-sold',
      '.s-item__detail--secondary',
      '.s-card__subtitle',
      '[class*="quantity-sold"]',
      '[class*="sold-count"]',
    ];
    for (const sel of selectors) {
      const el = node.querySelector(sel);
      const n = parseSoldText(el?.textContent);
      if (n != null) return n;
    }
    return parseSoldText(node.textContent);
  }

  function getItemNodes() {
    const nodes = new Set();
    document
      .querySelectorAll(
        '#srp-river-results .s-item, .srp-results .s-item, .srp-results .su-card-container'
      )
      .forEach((n) => {
        nodes.add(n.parentElement?.classList?.contains('s-item') ? n.parentElement : n);
      });
    return Array.from(nodes);
  }

  function extractItems() {
    const items = [];
    const seen = new Set();

    for (const node of getItemNodes()) {
      try {
        const titleEl = node.querySelector('.s-item__title') || node.querySelector('.s-card__title');
        if (!titleEl) continue;
        // Work on a clone so we can strip eBay's badge spans ("New Listing",
        // screen-reader text) without touching the live page.
        const titleCopy = titleEl.cloneNode(true);
        titleCopy
          .querySelectorAll('.clipped, .LIGHT_HIGHLIGHT, [class*="s-item__title--tag"]')
          .forEach((el) => el.remove());
        titleCopy.querySelectorAll('span, b, em').forEach((el) => {
          if (/^\s*new\s+listing\s*!?\s*$/i.test(el.textContent || '')) el.remove();
        });
        let title = (titleCopy.textContent || '').trim();
        title = title.replace(/^\s*new\s+listing\s*!?\s*/i, '').trim();
        if (!title || title === 'Shop on eBay') continue;

        const link =
          node.querySelector('a.s-item__link') ||
          node.querySelector('a[href*="/itm/"]') ||
          node.querySelector('a');
        const href = link?.href || '';
        const match = href.match(/\/itm\/(\d+)/);
        if (!match) continue;

        const itemNumber = match[1];
        if (seen.has(itemNumber)) continue;
        seen.add(itemNumber);

        const imgEl = node.querySelector('.s-item__image-wrapper img, .image-treatment img, img');
        const priceEl = node.querySelector('.s-item__price, .s-card__price');
        let price = (priceEl?.textContent || '').trim();
        if (globalThis.EcomPriceParse?.parsePriceFromElement) {
          const n = globalThis.EcomPriceParse.parsePriceFromElement(priceEl);
          if (Number.isFinite(n)) price = globalThis.EcomPriceParse.formatPrice(n);
        }

        items.push({
          itemNumber,
          title,
          image: imgEl?.src || imgEl?.getAttribute('data-src') || '',
          price,
          totalSold: extractSoldCount(node),
        });
      } catch (err) {
        console.log('[StoreCloner] skip item', err);
      }
    }

    return items;
  }

  function isNextPageAvailable() {
    const next = document.querySelector('.pagination__next, a.pagination__next');
    if (!next) return false;
    return next.getAttribute('aria-disabled') !== 'true';
  }

  function getNextPageUrl() {
    if (!isNextPageAvailable()) return null;

    const nextEl =
      document.querySelector('a.pagination__next[href]') ||
      document.querySelector('.pagination__next[href]') ||
      document.querySelector('.pagination__next a[href]') ||
      document.querySelector('a[rel="next"][href]');

    if (nextEl) {
      const href = nextEl.href || nextEl.getAttribute('href');
      if (href) {
        try {
          return new URL(href, location.origin).href;
        } catch (_) {}
      }
    }

    try {
      const url = new URL(location.href);
      const currentPage = parseInt(url.searchParams.get('_pgn') || '1', 10);
      url.searchParams.set('_pgn', String(currentPage + 1));
      return url.href;
    } catch (_) {
      return null;
    }
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.type === 'scan_seller_search_items') {
      sendResponse({
        items: extractItems(),
        nextPageUrl: getNextPageUrl(),
      });
      return false;
    }
  });

  console.log('[StoreCloner] search_scan.js ready');
})();
