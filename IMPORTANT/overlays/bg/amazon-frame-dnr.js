/**
 * Strip X-Frame-Options / CSP so Amazon product pages can load in draft HUDs.
 */
(function () {
  const RULE_IDS = [9020, 9021, 9022];

  async function install() {
    if (!chrome.declarativeNetRequest?.updateDynamicRules) return;
    try {
      await chrome.declarativeNetRequest.updateDynamicRules({
        removeRuleIds: RULE_IDS,
        addRules: [
          {
            id: 9020,
            priority: 1,
            action: {
              type: 'modifyHeaders',
              responseHeaders: [
                { header: 'x-frame-options', operation: 'remove' },
                { header: 'frame-options', operation: 'remove' },
              ],
            },
            condition: {
              regexFilter: '^https://([^/]+\\.)?amazon\\.[a-z.]+/',
              resourceTypes: ['sub_frame'],
            },
          },
          {
            id: 9021,
            priority: 1,
            action: {
              type: 'modifyHeaders',
              responseHeaders: [{ header: 'content-security-policy', operation: 'remove' }],
            },
            condition: {
              regexFilter: '^https://([^/]+\\.)?amazon\\.[a-z.]+/',
              resourceTypes: ['sub_frame'],
            },
          },
          {
            id: 9022,
            priority: 1,
            action: {
              type: 'modifyHeaders',
              responseHeaders: [
                { header: 'content-security-policy-report-only', operation: 'remove' },
              ],
            },
            condition: {
              regexFilter: '^https://([^/]+\\.)?amazon\\.[a-z.]+/',
              resourceTypes: ['sub_frame'],
            },
          },
        ],
      });
      console.log('[AmazonFrame] iframe DNR rules installed');
    } catch (err) {
      console.warn('[AmazonFrame] iframe DNR rules failed', err);
    }
  }

  install();
})();
