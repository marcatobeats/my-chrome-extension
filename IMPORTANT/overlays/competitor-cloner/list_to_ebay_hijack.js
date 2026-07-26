/**
 * Hijack EcomSniper green "List To Ebay" → our Competitor Cloner pipeline.
 * Works on /itm/ pages AND seller search results (sch/i.html).
 *
 * On search pages the vendor button often sits outside the .s-item card, so we
 * resolve the nearest result card (or stamped data-ecom-item-id), then open that
 * listing and run the normal scrape → draft pipeline.
 */
(function () {
  'use strict';

  if (window.__ecomListToEbayHijack) return;
  window.__ecomListToEbayHijack = true;

  let busy = false;

  const CARD_SEL =
    '#srp-river-results .s-item, .srp-results .s-item, .srp-results .su-card-container, li.s-item, .s-card, .su-card-container';

  function isItemPage() {
    return /\/itm\//i.test(location.pathname);
  }

  function isListToEbayControl(el) {
    if (!el || el.nodeType !== 1) return false;
    const node = el.closest
      ? el.closest(
          'button, a, [role="button"], .ux-call-to-action, .custom-button, .list-button, .button-list'
        )
      : el;
    if (!node) return false;

    const cls = `${node.className || ''} ${node.id || ''}`.toLowerCase();
    if (/\blist-button\b|\bbutton-list\b|\bcustom-button\b/.test(cls)) {
      const t = (node.innerText || node.textContent || '').trim().toLowerCase();
      if (/list|listing/.test(t)) return true;
    }

    const text = `${node.innerText || ''} ${node.textContent || ''} ${node.getAttribute?.('aria-label') || ''} ${node.title || ''}`
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
    return (
      /list\s*to\s*ebay/i.test(text) ||
      /list\s*to\s*e\s*bay/i.test(text) ||
      /^listing(\.{1,3}|\u2026)?$/i.test(text)
    );
  }

  function parseItemFromHref(href) {
    const m = String(href || '').match(/\/itm\/(\d{9,15})/);
    return m ? m[1] : '';
  }

  function ctxFromCard(card) {
    if (!card) return null;
    const text = card.innerText || card.textContent || '';
    const html = card.innerHTML || '';

    let itemNumber = '';
    const labeled = text.match(/Item:\s*(\d{9,15})/i);
    if (labeled) itemNumber = labeled[1];

    const link =
      card.querySelector('a.s-item__link') ||
      card.querySelector('a[href*="/itm/"]') ||
      card.querySelector('a[href*="itm="]');

    if (!itemNumber) itemNumber = parseItemFromHref(link?.href);
    if (!itemNumber) {
      const fromHtml = html.match(/\/itm\/(\d{9,15})/);
      if (fromHtml) itemNumber = fromHtml[1];
    }
    if (!itemNumber) {
      const dataId =
        card.getAttribute('data-listingid') ||
        card.getAttribute('data-listing-id') ||
        card.getAttribute('data-itemid') ||
        card.getAttribute('data-item-id') ||
        card.id?.match(/(\d{9,15})/)?.[1];
      if (dataId && /^\d{9,15}$/.test(dataId)) itemNumber = dataId;
    }
    if (!itemNumber) return null;

    const priceEl =
      card.querySelector('.s-item__price') ||
      card.querySelector('.s-card__price') ||
      card.querySelector('[class*="s-item__price"]');
    let price = '';
    // Never use vendor "Break-even price" overlays near the List button
    const breakEven = /break\s*-?\s*even/i.test(priceEl?.textContent || '');
    if (!breakEven && priceEl) {
      if (globalThis.EcomPriceParse?.parsePriceFromElement) {
        const n = globalThis.EcomPriceParse.parsePriceFromElement(priceEl);
        price = Number.isFinite(n) ? globalThis.EcomPriceParse.formatPrice(n) : '';
      } else {
        const priceText = (priceEl.textContent || '').match(/\$\s*([\d,]+(?:\.\d{2})?)/);
        price = priceText ? priceText[1].replace(/,/g, '') : '';
      }
    }
    const titleEl =
      card.querySelector('.s-item__title, .s-card__title') ||
      link;
    const img = card.querySelector('.s-item__image-wrapper img, .image-treatment img, img');

    return {
      itemNumber,
      itemUrl: (link?.href || '').split('?')[0] || `https://www.ebay.com/itm/${itemNumber}`,
      price,
      title: (titleEl?.textContent || '')
        .replace(/^\s*new\s+listing\s*!?\s*/i, '')
        .trim(),
      image: img?.src || img?.getAttribute?.('data-src') || '',
    };
  }

  function findNearestCard(el) {
    const direct = el.closest?.(CARD_SEL);
    if (direct) return direct;

    // Vendor UI is often a sibling overlay — walk up and check each ancestor's children
    let node = el;
    for (let depth = 0; depth < 20 && node; depth++) {
      const card = node.querySelector?.(CARD_SEL);
      if (card && ctxFromCard(card)) return card;

      if (node.parentElement) {
        for (const sib of node.parentElement.children) {
          if (sib === node) continue;
          if (sib.matches?.(CARD_SEL) && ctxFromCard(sib)) return sib;
          const nested = sib.querySelector?.(CARD_SEL);
          if (nested && ctxFromCard(nested)) return nested;
          // Sibling panel may only have Item: text + button, with link in neighbor card
          const labeled = (sib.innerText || '').match(/Item:\s*(\d{9,15})/i);
          if (labeled) {
            const byId = findCardByItemNumber(labeled[1]);
            if (byId) return byId;
          }
        }
      }
      node = node.parentElement;
    }

    // Geometric: same vertical band as the button (list/gallery row)
    const btn = el.closest?.('button, a, [role="button"], .custom-button, .list-button') || el;
    const br = btn.getBoundingClientRect?.();
    if (!br || (!br.width && !br.height)) return null;

    let best = null;
    let bestScore = Infinity;
    document.querySelectorAll(CARD_SEL).forEach((card) => {
      const cr = card.getBoundingClientRect();
      if (cr.height < 20 || cr.width < 40) return;
      const vOverlap = Math.min(br.bottom, cr.bottom) - Math.max(br.top, cr.top);
      if (vOverlap < 8) return;
      const cx = (cr.left + cr.right) / 2;
      const cy = (cr.top + cr.bottom) / 2;
      const bx = (br.left + br.right) / 2;
      const by = (br.top + br.bottom) / 2;
      const dist = Math.hypot(cx - bx, cy - by);
      // Prefer card to the left of / containing the button
      const leftBias = cr.right <= br.left + 40 ? -80 : 0;
      const score = dist + leftBias - vOverlap;
      if (score < bestScore && ctxFromCard(card)) {
        bestScore = score;
        best = card;
      }
    });
    return best;
  }

  function findCardByItemNumber(itemNumber) {
    const id = String(itemNumber || '');
    if (!id) return null;
    for (const card of document.querySelectorAll(CARD_SEL)) {
      const ctx = ctxFromCard(card);
      if (ctx?.itemNumber === id) return card;
      if ((card.innerHTML || '').includes(`/itm/${id}`)) return card;
    }
    // Fallback: any /itm/ link on the page for this id
    const link = document.querySelector(`a[href*="/itm/${id}"]`);
    return link?.closest?.(CARD_SEL) || null;
  }

  function findItemContext(el) {
    const btn =
      el?.closest?.('button, a, [role="button"], .custom-button, .list-button, .button-list') || el;

    // Stamped when we wire the button
    const stamped = btn?.getAttribute?.('data-ecom-item-id') || btn?.dataset?.ecomItemId;
    if (stamped && /^\d{9,15}$/.test(stamped)) {
      const card = findCardByItemNumber(stamped);
      const fromCard = ctxFromCard(card);
      if (fromCard) return fromCard;
      return {
        itemNumber: stamped,
        itemUrl: `https://www.ebay.com/itm/${stamped}`,
        price: '',
        title: '',
        image: '',
      };
    }

    // data-* on button / parents (vendor sometimes stores it)
    let probe = btn;
    for (let i = 0; i < 10 && probe; i++) {
      for (const attr of [
        'data-item-id',
        'data-itemid',
        'data-listing-id',
        'data-listingid',
        'data-id',
        'data-epid',
      ]) {
        const v = probe.getAttribute?.(attr);
        if (v && /^\d{9,15}$/.test(v)) {
          const card = findCardByItemNumber(v);
          return ctxFromCard(card) || {
            itemNumber: v,
            itemUrl: `https://www.ebay.com/itm/${v}`,
            price: '',
            title: '',
            image: '',
          };
        }
      }
      const labeled = (probe.innerText || '').match(/Item:\s*(\d{9,15})/i);
      if (labeled) {
        const card = findCardByItemNumber(labeled[1]);
        return (
          ctxFromCard(card) || {
            itemNumber: labeled[1],
            itemUrl: `https://www.ebay.com/itm/${labeled[1]}`,
            price: '',
            title: '',
            image: '',
          }
        );
      }
      probe = probe.parentElement;
    }

    const card = findNearestCard(btn);
    return ctxFromCard(card);
  }

  function toast(msg, kind) {
    let el = document.getElementById('ecom-clone-list-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'ecom-clone-list-toast';
      el.style.cssText =
        'position:fixed;z-index:2147483647;left:50%;bottom:24px;transform:translateX(-50%);' +
        'max-width:min(520px,92vw);padding:12px 16px;border-radius:10px;font:600 13px/1.4 system-ui,sans-serif;' +
        'box-shadow:0 8px 28px rgba(0,0,0,.18);color:#fff;';
      document.documentElement.appendChild(el);
    }
    el.style.background = kind === 'error' ? '#b91c1c' : kind === 'ok' ? '#15803d' : '#4f46e5';
    el.textContent = msg;
    el.hidden = false;
  }

  function bgMessage(payload) {
    return new Promise((resolve) => {
      let runtime;
      try {
        runtime = globalThis.chrome?.runtime || (typeof chrome !== 'undefined' ? chrome.runtime : null);
      } catch (_) {
        runtime = null;
      }
      if (!runtime || typeof runtime.sendMessage !== 'function') {
        resolve({
          ok: false,
          error: 'Extension disconnected — reload this eBay tab (chrome://extensions → Reload)',
        });
        return;
      }
      try {
        runtime.sendMessage(payload, (res) => {
          const err = runtime.lastError;
          if (err) {
            resolve({ ok: false, error: err.message });
          } else {
            resolve(res || { ok: false });
          }
        });
      } catch (err) {
        resolve({
          ok: false,
          error: err.message || 'Extension messaging failed — reload this eBay tab',
        });
      }
    });
  }

  function markButton(btn, label) {
    try {
      const target =
        btn.closest?.('button, a, .custom-button, .list-button, .button-list') || btn;
      if (!target) return;
      const textEl =
        target.querySelector?.('.ux-call-to-action__text, span') || target;
      if (textEl && (textEl === target || /list|listing/i.test(textEl.textContent || ''))) {
        textEl.textContent = label;
      } else {
        target.setAttribute('data-ecom-label', label);
      }
      target.style.opacity = /listing/i.test(label) ? '0.7' : '';
      if (/listed/i.test(label)) target.style.background = '#15803d';
    } catch (_) {}
  }

  async function runCloneFromItemPage() {
    toast('Competitor Cloner — scraping listing…');
    const scrapeRes = await bgMessage({ type: 'clone_suite_scrape_active_item' });
    if (!scrapeRes?.ok || !scrapeRes.data) {
      throw new Error(scrapeRes?.error || 'Scrape failed');
    }

    toast('Competitor Cloner — opening draft and filling…');
    const listRes = await bgMessage({
      type: 'clone_suite_manual_list',
      data: scrapeRes.data,
      itemNumber: scrapeRes.data.itemNumber,
    });
    if (!listRes?.ok) throw new Error(listRes?.error || listRes?.reason || 'Clone failed');
    return listRes;
  }

  /** Search card: open /itm/ first, scrape, then draft (same as batch clone). */
  async function runCloneFromSearchCard(ctx) {
    toast(`Competitor Cloner — opening listing #${ctx.itemNumber}…`);
    const listRes = await bgMessage({
      type: 'clone_suite_manual_list_by_item',
      itemNumber: ctx.itemNumber,
      itemUrl: ctx.itemUrl,
      title: ctx.title,
      price: ctx.price,
      image: ctx.image,
    });
    if (!listRes?.ok) throw new Error(listRes?.error || listRes?.reason || 'Clone failed');
    return listRes;
  }

  async function runClone(evTarget) {
    if (busy) return;
    busy = true;
    const btn =
      evTarget?.closest?.(
        'button, a, .custom-button, .list-button, .button-list, .ux-call-to-action'
      ) || evTarget;
    markButton(btn, 'Listing…');
    try {
      if (isItemPage()) {
        await runCloneFromItemPage();
      } else {
        const ctx = findItemContext(evTarget);
        if (!ctx?.itemNumber) {
          throw new Error('Could not find item number on this result card');
        }
        await runCloneFromSearchCard(ctx);
      }
      markButton(btn, 'Listed');
      toast('Competitor Cloner — listing filled', 'ok');
      setTimeout(() => {
        const el = document.getElementById('ecom-clone-list-toast');
        if (el) el.hidden = true;
      }, 4000);
    } catch (err) {
      markButton(btn, 'List To Ebay');
      toast(String(err.message || err), 'error');
    } finally {
      busy = false;
    }
  }

  function killEvent(ev) {
    try {
      ev.preventDefault();
      ev.stopPropagation();
      ev.stopImmediatePropagation();
    } catch (_) {}
  }

  function onActivate(ev) {
    if (!isListToEbayControl(ev.target)) return;
    killEvent(ev);
    if (ev.type === 'pointerdown' || ev.type === 'mousedown') return;
    runClone(ev.target);
  }

  function stampButton(btn) {
    if (btn.getAttribute('data-ecom-item-id')) return;
    const ctx = findItemContext(btn);
    if (ctx?.itemNumber) {
      btn.setAttribute('data-ecom-item-id', ctx.itemNumber);
      btn.dataset.ecomItemId = ctx.itemNumber;
    }
  }

  function wireButton(btn) {
    if (!btn || btn.dataset.ecomCloneHijacked === '1') return;
    if (!isListToEbayControl(btn)) return;
    btn.dataset.ecomCloneHijacked = '1';
    btn.title = 'List with Competitor Cloner';
    stampButton(btn);
    try {
      btn.onclick = null;
      btn.removeAttribute('onclick');
    } catch (_) {}
    const block = (ev) => {
      killEvent(ev);
      if (ev.type === 'click' || ev.type === 'keydown') runClone(btn);
    };
    btn.addEventListener('click', block, true);
    btn.addEventListener('mousedown', killEvent, true);
    btn.addEventListener('pointerdown', killEvent, true);
    btn.addEventListener('mouseup', killEvent, true);
  }

  function scanButtons() {
    document
      .querySelectorAll('button, a, [role="button"], .custom-button, .list-button, .button-list')
      .forEach((btn) => {
        if (isListToEbayControl(btn)) {
          wireButton(btn);
          stampButton(btn);
        }
      });
  }

  document.addEventListener('click', onActivate, true);
  document.addEventListener('pointerdown', onActivate, true);
  document.addEventListener('mousedown', onActivate, true);

  const mo = new MutationObserver(() => scanButtons());
  mo.observe(document.documentElement, { childList: true, subtree: true });
  scanButtons();
  setInterval(scanButtons, 1500);

  console.log(
    '[CompetitorCloner] List To Ebay hijack ready on',
    isItemPage() ? 'item page' : 'search/results'
  );
})();
