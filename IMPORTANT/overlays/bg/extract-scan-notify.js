/**
 * Chrome notification when competitor extract scan finishes.
 */
(function () {
  'use strict';

  function money(n) {
    if (n == null || !isFinite(n) || n <= 0) return '';
    return '$' + Number(n).toFixed(2);
  }

  function count(n) {
    return String(n || 0).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  try {
    chrome.runtime.onMessage.addListener(function (msg, _sender, sendResponse) {
      if (!msg || msg.type !== 'overlay-extract-scan-done') return false;

      var seller = String(msg.seller || 'Seller').trim() || 'Seller';
      var listings = count(msg.listings);
      var avg = money(msg.avgPrice);
      var body =
        listings +
        ' listings analyzed' +
        (avg ? ' · avg ' + avg : '');

      try {
        chrome.notifications.create(
          'overlay-extract-scan-' + Date.now(),
          {
            type: 'basic',
            iconUrl: 'b448f4c4/2a61c3e3.png',
            title: 'Scan complete — ' + seller,
            message: body,
            priority: 2,
          },
          function () {
            void chrome.runtime.lastError;
          }
        );
      } catch (err) { /* ignore */ }

      if (sendResponse) sendResponse({ ok: true });
      return false;
    });
  } catch (err) { /* ignore */ }
})();
