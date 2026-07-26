/**
 * Allow eBay pages to load inside Competitor Cloner preview iframes.
 */
(function () {
  const RULE_IDS = [9010, 9011, 9012];

  async function install() {
    if (!chrome.declarativeNetRequest?.updateDynamicRules) return;
    try {
      await chrome.declarativeNetRequest.updateDynamicRules({
        removeRuleIds: RULE_IDS,
        addRules: [
          {
            id: 9010,
            priority: 1,
            action: {
              type: 'modifyHeaders',
              responseHeaders: [
                { header: 'x-frame-options', operation: 'remove' },
                { header: 'frame-options', operation: 'remove' },
              ],
            },
            condition: {
              regexFilter: '^https://([^/]+\\.)?ebay\\.[a-z.]+/',
              resourceTypes: ['sub_frame'],
            },
          },
          {
            id: 9011,
            priority: 1,
            action: {
              type: 'modifyHeaders',
              responseHeaders: [{ header: 'content-security-policy', operation: 'remove' }],
            },
            condition: {
              regexFilter: '^https://([^/]+\\.)?ebay\\.[a-z.]+/',
              resourceTypes: ['sub_frame'],
            },
          },
          {
            id: 9012,
            priority: 1,
            action: {
              type: 'modifyHeaders',
              responseHeaders: [
                { header: 'content-security-policy-report-only', operation: 'remove' },
              ],
            },
            condition: {
              regexFilter: '^https://([^/]+\\.)?ebay\\.[a-z.]+/',
              resourceTypes: ['sub_frame'],
            },
          },
        ],
      });
      console.log('[StorePreview] iframe DNR rules installed');
    } catch (err) {
      console.warn('[StorePreview] iframe DNR rules failed', err);
    }
  }

  install();
})();
