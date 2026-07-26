/**
 * Detects when a Store Cloner draft is published and links your eBay item # to the registry.
 */
(function () {
  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  function extractItemNumberFromUrl(url) {
    const href = String(url || location.href);
    let m = href.match(/\/itm\/(?:[^/?#]+\/)?(\d{6,})/i);
    if (m) return m[1];
    m = href.match(/[?&](?:itemId|item)=(\d{6,})/i);
    if (m) return m[1];
    m = href.match(/[?&]listingId=(\d{6,})/i);
    if (m) return m[1];
    return null;
  }

  function extractItemNumberFromDom() {
    const anchors = document.querySelectorAll('a[href*="/itm/"]');
    for (const a of anchors) {
      const id = extractItemNumberFromUrl(a.href);
      if (id) return id;
    }

    const bodyText = document.body?.innerText || '';
    const patterns = [
      /item\s*(?:number|#)\s*:?\s*(\d{6,})/i,
      /listing\s*(?:number|#)\s*:?\s*(\d{6,})/i,
      /(\d{12})\b/,
    ];
    for (const re of patterns) {
      const m = bodyText.match(re);
      if (m) return m[1];
    }
    return null;
  }

  function extractTitleFromDom() {
    const h = document.querySelector('h1, h2, [class*="success"]');
    return (h?.textContent || document.title || '').trim();
  }

  async function tryLinkPublish(tabId) {
    const fromUrl = extractItemNumberFromUrl(location.href);
    const fromDom = fromUrl || extractItemNumberFromDom();
    if (!fromDom) return;

    const result = await chrome.runtime.sendMessage({
      type: 'clone_suite_link_publish',
      tabId,
      ourItemNumber: fromDom,
      title: extractTitleFromDom(),
      url: location.href,
    });

    if (result?.ok) {
      console.log(
        '[CloneSuite] Linked publish:',
        result.sourceItemNumber,
        '→',
        result.ourItemNumber
      );
      document.title = `✓ Linked #${result.ourItemNumber} (source ${result.sourceItemNumber})`;
    }
  }

  async function run() {
    await sleep(1500);
    for (let i = 0; i < 8; i++) {
      const id = extractItemNumberFromUrl(location.href) || extractItemNumberFromDom();
      if (id) {
        await tryLinkPublish(null);
        return;
      }
      await sleep(1000);
    }
  }

  if (/ebay\.[a-z.]+\/sl\/success/i.test(location.href)) {
    run().catch((err) => console.error('[CloneSuite] publish_watcher', err));
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.type === 'clone_suite_check_publish_page') {
      const id = extractItemNumberFromUrl(location.href) || extractItemNumberFromDom();
      sendResponse({ itemNumber: id, url: location.href });
      return false;
    }
    return false;
  });

  console.log('[CloneSuite] publish_watcher ready');
})();
