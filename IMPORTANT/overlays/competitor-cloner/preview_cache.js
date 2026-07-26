/**
 * Product preview images for draft SKU widget — fetch in extension context (eBay CSP blocks hotlinks).
 */
const ClonePreviewCache = (function () {
  const cache = new Map();
  const MAX = 120;

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  async function urlToDataUrl(url) {
    const res = await fetch(url, {
      credentials: 'omit',
      cache: 'force-cache',
      headers: {
        Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    if (!blob.size) throw new Error('empty image');
    return blobToDataUrl(blob);
  }

  function extractAmazonImageUrl(html) {
    const text = String(html || '');
    const patterns = [
      /"landingImage":"([^"]+)"/,
      /"hiRes":"([^"]+\.jpg)"/i,
      /property="og:image"\s+content="([^"]+)"/i,
      /data-old-hires="([^"]+)"/i,
    ];
    for (const re of patterns) {
      const m = text.match(re);
      if (m?.[1]) {
        return m[1].replace(/\\u002F/g, '/').replace(/&amp;/g, '&');
      }
    }
    return '';
  }

  async function scrapeAmazonImage(asin) {
    const res = await fetch(`https://www.amazon.com/dp/${encodeURIComponent(asin)}`, {
      credentials: 'omit',
      cache: 'no-cache',
      headers: {
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    if (!res.ok) throw new Error(`amazon page ${res.status}`);
    const html = await res.text();
    const img = extractAmazonImageUrl(html);
    if (!img) throw new Error('no amazon image in page');
    return img;
  }

  function candidateUrls(asin, fallbackUrl) {
    const a = String(asin || '').trim().toUpperCase();
    const urls = [];
    if (a) {
      urls.push(`https://m.media-amazon.com/images/P/${a}.01._SL150_.jpg`);
      urls.push(`https://images-na.ssl-images-amazon.com/images/P/${a}.01._SL150_.jpg`);
      urls.push(
        `https://ws-na.amazon-adsystem.com/widgets/q?MarketPlace=US&ASIN=${a}&ServiceVersion=20070822&ID=AsinImage&WS=1&Format=_SL150_`
      );
    }
    const fb = String(fallbackUrl || '').trim();
    if (fb && !urls.includes(fb)) urls.push(fb);
    return urls;
  }

  async function getPreview({ asin, fallbackUrl }) {
    const a = String(asin || '').trim().toUpperCase();
    const key = a || String(fallbackUrl || '').trim();
    if (!key) return { ok: false, reason: 'no asin or fallback' };

    const hit = cache.get(key);
    if (hit?.dataUrl) return { ok: true, dataUrl: hit.dataUrl, cached: true };

    for (const url of candidateUrls(a, fallbackUrl)) {
      try {
        const dataUrl = await urlToDataUrl(url);
        cache.set(key, { dataUrl, at: Date.now() });
        if (cache.size > MAX) {
          const oldest = [...cache.entries()].sort((x, y) => x[1].at - y[1].at)[0]?.[0];
          if (oldest) cache.delete(oldest);
        }
        return { ok: true, dataUrl, source: url };
      } catch (_) {}
    }

    if (a) {
      try {
        const scraped = await scrapeAmazonImage(a);
        const dataUrl = await urlToDataUrl(scraped);
        cache.set(key, { dataUrl, at: Date.now() });
        return { ok: true, dataUrl, source: 'scrape' };
      } catch (_) {}
    }

    return { ok: false, reason: 'preview unavailable' };
  }

  return { getPreview };
})();
