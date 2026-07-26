/**
 * Parse competitor store URLs / usernames into store + scan URLs.
 */
(function (global) {
  function ebayDomainFromUrl(urlStr) {
    try {
      const m = new URL(urlStr).hostname.match(/ebay\.([a-z.]+)$/i);
      return m ? m[1] : 'com';
    } catch (_) {
      return 'com';
    }
  }

  function buildSearchUrl(username, domain) {
    const u = encodeURIComponent(String(username || '').trim());
    const d = domain || 'com';
    return (
      `https://www.ebay.${d}/sch/i.html?_dkr=1&iconV2Request=true&_blrs=recall_filtering` +
      `&_ssn=${u}&store_name=${u}&_oac=1&_nkw=&LH_Sold=1`
    );
  }

  function buildUserUrl(username, domain) {
    const u = encodeURIComponent(String(username || '').trim());
    const d = domain || 'com';
    return `https://www.ebay.${d}/usr/${u}`;
  }

  function buildStoreUrl(username, domain) {
    const u = encodeURIComponent(String(username || '').trim());
    const d = domain || 'com';
    return `https://www.ebay.${d}/str/${u}`;
  }

  function resolve(raw, domainHint) {
    const input = String(raw || '').trim();
    if (!input) return null;

    let username = '';
    let domain = domainHint || 'com';
    let scanUrl = '';

    if (/^https?:\/\//i.test(input)) {
      try {
        const u = new URL(input);
        domain = ebayDomainFromUrl(input);
        const str = u.pathname.match(/\/str\/([^/?#]+)/i);
        if (str) username = decodeURIComponent(str[1]);
        const ssn = u.searchParams.get('_ssn') || u.searchParams.get('store_name');
        if (ssn) username = username || String(ssn).trim();
        if (/\/sch\//i.test(u.pathname)) scanUrl = u.href;
      } catch (_) {
        return null;
      }
    } else {
      username = input.replace(/^@/, '').trim();
    }

    if (!username) return null;

    return {
      username,
      domain,
      storeUrl: buildStoreUrl(username, domain),
      userUrl: buildUserUrl(username, domain),
      scanUrl: scanUrl || buildSearchUrl(username, domain),
      previewUrl: scanUrl || buildSearchUrl(username, domain),
      displayName: username,
    };
  }

  global.CloneStoreIdentity = { resolve, buildSearchUrl, buildStoreUrl, buildUserUrl };
})(typeof window !== 'undefined' ? window : globalThis);
