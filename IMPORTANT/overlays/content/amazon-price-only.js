/**
 * When Amazon is loaded as ?ecomPriceOnly=1 (draft HUD iframe),
 * strip the page down to just the live price block.
 */
(function () {
  'use strict';

  if (!/[?&]ecomPriceOnly=1(?:&|$)/.test(location.search)) return;
  if (globalThis.__ecomAmazonPriceOnly) return;
  globalThis.__ecomAmazonPriceOnly = true;

  function pickPriceRoot() {
    return (
      document.querySelector('#corePrice_feature_div') ||
      document.querySelector('#corePriceDisplay_desktop_feature_div') ||
      document.querySelector('#apex_desktop') ||
      document.querySelector('#apex_desktop_newAccordionRow') ||
      document.querySelector('.a-price') ||
      document.querySelector('#price') ||
      null
    );
  }

  function apply() {
    const priceRoot = pickPriceRoot();
    const offscreen =
      priceRoot?.querySelector?.('.a-offscreen') ||
      document.querySelector('#corePrice_feature_div .a-price .a-offscreen') ||
      document.querySelector('.a-price .a-offscreen');
    const priceText = (offscreen?.textContent || priceRoot?.textContent || '')
      .replace(/\s+/g, ' ')
      .trim();

    // Nuke page chrome
    document.documentElement.style.background = '#fff';
    document.body.innerHTML = '';
    document.body.style.cssText =
      'margin:0;padding:12px 16px;font:700 28px/1.2 system-ui,sans-serif;color:#111;background:#fff;';

    const wrap = document.createElement('div');
    wrap.style.cssText = 'display:flex;flex-direction:column;gap:4px;';

    const label = document.createElement('div');
    label.textContent = 'Amazon';
    label.style.cssText = 'font:600 11px/1 system-ui,sans-serif;color:#888;';

    const price = document.createElement('div');
    price.textContent = priceText || 'Price unavailable';
    price.style.cssText = 'font:700 32px/1.1 system-ui,sans-serif;color:#b12704;';

    wrap.appendChild(label);
    wrap.appendChild(price);
    document.body.appendChild(wrap);

    // Hide leftover fixed UI Amazon may inject
    const style = document.createElement('style');
    style.textContent =
      'header,nav,footer,#nav-main,#nav-belt,#navbar,#rhf,#gw-card-layout-top,' +
      '#desktop-banner,#navbar-main,#a-page > *:not(body){display:none!important;}' +
      'body{overflow:hidden!important;}';
    document.documentElement.appendChild(style);
  }

  function run() {
    try {
      apply();
    } catch (_) {}
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(run, 200));
  } else {
    setTimeout(run, 200);
  }
  // Amazon often hydrates price late
  setTimeout(run, 1200);
  setTimeout(run, 2500);
})();
