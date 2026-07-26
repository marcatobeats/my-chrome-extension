/**
 * Overlay: Scanner x Results page — DropSync design system.
 *
 * Restructures the vendor page (no vendor files touched):
 *   header with brand + sheen strip, Filters panel with labeled fields,
 *   Results panel head (count + pagination) with a quiet toolbar,
 *   item cards, pinable scanner sidebar, scroll-aware Product Hunter CTA.
 * All elements keep their vendor ids, so the obfuscated scripts keep
 * working against the same nodes.
 */
(function () {
  var LOGO_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
    '<path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"/>' +
    '</svg>';

  var FILTER_ICON =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
    '<polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/>' +
    '</svg>';

  var RESULTS_ICON =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
    '<rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="3" y1="15" x2="21" y2="15"/>' +
    '</svg>';

  var PIN_ICON =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
    '<path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1z"/>' +
    '</svg>';

  var SCANNER_ICON =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
    '<path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><rect x="7" y="7" width="10" height="10" rx="1"/>' +
    '</svg>';

  var SIDEBAR_PIN_KEY = '_overlay_sr_sidebar_pinned';
  var SIDEBAR_OPEN_KEY = '_overlay_sr_sidebar_open';
  var FILTERS_COLLAPSE_KEY = '_overlay_sr_filters_collapsed';

  function el(tag, className) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    return node;
  }

  function relabel(id, text) {
    var btn = document.getElementById(id);
    if (btn) btn.textContent = text;
  }

  function readFlag(key, fallback) {
    try {
      var v = localStorage.getItem(key);
      if (v === null || v === undefined) return fallback;
      return v === '1';
    } catch (err) {
      return fallback;
    }
  }

  function writeFlag(key, on) {
    try {
      localStorage.setItem(key, on ? '1' : '0');
    } catch (err) { /* ignore */ }
  }

  function resolveScannerUrl() {
    var path = 'ca7b33e7/index.html?embed=1';
    try {
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getURL) {
        return chrome.runtime.getURL(path);
      }
    } catch (err) { /* fall through */ }
    return '../' + path;
  }

  function buildHeader() {
    if (document.getElementById('overlay-sr-header')) return;

    var h1 = document.querySelector('h1.page-title');
    if (h1) h1.classList.add('overlay-sr-hidden');

    var header = el('header', 'overlay-sr-header');
    header.id = 'overlay-sr-header';

    var brand = el('div', 'overlay-sr-brand');
    var logo = el('span', 'overlay-sr-logo');
    logo.setAttribute('aria-hidden', 'true');
    logo.innerHTML = LOGO_SVG;
    brand.appendChild(logo);
    var mark = el('span', 'overlay-sr-mark');
    mark.textContent = 'DropSync';
    brand.appendChild(mark);
    var sep = el('span', 'overlay-sr-sep');
    sep.textContent = '/';
    brand.appendChild(sep);
    var product = el('span', 'overlay-sr-product');
    product.textContent = 'Scanner Results';
    brand.appendChild(product);
    header.appendChild(brand);

    document.body.insertBefore(header, document.body.firstChild);
  }

  /* Wrap each label + control pair so fields read top-down in a row */
  function buildFields(group) {
    var kids = Array.prototype.slice.call(group.childNodes);
    var current = null;
    kids.forEach(function (node) {
      if (node.nodeType === 1 && node.tagName === 'LABEL') {
        node.textContent = node.textContent.replace(/:\s*$/, '');
        current = el('div', 'overlay-sr-field');
        group.insertBefore(current, node);
        current.appendChild(node);
      } else if (
        current &&
        node.nodeType === 1 &&
        (node.tagName === 'INPUT' || node.tagName === 'SELECT')
      ) {
        current.appendChild(node);
        current = null;
      }
    });
  }

  function panelHead(iconSvg, titleText, hintText) {
    var head = el('div', 'overlay-sr-panel-head');
    var text = el('div', 'overlay-sr-panel-head-text');
    var title = el('h2', 'overlay-sr-panel-title');
    var icon = el('span', 'overlay-sr-panel-icon');
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = iconSvg;
    title.appendChild(icon);
    var label = el('span');
    label.textContent = titleText;
    title.appendChild(label);
    text.appendChild(title);
    if (hintText) {
      var hint = el('p', 'overlay-sr-panel-hint');
      hint.textContent = hintText;
      text.appendChild(hint);
    }
    head.appendChild(text);
    return head;
  }

  function summarizeFilters() {
    var bits = [];
    var totalSold = document.getElementById('totalSold');
    var minPrice = document.getElementById('minPrice');
    var maxPrice = document.getElementById('maxPrice');
    var soldIn = document.getElementById('soldInLastDays');
    var days = document.getElementById('totalSoldInXDays');

    if (totalSold && String(totalSold.value || '').trim()) {
      var dayLabel = days && days.options[days.selectedIndex]
        ? days.options[days.selectedIndex].text
        : '30 days';
      bits.push(totalSold.value + '+ sold (' + dayLabel.replace(/^Last\s+/i, '') + ')');
    }
    if (minPrice && String(minPrice.value || '').trim()) {
      bits.push('min $' + minPrice.value);
    }
    if (maxPrice && String(maxPrice.value || '').trim()) {
      bits.push('max $' + maxPrice.value);
    }
    if (soldIn && String(soldIn.value || '').trim()) {
      bits.push('sold within ' + soldIn.value + 'd');
    }
    return bits.length ? bits.join(' · ') : 'No filters set';
  }

  function setFiltersCollapsed(filters, collapsed) {
    filters.classList.toggle('overlay-sr-filters-collapsed', collapsed);
    writeFlag(FILTERS_COLLAPSE_KEY, collapsed);
    var toggle = filters.querySelector('.overlay-sr-filters-toggle');
    if (toggle) {
      toggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
      toggle.setAttribute(
        'aria-label',
        collapsed ? 'Show filters' : 'Hide filters'
      );
    }
    var summary = filters.querySelector('.overlay-sr-filters-summary');
    if (summary) summary.textContent = summarizeFilters();
  }

  function layoutFilters() {
    var filters = document.getElementById('filters');
    if (!filters || filters.dataset.overlaySrDone === '1') return;
    filters.dataset.overlaySrDone = '1';
    filters.classList.add('overlay-sr-panel', 'overlay-sr-filters');

    var head = panelHead(FILTER_ICON, 'Filters', '');
    head.classList.add('overlay-sr-filters-head');

    var summary = el('p', 'overlay-sr-filters-summary');
    summary.textContent = summarizeFilters();
    head.querySelector('.overlay-sr-panel-head-text').appendChild(summary);

    var toggle = el('button', 'overlay-sr-filters-toggle');
    toggle.type = 'button';
    toggle.innerHTML =
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>';
    head.appendChild(toggle);
    filters.insertBefore(head, filters.firstChild);

    var body = el('div', 'overlay-sr-filters-body');

    var grid = el('div', 'overlay-sr-grid');
    var groups = filters.querySelectorAll('.filter-group');
    Array.prototype.forEach.call(groups, function (group) {
      buildFields(group);
      grid.appendChild(group);
    });
    body.appendChild(grid);

    /* Drop redundant “Enter …” placeholders — labels already say it */
    filters.querySelectorAll('input[placeholder]').forEach(function (input) {
      input.setAttribute('placeholder', '');
    });

    var clearBtn = document.getElementById('clear_items');
    var applyBtn = document.getElementById('apply_filters');
    var actionsRow = clearBtn && clearBtn.closest('.controls');
    if (actionsRow) {
      actionsRow.classList.add('overlay-sr-filter-actions');
      if (applyBtn) applyBtn.classList.add('overlay-sr-btn-primary');
      if (clearBtn) clearBtn.classList.add('overlay-sr-btn-danger');
      body.appendChild(actionsRow);
    }

    filters.appendChild(body);

    var startCollapsed = readFlag(FILTERS_COLLAPSE_KEY, true);
    setFiltersCollapsed(filters, startCollapsed);

    function onToggle(e) {
      if (e) {
        e.preventDefault();
        e.stopPropagation();
      }
      setFiltersCollapsed(
        filters,
        !filters.classList.contains('overlay-sr-filters-collapsed')
      );
    }

    toggle.addEventListener('click', onToggle);
    head.addEventListener('click', function (e) {
      if (e.target.closest('.overlay-sr-filters-toggle')) return;
      onToggle(e);
    });

    ['totalSold', 'additionalSold', 'minPrice', 'maxPrice', 'soldInLastDays', 'totalSoldInXDays', 'additionalSoldInXDays'].forEach(function (id) {
      var node = document.getElementById(id);
      if (!node) return;
      function refreshSummary() {
        var s = filters.querySelector('.overlay-sr-filters-summary');
        if (s) s.textContent = summarizeFilters();
      }
      node.addEventListener('change', refreshSummary);
      node.addEventListener('input', refreshSummary);
    });

    if (applyBtn) {
      applyBtn.addEventListener('click', function () {
        setTimeout(function () {
          setFiltersCollapsed(filters, true);
        }, 80);
      });
    }
  }

  function layoutResults() {
    var itemsContainer = document.getElementById('items-list-container');
    if (!itemsContainer || itemsContainer.dataset.overlaySrDone === '1') return;

    var pagination = document.getElementById('pagination');
    var results = document.getElementById('results');
    if (!pagination || !results) return;
    itemsContainer.dataset.overlaySrDone = '1';

    var panel = el('section', 'overlay-sr-panel overlay-sr-results-panel');

    /* Slim meta only — power buttons stay in DOM but hidden (vendor still works) */
    var meta = el('div', 'overlay-sr-results-meta');
    var count = document.getElementById('total_results');
    if (count) {
      count.classList.add('overlay-sr-count');
      meta.appendChild(count);
    }
    pagination.classList.add('overlay-sr-pagination');
    meta.appendChild(pagination);

    /* One chrome shell: filters + count/pagination share one rounded banner */
    var filters = document.getElementById('filters');
    var chrome = document.querySelector('.overlay-sr-chrome');
    if (!chrome) {
      chrome = el('div', 'overlay-sr-chrome');
      var host = (filters && filters.parentNode) || itemsContainer.parentNode;
      if (host) host.insertBefore(chrome, filters || itemsContainer);
    }
    if (filters && filters.parentNode !== chrome) chrome.appendChild(filters);
    if (meta.parentNode !== chrome) chrome.appendChild(meta);

    ['view_results', 'import_results', 'export_results', 'copy_json', 'export_to_prod_hunter'].forEach(
      function (id) {
        var btn = document.getElementById(id);
        if (btn) btn.classList.add('overlay-sr-power-hidden');
      }
    );

    if (itemsContainer.parentNode) {
      itemsContainer.parentNode.insertBefore(panel, itemsContainer);
    }
    panel.appendChild(itemsContainer);

    var oldControls = results.closest('.controls');
    if (oldControls) oldControls.classList.add('overlay-sr-hidden');
    var oldImportRow = document.querySelector('.import_export_buttons_container');
    if (oldImportRow) oldImportRow.classList.add('overlay-sr-hidden');
    results.classList.add('overlay-sr-hidden');
  }

  function relabelButtons() {
    relabel('clear_items', 'Clear items');
    relabel('apply_filters', 'Apply filters');
    relabel('view_results', 'View titles');
    relabel('import_results', 'Import JSON');
    relabel('export_results', 'Export JSON');
    relabel('export_to_prod_hunter', 'Send to Product Hunter');
    var prev = document.getElementById('prev_page');
    var next = document.getElementById('next_page');
    if (prev) prev.textContent = 'Previous';
    if (next) next.textContent = 'Next';
  }

  function applySidebarState(aside, pinned, open) {
    document.body.classList.toggle('overlay-sr-sidebar-pinned', pinned);
    document.body.classList.toggle('overlay-sr-sidebar-open', open || pinned);
    aside.setAttribute('aria-hidden', open || pinned ? 'false' : 'true');

    var pinBtn = aside.querySelector('#overlay-sr-sidebar-pin');
    if (pinBtn) {
      pinBtn.classList.toggle('is-on', pinned);
      pinBtn.setAttribute('aria-pressed', pinned ? 'true' : 'false');
      pinBtn.title = pinned ? 'Unpin sidebar' : 'Pin sidebar open';
    }
  }

  function ensureScannerSidebar() {
    if (document.getElementById('overlay-sr-sidebar')) return;

    var pinned = readFlag(SIDEBAR_PIN_KEY, false);
    var open = pinned || readFlag(SIDEBAR_OPEN_KEY, false);

    var aside = el('aside', 'overlay-sr-sidebar');
    aside.id = 'overlay-sr-sidebar';
    aside.setAttribute('role', 'complementary');
    aside.setAttribute('aria-label', 'Competitor Scanner');

    var head = el('div', 'overlay-sr-sidebar-head');
    var titleWrap = el('div', 'overlay-sr-sidebar-title-wrap');
    var icon = el('span', 'overlay-sr-sidebar-icon');
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = SCANNER_ICON;
    titleWrap.appendChild(icon);
    var title = el('h2', 'overlay-sr-sidebar-title');
    title.textContent = 'Competitor Scanner';
    titleWrap.appendChild(title);
    head.appendChild(titleWrap);

    var actions = el('div', 'overlay-sr-sidebar-actions');
    var pinBtn = el('button', 'overlay-sr-sidebar-pin');
    pinBtn.type = 'button';
    pinBtn.id = 'overlay-sr-sidebar-pin';
    pinBtn.innerHTML = PIN_ICON;
    pinBtn.setAttribute('aria-label', 'Pin sidebar');
    actions.appendChild(pinBtn);

    var closeBtn = el('button', 'overlay-sr-sidebar-close');
    closeBtn.type = 'button';
    closeBtn.id = 'overlay-sr-sidebar-close';
    closeBtn.setAttribute('aria-label', 'Hide sidebar');
    closeBtn.textContent = '\u00D7';
    actions.appendChild(closeBtn);
    head.appendChild(actions);
    aside.appendChild(head);

    var frame = document.createElement('iframe');
    frame.className = 'overlay-sr-sidebar-frame';
    frame.id = 'overlay-sr-sidebar-frame';
    frame.title = 'Competitor Scanner';
    frame.src = resolveScannerUrl();
    frame.setAttribute('loading', 'lazy');
    aside.appendChild(frame);

    var tab = el('button', 'overlay-sr-sidebar-tab');
    tab.type = 'button';
    tab.id = 'overlay-sr-sidebar-tab';
    tab.setAttribute('aria-controls', 'overlay-sr-sidebar');
    tab.innerHTML =
      SCANNER_ICON + '<span class="overlay-sr-sidebar-tab-label">Scanner</span>';

    document.body.appendChild(aside);
    document.body.appendChild(tab);

    function setOpen(nextOpen) {
      open = !!nextOpen;
      if (!pinned) writeFlag(SIDEBAR_OPEN_KEY, open);
      applySidebarState(aside, pinned, open);
    }

    function setPinned(nextPinned) {
      pinned = !!nextPinned;
      writeFlag(SIDEBAR_PIN_KEY, pinned);
      if (pinned) open = true;
      applySidebarState(aside, pinned, open);
    }

    pinBtn.addEventListener('click', function () {
      setPinned(!pinned);
    });
    closeBtn.addEventListener('click', function () {
      if (pinned) setPinned(false);
      setOpen(false);
    });
    tab.addEventListener('click', function (e) {
      e.stopPropagation();
      setOpen(true);
    });

    /* Unpinned: click outside the sidebar to tuck it away.
       (mouseleave is unreliable with an iframe child.) */
    document.addEventListener(
      'mousedown',
      function (e) {
        if (pinned || !open) return;
        var t = e.target;
        if (!t) return;
        if (aside.contains(t) || tab.contains(t)) return;
        setOpen(false);
      },
      true
    );

    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (pinned || !open) return;
      setOpen(false);
    });

    applySidebarState(aside, pinned, open);
  }

  function ensureHunterCta() {
    if (document.getElementById('overlay-sr-hunter-cta')) return;

    var cta = el('button', 'overlay-sr-hunter-cta');
    cta.type = 'button';
    cta.id = 'overlay-sr-hunter-cta';
    cta.setAttribute('aria-label', 'Send keepers to Product Hunter');

    var label = el('span', 'overlay-sr-hunter-cta-label');
    label.textContent = 'Product Hunter';
    cta.appendChild(label);

    cta.addEventListener('click', function () {
      var btn = document.getElementById('export_to_prod_hunter');
      if (btn && !btn.disabled) {
        try {
          btn.click();
        } catch (err) { /* ignore */ }
      }
    });

    document.body.appendChild(cta);
    wireScrollHide(cta);
  }

  function wireScrollHide(cta) {
    var lastY = window.scrollY || 0;
    var ticking = false;
    var hidden = false;

    function setHidden(next) {
      if (hidden === next) return;
      hidden = next;
      cta.classList.toggle('is-hidden', hidden);
      document.body.classList.toggle('overlay-sr-cta-hidden', hidden);
    }

    window.addEventListener(
      'scroll',
      function () {
        if (ticking) return;
        ticking = true;
        window.requestAnimationFrame(function () {
          ticking = false;
          var y = window.scrollY || 0;
          var delta = y - lastY;
          lastY = y;

          if (y < 48) {
            setHidden(false);
            return;
          }
          if (delta > 8) setHidden(true);
          else if (delta < -8) setHidden(false);
        });
      },
      { passive: true }
    );
  }

  function isPriceMeta(text) {
    return /^Price\s*:/i.test(text);
  }

  function isSecondaryMeta(text) {
    return (
      /^Total Competitors\b/i.test(text) ||
      /^Break-even\s*price\b/i.test(text) ||
      /^Item Number\b/i.test(text) ||
      /^Date Sold\b/i.test(text) ||
      /^Seller Name\b/i.test(text)
    );
  }

  function isMetaLineNode(node) {
    if (!node || node.nodeType !== 1) return false;
    if (node.classList.contains('displayed-titles')) return false;
    if (node.classList.contains('overlay-sr-sold-chip')) return false;
    if (node.classList.contains('overlay-sr-tray-tab')) return false;
    if (node.classList.contains('overlay-sr-tray-head')) return false;
    if (node.classList.contains('overlay-sr-tray-meta')) return false;
    if (node.classList.contains('overlay-sr-tray-sold-history')) return false;
    if (node.classList.contains('overlay-sr-card-main')) return false;
    if (node.classList.contains('item-info')) return false;
    if (node.closest('.total-sold-table')) return false;
    if (node.closest('.overlay-sr-card-media')) return false;
    if (node.tagName === 'TABLE' || node.tagName === 'IMG' || node.tagName === 'BUTTON') {
      return false;
    }
    if (!/^(P|DIV|SPAN)$/i.test(node.tagName)) return false;
    var text = String(node.textContent || '').trim();
    if (!text || text.length > 160) return false;
    if (node.querySelector('table, .total-sold-table, img, .overlay-sr-sold-chip')) {
      return false;
    }
    /* Prefer leaf / near-leaf so parent wrappers do not steal child lines */
    if (node.tagName === 'P') return true;
    if (node.children.length === 0) return true;
    if (node.children.length === 1 && node.children[0].children.length === 0) {
      return true;
    }
    return false;
  }

  function findSearchLabel(root) {
    var nodes = root.querySelectorAll('div, span, p, label, strong, b');
    for (var i = 0; i < nodes.length; i += 1) {
      var t = String(nodes[i].textContent || '').trim();
      if (/^Search on:?$/i.test(t)) return nodes[i];
    }
    return null;
  }

  function collectIconClusters(item, info) {
    var clusters = [];
    var seen = {};

    function consider(child) {
      if (!child || child.nodeType !== 1) return;
      if (child.classList.contains('total-sold-table')) return;
      if (child.classList.contains('displayed-titles')) return;
      if (child.classList.contains('overlay-sr-card-media')) return;
      if (child.classList.contains('overlay-sr-card-sold')) return;
      if (child.classList.contains('overlay-sr-card-tray')) return;
      if (child.classList.contains('overlay-sr-card-main')) return;
      if (child.classList.contains('overlay-sr-sold-chip')) return;
      if (child.classList.contains('overlay-sr-tray-meta')) return;
      if (child.classList.contains('overlay-sr-tray-sold-history')) return;
      if (child.tagName === 'P' || child.tagName === 'IMG' || child.tagName === 'TABLE') {
        return;
      }
      var clicks = child.querySelectorAll(
        'a, button, img, svg, [role="button"], input[type="image"]'
      );
      if (clicks.length < 3) return;
      if (seen[child]) return;
      seen[child] = true;
      clusters.push(child);
    }

    if (info) Array.prototype.forEach.call(info.children, consider);
    Array.prototype.forEach.call(item.children, consider);
    return clusters;
  }

  /**
   * History rows are cumulative windows (Last X Days → Total Sold).
   * 60 / 90 day windows are hidden everywhere — redundant with 30d for scanning.
   * Badge = widest *visible* window (usually 30d).
   */
  function isHiddenSoldWindow(days) {
    return days === 60 || days === 90;
  }

  function parseSoldRows(table) {
    if (!table) return [];
    var out = [];
    Array.prototype.forEach.call(table.querySelectorAll('tr'), function (row) {
      var cells = row.querySelectorAll('td');
      if (cells.length < 2) return;
      var c0 = String(cells[0].textContent || '').trim();
      var c1 = String(cells[1].textContent || '').trim();
      if (!c0 || !c1) return;
      if (/last|days|sold|total|period/i.test(c0) && !/\d/.test(c0)) return;
      var days = parseInt(c0.replace(/[^\d]/g, ''), 10);
      var sold = parseInt(c1.replace(/[^\d]/g, ''), 10);
      if (!isFinite(days) || !isFinite(sold)) return;
      if (days <= 0) return;
      out.push({ days: days, sold: sold });
    });
    return out;
  }

  function stripHiddenSoldRows(table) {
    if (!table) return table;
    Array.prototype.forEach.call(table.querySelectorAll('tr'), function (row) {
      var cells = row.querySelectorAll('td');
      if (cells.length < 2) return;
      var days = parseInt(String(cells[0].textContent || '').replace(/[^\d]/g, ''), 10);
      if (isHiddenSoldWindow(days) && row.parentNode) {
        row.parentNode.removeChild(row);
      }
    });
    return table;
  }

  function parseSoldFromTable(table) {
    var rows = parseSoldRows(table);
    if (!rows.length) return null;
    var visible = rows.filter(function (r) {
      return !isHiddenSoldWindow(r.days);
    });
    var pool = visible.length ? visible : rows;
    var widest = pool[0];
    for (var i = 1; i < pool.length; i += 1) {
      if (pool[i].days > widest.days) widest = pool[i];
    }
    return { days: widest.days, sold: widest.sold, rows: rows };
  }

  function formatSoldBadge(sold) {
    if (!sold || !isFinite(sold.sold)) return '— sold';
    return sold.sold + ' sold';
  }

  function syncSoldBadge(item, table) {
    var badge = item && item.querySelector('.overlay-sr-sold-badge');
    if (!badge) return null;
    var parsed = parseSoldFromTable(
      table ||
        item.querySelector(
          '.overlay-sr-face-sold-history .total-sold-table, .overlay-sr-face-sold-table, .total-sold-table'
        )
    );
    badge.textContent = formatSoldBadge(parsed);
    if (parsed) {
      badge.title = 'Total sold in last ' + parsed.days + ' days';
      item.dataset.overlaySrSoldScore = String(parsed.sold);
      item.dataset.overlaySrScoreLocked = '1';
    }
    return parsed;
  }

  function ensureSoldChip(item, table) {
    var soldCol = item.querySelector('.overlay-sr-card-sold');
    if (!soldCol) {
      soldCol = el('div', 'overlay-sr-card-sold');
      var mediaEl = item.querySelector('.overlay-sr-card-media');
      var info = item.querySelector('.item-info, .overlay-sr-card-main');
      if (mediaEl && mediaEl.nextSibling) {
        item.insertBefore(soldCol, mediaEl.nextSibling);
      } else if (info) {
        item.insertBefore(soldCol, info);
      } else {
        item.appendChild(soldCol);
      }
    }

    var chip = soldCol.querySelector('.overlay-sr-sold-chip');
    if (!chip) {
      chip = el('div', 'overlay-sr-sold-chip');
      var num = el('div', 'overlay-sr-sold-chip-num');
      num.textContent = '\u2014';
      var lbl = el('div', 'overlay-sr-sold-chip-label');
      lbl.textContent = 'sold';
      chip.appendChild(num);
      chip.appendChild(lbl);
      soldCol.insertBefore(chip, soldCol.firstChild);
    }

    var parsed = parseSoldFromTable(table);
    var numEl = chip.querySelector('.overlay-sr-sold-chip-num');
    var lblEl = chip.querySelector('.overlay-sr-sold-chip-label');
    if (parsed && numEl && lblEl) {
      numEl.textContent = String(parsed.sold);
      lblEl.textContent = 'total · ' + parsed.days + 'd';
    }

    return soldCol;
  }

  function ensureTrayScaffold(item) {
    var tray = item.querySelector('.overlay-sr-card-tray');
    if (tray) {
      var nested = tray.querySelector('.overlay-sr-tray-panel');
      if (nested) item.appendChild(nested);
      return tray;
    }

    tray = el('div', 'overlay-sr-card-tray');
    var tab = el('button', 'overlay-sr-tray-tab');
    tab.type = 'button';
    tab.setAttribute('aria-label', 'More tools');
    tab.setAttribute('aria-expanded', 'false');
    tab.innerHTML =
      '<span class="overlay-sr-tray-tab-icon" aria-hidden="true">' +
      '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/></svg>' +
      '</span>';

    var panel = el('div', 'overlay-sr-tray-panel');
    var panelHead = el('div', 'overlay-sr-tray-head');
    panelHead.textContent = 'Details';
    panel.appendChild(panelHead);
    var panelBody = el('div', 'overlay-sr-tray-body');
    panel.appendChild(panelBody);

    tray.appendChild(tab);
    item.appendChild(tray);
    item.appendChild(panel);

    tab.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      var open = !item.classList.contains('overlay-sr-tray-open');
      document.querySelectorAll('.overlay-sr-card.overlay-sr-tray-open').forEach(function (other) {
        if (other === item) return;
        other.classList.remove('overlay-sr-tray-open');
        var ot = other.querySelector('.overlay-sr-tray-tab');
        if (ot) ot.setAttribute('aria-expanded', 'false');
      });
      item.classList.toggle('overlay-sr-tray-open', open);
      tab.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) {
        item.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    });

    return tray;
  }

  function trayBodyOf(item) {
    ensureTrayScaffold(item);
    var panel = item.querySelector('.overlay-sr-tray-panel');
    return panel.querySelector('.overlay-sr-tray-body');
  }

  function ensureTrayMeta(item) {
    var body = trayBodyOf(item);
    var meta = body.querySelector('.overlay-sr-tray-meta');
    if (!meta) {
      meta = el('div', 'overlay-sr-tray-meta');
      body.insertBefore(meta, body.firstChild);
    }
    return meta;
  }

  function findAmazonSearchAction(item) {
    if (!item) return null;
    if (item.dataset.overlaySrAmazon) {
      return { href: item.dataset.overlaySrAmazon };
    }
    var scope = item.querySelector('.overlay-sr-vendor-dump') || item;
    var links = scope.querySelectorAll('a[href]');
    var amazonLogo = null;
    var amazonAny = null;
    for (var i = 0; i < links.length; i += 1) {
      var a = links[i];
      var href = String(a.href || '');
      if (!/amazon\.|amzn\./i.test(href)) continue;
      if (/\/s[\?/]|[?&]k=|keywords=/i.test(href)) return a;
      var blob =
        String(a.getAttribute('title') || '') +
        ' ' +
        String(a.getAttribute('aria-label') || '') +
        ' ' +
        String(a.textContent || '');
      var img = a.querySelector('img');
      if (img) {
        blob +=
          ' ' +
          String(img.alt || '') +
          ' ' +
          String(img.title || '') +
          ' ' +
          String(img.src || '');
      }
      if (/search/i.test(blob)) return a;
      if (/amazon/i.test(blob) && !amazonLogo) amazonLogo = a;
      if (!amazonAny) amazonAny = a;
    }
    return amazonLogo || amazonAny;
  }

  function cardTitleText(item) {
    if (item.dataset.overlaySrTitle) return item.dataset.overlaySrTitle;
    var titleEl = item.querySelector('.overlay-sr-face .displayed-titles, .displayed-titles');
    return String((titleEl && titleEl.textContent) || '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function cardPriceText(item) {
    if (item.dataset.overlaySrPrice) return item.dataset.overlaySrPrice;
    var priceEl = item.querySelector('.overlay-sr-face .overlay-sr-price, .overlay-sr-price');
    var raw = priceEl ? String(priceEl.textContent || '') : '';
    raw = raw.replace(/^Price\s*:\s*/i, '').trim();
    if (!raw) return '';
    if (raw.indexOf('$') !== 0 && /^\d/.test(raw)) raw = '$' + raw;
    return raw;
  }

  function cardItemNumber(item) {
    if (item.dataset.overlaySrItemNumber) return item.dataset.overlaySrItemNumber;
    return (
      item.dataset.itemId ||
      item.getAttribute('data-item-id') ||
      item.getAttribute('data-item-number') ||
      ''
    );
  }

  function priceForSnipeJson(priceText) {
    var raw = String(priceText || '').replace(/[^0-9.]/g, '');
    return raw || '';
  }

  /**
   * Same payload the old copy icon used — JSON for title / price / item number.
   * Downstream tools expect this shape, not plain text.
   */
  function snipeCopyPayload(item) {
    return JSON.stringify({
      title: cardTitleText(item) || '',
      price: priceForSnipeJson(cardPriceText(item)),
      itemNumber: String(cardItemNumber(item) || ''),
    });
  }

  function writeClipboard(text) {
    if (!text) return Promise.resolve(false);
    /* Sync first while we still have the user-gesture — async clipboard often
       loses to window.open() and extension pages without clipboard permission. */
    if (fallbackCopy(text)) return Promise.resolve(true);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(
        function () {
          return true;
        },
        function () {
          return false;
        }
      );
    }
    return Promise.resolve(false);
  }

  function fallbackCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      ta.setSelectionRange(0, text.length);
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return !!ok;
    } catch (err) {
      return false;
    }
  }

  function flashCopyToast(item, ok) {
    showToast(ok ? 'Copied' : 'Copy blocked by browser', ok ? 'ok' : 'fail');
  }

  /* —— Intelligence layer (toasts, session pulse, fatigue cues) —— */

  var reviewedKeys = {};
  var toastHost = null;
  var toastTimer = null;
  var sessionPulseEl = null;

  function cardSessionKey(item) {
    return (
      cardItemNumber(item) ||
      item.dataset.overlaySrTitle ||
      cardTitleText(item) ||
      String(Math.random())
    );
  }

  function markCardReviewed(item) {
    if (!item) return;
    var key = cardSessionKey(item);
    reviewedKeys[key] = true;
    item.classList.add('overlay-sr-reviewed');
    item.dataset.overlaySrReviewed = '1';
    updateSessionPulse();
  }

  function reviewedCount() {
    var n = 0;
    for (var k in reviewedKeys) {
      if (Object.prototype.hasOwnProperty.call(reviewedKeys, k)) n += 1;
    }
    return n;
  }

  function ensureToastHost() {
    if (toastHost && document.body.contains(toastHost)) return toastHost;
    toastHost = el('div', 'overlay-sr-toast-host');
    toastHost.setAttribute('aria-live', 'polite');
    document.body.appendChild(toastHost);
    return toastHost;
  }

  function showToast(message, tone) {
    var host = ensureToastHost();
    var existing = host.querySelector('.overlay-sr-toast');
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
    if (toastTimer) {
      window.clearTimeout(toastTimer);
      toastTimer = null;
    }
    var toast = el('div', 'overlay-sr-toast' + (tone === 'fail' ? ' is-fail' : ' is-ok'));
    var bar = el('div', 'overlay-sr-toast-bar');
    bar.setAttribute('aria-hidden', 'true');
    var text = el('div', 'overlay-sr-toast-text');
    text.textContent = message || '';
    toast.appendChild(bar);
    toast.appendChild(text);
    host.appendChild(toast);
    window.requestAnimationFrame(function () {
      toast.classList.add('is-in');
    });
    toastTimer = window.setTimeout(function () {
      toast.classList.remove('is-in');
      toast.classList.add('is-out');
      window.setTimeout(function () {
        if (toast.parentNode) toast.parentNode.removeChild(toast);
      }, 220);
    }, 2200);
  }

  function updateSessionPulse() {
    if (!sessionPulseEl) return;
    var list = itemsListRoot();
    var total = list ? listItemNodes(list).length : 0;
    var shown = Math.min(visibleCardCount, total);
    var done = reviewedCount();
    var progress = sessionPulseEl.querySelector('.overlay-sr-pulse-progress');
    var reviewed = sessionPulseEl.querySelector('.overlay-sr-pulse-reviewed');
    var tip = sessionPulseEl.querySelector('.overlay-sr-pulse-tip');
    if (progress) {
      progress.textContent =
        total > 0 ? 'Showing ' + shown + ' of ' + total : 'Waiting for results';
    }
    if (reviewed) {
      reviewed.textContent =
        done === 0 ? 'Nothing reviewed yet' : done + ' reviewed this session';
    }
    if (tip) {
      if (done === 0) {
        tip.textContent = 'Click a card to copy + open Amazon. Right-click for more.';
      } else if (done < 5) {
        tip.textContent = 'Reviewed cards fade so your eye stays on what\'s new.';
      } else if (done % 10 === 0) {
        tip.textContent = 'Nice pace — take a breath before the next batch.';
      } else {
        tip.textContent = 'Right-click for sold comps, Google Shopping, and more.';
      }
    }
    var fill = sessionPulseEl.querySelector('.overlay-sr-pulse-fill');
    if (fill && total > 0) {
      fill.style.width = Math.min(100, Math.round((done / total) * 100)) + '%';
    }
  }

  /**
   * Focus comes from a lit center stage, not from darkening the edges —
   * the vignette approach read as a horror-movie tunnel.
   */
  function ensureIntelligenceUi() {
    if (!document.querySelector('.overlay-sr-atmosphere')) {
      var atmosphere = el('div', 'overlay-sr-atmosphere');
      atmosphere.setAttribute('aria-hidden', 'true');
      atmosphere.appendChild(el('div', 'overlay-sr-stage'));
      document.body.insertBefore(atmosphere, document.body.firstChild);
    }

    /* Remove any leftover HUD rail from the failed scroll experiment */
    var rail = document.getElementById('overlay-sr-rail');
    if (rail && rail.parentNode) rail.parentNode.removeChild(rail);

    ensureSideGuides();
    ensureIceScroll();
    ensureCardRecess();
    ensureQuickSearch();
    ensureToastHost();
  }

  /** Quiet blue rails beside the card column — clipped below filters. */
  function ensureSideGuides() {
    var host = document.getElementById('overlay-sr-guides');
    if (!host) {
      host = el('div', 'overlay-sr-guides');
      host.id = 'overlay-sr-guides';
      host.setAttribute('aria-hidden', 'true');
      var track = el('div', 'overlay-sr-guides-track');
      track.appendChild(el('span', 'overlay-sr-guide overlay-sr-guide-left'));
      track.appendChild(el('span', 'overlay-sr-guide overlay-sr-guide-right'));
      host.appendChild(track);
      document.body.appendChild(host);
    }

    function sync() {
      var list = itemsListRoot();
      var trackEl = host.querySelector('.overlay-sr-guides-track');
      if (!list || !trackEl) return;
      var r = list.getBoundingClientRect();
      if (r.width < 40) return;

      var chrome = document.querySelector('.overlay-sr-chrome');
      var filters = document.getElementById('filters');
      var clipTop = 0;
      if (chrome) {
        var cr = chrome.getBoundingClientRect();
        clipTop = Math.max(clipTop, cr.bottom);
      } else if (filters) {
        var fr = filters.getBoundingClientRect();
        clipTop = Math.max(clipTop, fr.bottom);
      }
      clipTop = Math.max(clipTop, r.top, 8);

      var top = Math.round(Math.max(0, clipTop + 10));
      var bottom = Math.round(Math.max(24, window.innerHeight - Math.min(r.bottom, window.innerHeight) + 8));
      if (top + bottom >= window.innerHeight - 40) {
        host.style.display = 'none';
        return;
      }
      host.style.display = '';
      trackEl.style.width = Math.round(r.width) + 'px';
      trackEl.style.left = Math.round(r.left) + 'px';
      trackEl.style.top = top + 'px';
      trackEl.style.bottom = bottom + 'px';
      trackEl.style.transform = 'none';
    }

    sync();
    if (host.dataset.overlaySrGuidesWired === '1') return;
    host.dataset.overlaySrGuidesWired = '1';
    window.addEventListener('resize', sync, { passive: true });
    window.addEventListener('scroll', sync, { passive: true });
    try {
      var ro = new ResizeObserver(sync);
      var list = itemsListRoot();
      if (list) ro.observe(list);
      ro.observe(document.body);
      var chrome = document.querySelector('.overlay-sr-chrome');
      if (chrome) ro.observe(chrome);
    } catch (err) { /* ignore */ }
    window.setInterval(sync, 1200);
  }

  /**
   * Native scroll distance + a short gentle coast after the wheel stops.
   */
  function ensureIceScroll() {
    if (document.documentElement.dataset.overlaySrIce === '1') return;
    document.documentElement.dataset.overlaySrIce = '1';

    var reduced = false;
    try {
      reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch (err) { /* ignore */ }
    if (reduced) return;

    var velocity = 0;
    var running = false;
    var lastWheelAt = 0;
    var COAST_GAIN = 0.22;
    var FRICTION = 0.9;
    var MAX_COAST = 28;
    var STOP = 0.25;
    var COAST_DELAY_MS = 90;

    function maxScroll() {
      var doc = document.documentElement;
      var body = document.body;
      var h = Math.max(
        doc.scrollHeight,
        body ? body.scrollHeight : 0,
        doc.offsetHeight
      );
      return Math.max(0, h - window.innerHeight);
    }

    function scrollByClamped(dy) {
      var y = window.scrollY || window.pageYOffset || 0;
      var next = y + dy;
      var max = maxScroll();
      if (next < 0) {
        next = 0;
        velocity = 0;
      } else if (next > max) {
        next = max;
        velocity = 0;
      }
      if (Math.abs(next - y) > 0.01) window.scrollTo(0, next);
    }

    function frame() {
      if (!running) return;
      var now = Date.now();
      /* Still receiving wheel events — wait to coast */
      if (now - lastWheelAt < COAST_DELAY_MS) {
        window.requestAnimationFrame(frame);
        return;
      }
      if (Math.abs(velocity) < STOP) {
        velocity = 0;
        running = false;
        return;
      }
      scrollByClamped(velocity);
      velocity *= FRICTION;
      window.requestAnimationFrame(frame);
    }

    function kick() {
      if (running) return;
      running = true;
      window.requestAnimationFrame(frame);
    }

    window.addEventListener(
      'wheel',
      function (e) {
        if (e.ctrlKey) return;
        var t = e.target;
        if (t && t.closest) {
          if (
            t.closest(
              '.overlay-sr-sidebar, .overlay-sr-tray-panel, .overlay-sr-quicksearch, textarea, input, select'
            )
          ) {
            return;
          }
        }

        e.preventDefault();
        var dy = e.deltaY;
        if (e.deltaMode === 1) dy *= 16;
        if (e.deltaMode === 2) dy *= window.innerHeight * 0.85;

        /* 1:1 with the wheel — no under-scrolling */
        scrollByClamped(dy);

        /* Seed a gentle leftover coast after release */
        velocity += dy * COAST_GAIN;
        if (velocity > MAX_COAST) velocity = MAX_COAST;
        if (velocity < -MAX_COAST) velocity = -MAX_COAST;
        lastWheelAt = Date.now();
        kick();
      },
      { passive: false, capture: true }
    );

    window.addEventListener(
      'keydown',
      function (e) {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        var k = e.key;
        if (
          k === 'PageDown' ||
          k === 'PageUp' ||
          k === 'Home' ||
          k === 'End' ||
          k === 'ArrowDown' ||
          k === 'ArrowUp' ||
          k === ' '
        ) {
          velocity = 0;
          running = false;
        }
      },
      true
    );
  }

  /** Ghost cards as they leave the top of the viewport. */
  function ensureCardRecess() {
    if (document.documentElement.dataset.overlaySrRecess === '1') return;
    document.documentElement.dataset.overlaySrRecess = '1';

    var ticking = false;

    function update() {
      ticking = false;
      var cards = document.querySelectorAll(
        '.overlay-sr-card:not(.overlay-sr-card-pending)'
      );
      if (!cards.length) return;

      var vh = window.innerHeight || 1;
      var fadeStart = vh * 0.08;
      var fadeSpan = Math.max(120, vh * 0.42);

      for (var i = 0; i < cards.length; i++) {
        var card = cards[i];
        var rect = card.getBoundingClientRect();
        var recess = 0;

        /* Card mostly/fully scrolled above the top band */
        if (rect.bottom <= fadeStart) {
          recess = Math.min(1, (fadeStart - rect.bottom) / fadeSpan + 0.55);
        } else if (rect.top < fadeStart) {
          var overlap = fadeStart - rect.top;
          var h = Math.max(1, rect.height);
          recess = Math.min(0.85, (overlap / h) * 0.9);
        }

        if (recess < 0.04) recess = 0;
        if (recess > 1) recess = 1;
        card.style.setProperty('--sr-recess', recess.toFixed(3));
        card.classList.toggle('overlay-sr-card-recessed', recess > 0.06);
      }
    }

    function onScroll() {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(update);
    }

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    window.setTimeout(update, 80);
    window.setTimeout(update, 500);
    window.setInterval(update, 1500);
  }

  /** Ctrl+Space — centered quick search over a blurred backdrop. */
  function ensureQuickSearch() {
    if (document.documentElement.dataset.overlaySrSearch === '1') return;
    document.documentElement.dataset.overlaySrSearch = '1';

    var root = document.getElementById('overlay-sr-quicksearch');
    if (!root) {
      root = el('div', 'overlay-sr-quicksearch');
      root.id = 'overlay-sr-quicksearch';
      root.hidden = true;
      root.innerHTML =
        '<div class="overlay-sr-quicksearch-backdrop" data-qs-close="1"></div>' +
        '<div class="overlay-sr-quicksearch-panel" role="dialog" aria-modal="true" aria-label="Search results">' +
        '<label class="overlay-sr-quicksearch-label" for="overlay-sr-quicksearch-input">Search listings</label>' +
        '<input id="overlay-sr-quicksearch-input" class="overlay-sr-quicksearch-input" type="search" ' +
        'placeholder="Title, seller, price, item number…" autocomplete="off" spellcheck="false" />' +
        '<div class="overlay-sr-quicksearch-hint">Enter to jump · Esc to close</div>' +
        '<ul class="overlay-sr-quicksearch-results" role="listbox"></ul>' +
        '</div>';
      document.body.appendChild(root);
    }

    var input = root.querySelector('#overlay-sr-quicksearch-input');
    var resultsEl = root.querySelector('.overlay-sr-quicksearch-results');
    var matches = [];
    var activeIdx = 0;

    function isOpen() {
      return !root.hidden;
    }

    function close() {
      root.hidden = true;
      document.body.classList.remove('overlay-sr-quicksearch-open');
      matches = [];
      if (resultsEl) resultsEl.innerHTML = '';
      if (input) input.value = '';
    }

    function open() {
      root.hidden = false;
      document.body.classList.add('overlay-sr-quicksearch-open');
      render('');
      window.setTimeout(function () {
        if (input) {
          input.focus();
          input.select();
        }
      }, 20);
    }

    function cardHaystack(item) {
      return [
        cardTitleText(item),
        item.dataset.overlaySrSeller || '',
        cardPriceText(item),
        cardItemNumber(item),
        (item.querySelector('.overlay-sr-sold-badge') || {}).textContent || '',
      ]
        .join(' ')
        .toLowerCase();
    }

    function collectMatches(q) {
      var needle = String(q || '')
        .trim()
        .toLowerCase();
      var cards = Array.prototype.slice.call(
        document.querySelectorAll('.overlay-sr-card')
      );
      if (!needle) {
        return cards.slice(0, 8).map(function (card, i) {
          return { card: card, rank: i };
        });
      }
      var parts = needle.split(/\s+/).filter(Boolean);
      var out = [];
      cards.forEach(function (card) {
        var hay = cardHaystack(card);
        var ok = true;
        for (var i = 0; i < parts.length; i++) {
          if (hay.indexOf(parts[i]) === -1) {
            ok = false;
            break;
          }
        }
        if (ok) out.push({ card: card, rank: hay.indexOf(parts[0]) });
      });
      out.sort(function (a, b) {
        return a.rank - b.rank;
      });
      return out.slice(0, 12);
    }

    function render(q) {
      matches = collectMatches(q);
      activeIdx = 0;
      if (!resultsEl) return;
      if (!matches.length) {
        resultsEl.innerHTML =
          '<li class="overlay-sr-quicksearch-empty">No listings match</li>';
        return;
      }
      resultsEl.innerHTML = matches
        .map(function (m, i) {
          var title = cardTitleText(m.card) || 'Listing';
          var price = cardPriceText(m.card) || '';
          var seller = m.card.dataset.overlaySrSeller || '';
          return (
            '<li class="overlay-sr-quicksearch-item' +
            (i === 0 ? ' is-active' : '') +
            '" role="option" data-qs-idx="' +
            i +
            '">' +
            '<span class="overlay-sr-quicksearch-item-title"></span>' +
            '<span class="overlay-sr-quicksearch-item-meta"></span>' +
            '</li>'
          );
        })
        .join('');
      var nodes = resultsEl.querySelectorAll('.overlay-sr-quicksearch-item');
      nodes.forEach(function (node, i) {
        var titleNode = node.querySelector('.overlay-sr-quicksearch-item-title');
        var metaNode = node.querySelector('.overlay-sr-quicksearch-item-meta');
        var m = matches[i];
        if (titleNode) titleNode.textContent = cardTitleText(m.card) || 'Listing';
        if (metaNode) {
          metaNode.textContent = [cardPriceText(m.card), m.card.dataset.overlaySrSeller || '']
            .filter(Boolean)
            .join(' · ');
        }
      });
    }

    function setActive(idx) {
      if (!matches.length) return;
      activeIdx = (idx + matches.length) % matches.length;
      var nodes = resultsEl.querySelectorAll('.overlay-sr-quicksearch-item');
      nodes.forEach(function (node, i) {
        node.classList.toggle('is-active', i === activeIdx);
      });
      var active = nodes[activeIdx];
      if (active && active.scrollIntoView) {
        active.scrollIntoView({ block: 'nearest' });
      }
    }

    function jumpTo(idx) {
      var m = matches[idx];
      if (!m || !m.card) return;
      close();
      try {
        m.card.scrollIntoView({ behavior: 'smooth', block: 'center' });
        m.card.classList.add('overlay-sr-card-flash');
        window.setTimeout(function () {
          m.card.classList.remove('overlay-sr-card-flash');
        }, 1200);
      } catch (err) { /* ignore */ }
    }

    root.addEventListener('click', function (e) {
      var t = e.target;
      if (!t) return;
      if (t.getAttribute && t.getAttribute('data-qs-close') === '1') {
        close();
        return;
      }
      var item = t.closest ? t.closest('.overlay-sr-quicksearch-item') : null;
      if (item) {
        var i = parseInt(item.getAttribute('data-qs-idx'), 10);
        if (!isNaN(i)) jumpTo(i);
      }
    });

    if (input) {
      input.addEventListener('input', function () {
        render(input.value);
      });
    }

    window.addEventListener(
      'keydown',
      function (e) {
        var isCtrlSpace =
          (e.ctrlKey || e.metaKey) &&
          (e.code === 'Space' || e.key === ' ' || e.key === 'Spacebar');

        if (isCtrlSpace) {
          e.preventDefault();
          e.stopPropagation();
          if (isOpen()) close();
          else open();
          return;
        }

        if (!isOpen()) return;

        if (e.key === 'Escape') {
          e.preventDefault();
          close();
          return;
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          setActive(activeIdx + 1);
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          setActive(activeIdx - 1);
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          jumpTo(activeIdx);
        }
      },
      true
    );
  }

  function snipeSidePanelPayload(item) {
    var soldBadge = item.querySelector('.overlay-sr-sold-badge');
    var img = item.querySelector('.overlay-sr-card-media img');
    var table = item.querySelector(
      '.overlay-sr-face-sold-history .total-sold-table, .overlay-sr-face-sold-table'
    );
    var rows = [];
    if (table) {
      table.querySelectorAll('tr').forEach(function (tr) {
        var cells = tr.querySelectorAll('td');
        if (cells.length < 2) return;
        var daysRaw = String(cells[0].textContent || '').trim();
        var daysNum = parseInt(daysRaw.replace(/[^\d]/g, ''), 10);
        if (isHiddenSoldWindow(daysNum)) return;
        rows.push({
          days: daysRaw,
          sold: String(cells[cells.length - 1].textContent || '').trim(),
        });
      });
    }
    return {
      title: cardTitleText(item) || '',
      price: cardPriceText(item) || '',
      itemNumber: String(cardItemNumber(item) || ''),
      seller: item.dataset.overlaySrSeller || '',
      soldLabel: soldBadge ? String(soldBadge.textContent || '').trim() : '',
      imgSrc: img ? img.src : '',
      soldRows: rows,
      ebayHref: ebayListingHref(item) || '',
      at: Date.now(),
    };
  }

  function amazonTargetHref(item) {
    var href = item.dataset.overlaySrAmazon || '';
    var trigger = findAmazonSearchAction(item);
    if (!href && trigger && trigger.href) href = trigger.href;
    if (href && href !== '#' && !/#$/.test(href) && !/^javascript:/i.test(href)) return href;
    var q = cardTitleText(item);
    return q ? 'https://www.amazon.com/s?k=' + encodeURIComponent(q) : '';
  }

  /**
   * Hand the open off to the service worker so it can create the Amazon tab AND
   * open Chrome's side panel for it — sidePanel.open() needs the background,
   * and the click gesture carries through runtime.sendMessage.
   */
  function openAmazonSearch(item) {
    var href = amazonTargetHref(item);
    if (!href) return false;
    var payload = snipeSidePanelPayload(item);

    var sent = false;
    try {
      if (chrome && chrome.runtime && chrome.runtime.sendMessage) {
        chrome.runtime.sendMessage(
          { type: 'overlay-sr-open-snipe', url: href, snipe: payload },
          function () {
            void chrome.runtime.lastError;
          }
        );
        sent = true;
      }
    } catch (err) {
      sent = false;
    }

    if (!sent) window.open(href, '_blank', 'noopener');
    return true;
  }

  /* —— Right-click card menu —————————————————————————————— */

  function ebayListingHref(item) {
    var num = cardItemNumber(item);
    if (num) return 'https://www.ebay.com/itm/' + encodeURIComponent(num);
    var link = item.querySelector('a[href*="/itm/"]');
    return link ? link.href : '';
  }

  function ebaySoldHref(item) {
    var q = cardTitleText(item);
    if (!q) return '';
    return (
      'https://www.ebay.com/sch/i.html?_nkw=' +
      encodeURIComponent(q) +
      '&LH_Sold=1&LH_Complete=1'
    );
  }

  function amazonHref(item) {
    var href = item.dataset.overlaySrAmazon || '';
    if (href && href !== '#' && !/#$/.test(href) && !/^javascript:/i.test(href)) return href;
    var q = cardTitleText(item);
    return q ? 'https://www.amazon.com/s?k=' + encodeURIComponent(q) : '';
  }

  function googleShopHref(item) {
    var q = cardTitleText(item);
    return q ? 'https://www.google.com/search?tbm=shop&q=' + encodeURIComponent(q) : '';
  }

  function openTab(href) {
    if (href) window.open(href, '_blank', 'noopener');
  }

  function copyAndToast(item, text) {
    var ok = fallbackCopy(text);
    if (!ok) {
      writeClipboard(text).then(function (r) {
        flashCopyToast(item, !!r);
      });
    } else {
      flashCopyToast(item, true);
    }
  }

  var srMenuEl = null;
  var srMenuOpen = false;

  function closeCardMenu() {
    if (srMenuEl) srMenuEl.classList.remove('is-open');
    srMenuOpen = false;
  }

  function ensureCardMenu() {
    if (srMenuEl && document.body.contains(srMenuEl)) return srMenuEl;
    srMenuEl = el('div', 'overlay-sr-ctx-menu');
    srMenuEl.setAttribute('role', 'menu');
    document.body.appendChild(srMenuEl);

    document.addEventListener(
      'click',
      function (e) {
        if (srMenuOpen && (!srMenuEl || !srMenuEl.contains(e.target))) closeCardMenu();
      },
      true
    );
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeCardMenu();
    });
    window.addEventListener('scroll', closeCardMenu, true);
    window.addEventListener('resize', closeCardMenu);
    return srMenuEl;
  }

  function cardMenuActions(item) {
    return [
      {
        label: 'Copy snipe JSON',
        hint: 'title · price · item #',
        run: function () {
          copyAndToast(item, snipeCopyPayload(item));
        },
      },
      {
        label: 'Copy & search Amazon',
        hint: 'primary action',
        run: function () {
          markCardReviewed(item);
          copyAndToast(item, snipeCopyPayload(item));
          openAmazonSearch(item);
        },
      },
      { sep: true },
      {
        label: 'Copy title',
        run: function () {
          copyAndToast(item, cardTitleText(item));
        },
      },
      {
        label: 'Copy price',
        run: function () {
          copyAndToast(item, cardPriceText(item));
        },
      },
      {
        label: 'Copy item number',
        run: function () {
          copyAndToast(item, cardItemNumber(item));
        },
      },
      {
        label: 'Copy eBay link',
        run: function () {
          var h = ebayListingHref(item);
          if (h) copyAndToast(item, h);
        },
      },
      { sep: true },
      {
        label: 'Open eBay listing',
        run: function () {
          openTab(ebayListingHref(item));
        },
      },
      {
        label: 'eBay sold listings',
        hint: 'verify sell-through',
        run: function () {
          openTab(ebaySoldHref(item));
        },
      },
      {
        label: 'Search Amazon',
        run: function () {
          openAmazonSearch(item);
        },
      },
      {
        label: 'Google Shopping',
        run: function () {
          openTab(googleShopHref(item));
        },
      },
    ];
  }

  function openCardMenu(item, x, y) {
    var menu = ensureCardMenu();
    menu.innerHTML = '';

    cardMenuActions(item).forEach(function (a) {
      if (a.sep) {
        menu.appendChild(el('div', 'overlay-sr-ctx-sep'));
        return;
      }
      var btn = el('button', 'overlay-sr-ctx-item');
      btn.type = 'button';
      var lbl = el('span', 'overlay-sr-ctx-label');
      lbl.textContent = a.label;
      btn.appendChild(lbl);
      if (a.hint) {
        var hint = el('span', 'overlay-sr-ctx-hint');
        hint.textContent = a.hint;
        btn.appendChild(hint);
      }
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        closeCardMenu();
        try {
          a.run();
        } catch (err) {}
      });
      menu.appendChild(btn);
    });

    menu.classList.add('is-open');
    srMenuOpen = true;

    /* Clamp to viewport so it never spills off-screen */
    menu.style.left = '0px';
    menu.style.top = '0px';
    var rect = menu.getBoundingClientRect();
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    var left = Math.min(x, vw - rect.width - 8);
    var top = Math.min(y, vh - rect.height - 8);
    menu.style.left = Math.max(8, left) + 'px';
    menu.style.top = Math.max(8, top) + 'px';
  }

  function metaValue(lines, re) {
    for (var i = 0; i < lines.length; i += 1) {
      var m = String(lines[i] || '').match(re);
      if (m && m[1]) return String(m[1]).trim();
    }
    return '';
  }

  function findItemNumberIn(item) {
    var fromData =
      item.dataset.itemId ||
      item.getAttribute('data-item-id') ||
      item.getAttribute('data-item-number') ||
      '';
    if (fromData) return String(fromData).trim();

    var link = item.querySelector('a[href*="/itm/"]');
    if (link) {
      var m = String(link.href || '').match(/\/itm\/(\d{6,})/);
      if (m) return m[1];
    }

    var nodes = item.querySelectorAll('p, div, span');
    for (var i = 0; i < nodes.length; i += 1) {
      var t = String(nodes[i].textContent || '').trim();
      var im = t.match(/^Item Number\s*:\s*(.+)$/i);
      if (im) return String(im[1]).replace(/\D/g, '') || String(im[1]).trim();
    }
    return '';
  }

  /**
   * Stop fighting vendor markup.
   * Dump ALL vendor nodes into a hidden vault, then paint a clean vertical face:
   * image + sold badge → title → price → seller → full sold history.
   */
  function extractCardData(item) {
    var titleEl = item.querySelector('.displayed-titles');
    var title = String((titleEl && titleEl.textContent) || '')
      .replace(/\s+/g, ' ')
      .trim();

    var price = '';
    var nodes = item.querySelectorAll('p, div, span');
    for (var i = 0; i < nodes.length; i += 1) {
      var t = String(nodes[i].textContent || '').trim();
      if (!isPriceMeta(t)) continue;
      price = t.replace(/^Price\s*:\s*/i, '').trim();
      break;
    }
    if (price && price.indexOf('$') !== 0 && /^\d/.test(price)) price = '$' + price;

    var table = item.querySelector('.total-sold-table');
    var sold = parseSoldFromTable(table);

    var productImg = null;
    var mediaLink = null;
    var firstLink = item.querySelector('a[href]');
    if (firstLink) {
      var limg = firstLink.querySelector('img');
      if (limg) {
        productImg = limg;
        mediaLink = firstLink;
      }
    }
    if (!productImg) productImg = item.querySelector('img');

    var amazon = findAmazonSearchAction(item);
    var amazonHref = (amazon && amazon.href) || '';
    if (!amazonHref && title) {
      amazonHref = 'https://www.amazon.com/s?k=' + encodeURIComponent(title);
    }

    var secondary = [];
    Array.prototype.forEach.call(item.querySelectorAll('p, div, span'), function (node) {
      if (!isMetaLineNode(node)) return;
      var text = String(node.textContent || '').trim();
      if (isSecondaryMeta(text)) secondary.push(text);
    });

    var itemNumber = findItemNumberIn(item) || metaValue(secondary, /^Item Number\s*:\s*(.+)$/i);
    var seller = metaValue(secondary, /^Seller Name\s*:\s*(.+)$/i);

    return {
      title: title,
      price: price,
      sold: sold,
      seller: seller,
      itemNumber: itemNumber,
      imgSrc: productImg ? productImg.src : '',
      imgAlt: productImg ? String(productImg.alt || title) : title,
      mediaHref: mediaLink ? mediaLink.href : '',
      amazonHref: amazonHref,
      secondary: secondary,
      table: table,
    };
  }

  function sweepVendorBleed(item) {
    var dump = item.querySelector(':scope > .overlay-sr-vendor-dump');
    if (!dump) return;
    Array.prototype.slice.call(item.children).forEach(function (child) {
      if (child === dump) return;
      if (child.classList.contains('overlay-sr-face')) return;
      if (child.classList.contains('overlay-sr-card-tray')) return;
      if (child.classList.contains('overlay-sr-tray-panel')) return;
      if (child.classList.contains('overlay-sr-copy-toast')) return;
      dump.appendChild(child);
    });
  }

  var CARD_LAYOUT = 'v10';

  function unwindRebuiltCard(item) {
    var dump = item.querySelector(':scope > .overlay-sr-vendor-dump');
    if (!dump) return false;
    Array.prototype.slice.call(item.children).forEach(function (child) {
      if (child === dump) return;
      if (child.parentNode) child.parentNode.removeChild(child);
    });
    while (dump.firstChild) item.appendChild(dump.firstChild);
    if (dump.parentNode) dump.parentNode.removeChild(dump);
    item.classList.remove('overlay-sr-card', 'overlay-sr-tray-open');
    delete item.dataset.overlaySrRebuilt;
    delete item.dataset.overlaySrLayout;
    delete item.dataset.overlaySrCard;
    delete item.dataset.overlaySrClick;
    delete item.dataset.overlaySrTitle;
    delete item.dataset.overlaySrPrice;
    delete item.dataset.overlaySrAmazon;
    delete item.dataset.overlaySrItemNumber;
    delete item.dataset.overlaySrSeller;
    return true;
  }

  function rebuildCardFace(item) {
    if (!item) return;

    if (
      item.dataset.overlaySrRebuilt === '1' &&
      item.dataset.overlaySrLayout === CARD_LAYOUT
    ) {
      sweepVendorBleed(item);
      return;
    }

    if (item.dataset.overlaySrRebuilt === '1') {
      unwindRebuiltCard(item);
    }

    var data = extractCardData(item);

    var dump = el('div', 'overlay-sr-vendor-dump');
    dump.setAttribute('aria-hidden', 'true');
    dump.hidden = true;
    while (item.firstChild) dump.appendChild(item.firstChild);
    item.appendChild(dump);

    item.classList.add('overlay-sr-card');
    item.dataset.overlaySrCard = '1';
    item.dataset.overlaySrRebuilt = '1';
    item.dataset.overlaySrLayout = CARD_LAYOUT;
    item.dataset.overlaySrTitle = data.title || '';
    item.dataset.overlaySrPrice = data.price || '';
    item.dataset.overlaySrAmazon = data.amazonHref || '';
    item.dataset.overlaySrItemNumber = data.itemNumber || '';
    item.dataset.overlaySrSeller = data.seller || '';

    /* —— Vertical face (image → body → sold history) —— */
    var media = el('div', 'overlay-sr-card-media overlay-sr-face');
    if (data.imgSrc) {
      var img = document.createElement('img');
      img.src = data.imgSrc;
      img.alt = data.imgAlt || '';
      media.appendChild(img);
    } else {
      var ph = el('div', 'overlay-sr-card-media-ph');
      ph.setAttribute('aria-hidden', 'true');
      media.appendChild(ph);
    }

    var badge = el('div', 'overlay-sr-sold-badge');
    badge.textContent = formatSoldBadge(data.sold);
    media.appendChild(badge);
    item.appendChild(media);

    var body = el('div', 'overlay-sr-card-body overlay-sr-face');

    /* One identity panel: title + seller + price agree in the same owned box */
    var identity = el('div', 'overlay-sr-card-identity');

    var title = el('div', 'displayed-titles');
    title.textContent = data.title || 'Untitled listing';
    title.title = data.title || '';
    identity.appendChild(title);

    if (data.seller) {
      var seller = el('div', 'overlay-sr-seller');
      var sellerDot = el('span', 'overlay-sr-seller-dot');
      sellerDot.setAttribute('aria-hidden', 'true');
      var sellerName = el('span', 'overlay-sr-seller-name');
      sellerName.textContent = data.seller;
      seller.appendChild(sellerDot);
      seller.appendChild(sellerName);
      identity.appendChild(seller);
    }

    var priceRow = el('div', 'overlay-sr-identity-price');
    var price = el('div', 'overlay-sr-price');
    price.textContent = data.price || '—';
    priceRow.appendChild(price);
    identity.appendChild(priceRow);

    body.appendChild(identity);

    if (data.table) {
      var hist = el('div', 'overlay-sr-face-sold-history');
      var histLbl = el('div', 'overlay-sr-face-sold-label');
      histLbl.textContent = 'Sold history';
      hist.appendChild(histLbl);
      var tableClone = data.table.cloneNode(true);
      tableClone.classList.add('overlay-sr-face-sold-table');
      stripHiddenSoldRows(tableClone);
      hist.appendChild(tableClone);
      body.appendChild(hist);
    }

    item.appendChild(body);

    /* Badge must match the face table (longest-window Total Sold) — never a leftover score */
    syncSoldBadge(item, item.querySelector('.overlay-sr-face-sold-history .total-sold-table'));
    if (reviewedKeys[cardSessionKey(item)]) {
      item.classList.add('overlay-sr-reviewed');
      item.dataset.overlaySrReviewed = '1';
    }
    item.classList.add('overlay-sr-card-pending');
    watchCardReveal(item);

    ensureTrayScaffold(item);
    var panelBody = trayBodyOf(item);
    panelBody.innerHTML = '';

    if (data.secondary.length) {
      var meta = el('div', 'overlay-sr-tray-meta');
      if (data.itemNumber) {
        var idP = el('p', 'overlay-sr-meta-secondary');
        idP.textContent = 'Item Number: ' + data.itemNumber;
        meta.appendChild(idP);
      }
      data.secondary.forEach(function (line) {
        var p = el('p', 'overlay-sr-meta-secondary');
        p.textContent = line;
        meta.appendChild(p);
      });
      panelBody.appendChild(meta);
    } else if (data.itemNumber) {
      var metaOnly = el('div', 'overlay-sr-tray-meta');
      var idOnly = el('p', 'overlay-sr-meta-secondary');
      idOnly.textContent = 'Item Number: ' + data.itemNumber;
      metaOnly.appendChild(idOnly);
      panelBody.appendChild(metaOnly);
    }
  }

  function classifyMeta(item) {
    if (item) sweepVendorBleed(item);
  }

  function stripActionIconsForever(item) {
    if (!item) return;
    if (
      item.dataset.overlaySrRebuilt === '1' &&
      item.dataset.overlaySrLayout === CARD_LAYOUT
    ) {
      sweepVendorBleed(item);
      syncSoldBadge(item);
      return;
    }
    rebuildCardFace(item);
  }

  function enhanceItemCard(item) {
    if (!item) return;
    rebuildCardFace(item);
  }

  var BATCH_SIZE = 7;
  var CHUNK_SIZE = 20;
  var visibleCardCount = CHUNK_SIZE;
  var listRefreshTimer = 0;
  var listBusy = false;
  var listWatchQuietUntil = 0;
  var lastBatchFingerprint = '';
  var listObserver = null;
  var cardRevealObserver = null;

  function makeDotBreak() {
    var br = el('div', 'overlay-sr-batch-break');
    br.setAttribute('aria-hidden', 'true');
    br.innerHTML =
      '<span class="overlay-sr-batch-dot"></span>' +
      '<span class="overlay-sr-batch-dot"></span>' +
      '<span class="overlay-sr-batch-dot"></span>';
    return br;
  }

  function ensureCardRevealObserver() {
    if (cardRevealObserver) return cardRevealObserver;
    if (typeof IntersectionObserver === 'undefined') {
      cardRevealObserver = {
        observe: function (node) {
          if (node) node.classList.add('overlay-sr-card-in');
          if (node) node.classList.remove('overlay-sr-card-pending');
        },
        unobserve: function () {},
      };
      return cardRevealObserver;
    }
    cardRevealObserver = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          var node = entry.target;
          node.classList.add('overlay-sr-card-in');
          node.classList.remove('overlay-sr-card-pending');
          cardRevealObserver.unobserve(node);
        });
      },
      { root: null, rootMargin: '0px 0px -8% 0px', threshold: 0.12 }
    );
    return cardRevealObserver;
  }

  function watchCardReveal(item) {
    if (!item) return;
    ensureCardRevealObserver().observe(item);
  }

  function itemsListRoot() {
    return (
      document.getElementById('items-list') ||
      document.querySelector('#items-list-container #items-list') ||
      document.getElementById('items-list-container')
    );
  }

  function listItemNodes(list) {
    if (!list) return [];
    return Array.prototype.slice.call(list.querySelectorAll('.item'));
  }

  function scoreItem(item) {
    if (!item) return -1;
    var fromFace = parseSoldFromTable(
      item.querySelector('.overlay-sr-face-sold-history .total-sold-table')
    );
    if (fromFace && isFinite(fromFace.sold)) return fromFace.sold;
    var badge = item.querySelector('.overlay-sr-sold-badge');
    if (badge) {
      var fromBadge = parseInt(String(badge.textContent || '').replace(/[^\d]/g, ''), 10);
      if (isFinite(fromBadge)) return fromBadge;
    }
    var chipNum = item.querySelector('.overlay-sr-sold-chip-num');
    if (chipNum) {
      var fromChip = parseInt(String(chipNum.textContent || '').replace(/[^\d]/g, ''), 10);
      if (isFinite(fromChip)) return fromChip;
    }
    var parsed = parseSoldFromTable(item.querySelector('.total-sold-table'));
    return parsed && isFinite(parsed.sold) ? parsed.sold : -1;
  }

  function stampSoldScore(item) {
    var score = scoreItem(item);
    if (score < 0) score = 0;
    /* Lock after first real score so vendor table flicker cannot re-sort forever */
    var prev = parseInt(item.dataset.overlaySrSoldScore, 10);
    if (
      item.dataset.overlaySrScoreLocked === '1' &&
      isFinite(prev) &&
      prev >= 0
    ) {
      return prev;
    }
    item.dataset.overlaySrSoldScore = String(score);
    if (score > 0) item.dataset.overlaySrScoreLocked = '1';
    return score;
  }

  function unlockSoldScores(list) {
    listItemNodes(list).forEach(function (item) {
      delete item.dataset.overlaySrScoreLocked;
      delete item.dataset.overlaySrSoldScore;
    });
  }

  function cardKey(card) {
    return (
      card.dataset.itemId ||
      card.getAttribute('data-item-id') ||
      card.id ||
      card.querySelector('a[href]') && card.querySelector('a[href]').href ||
      ''
    );
  }

  function batchFingerprint(cards) {
    return cards
      .map(function (c) {
        return cardKey(c) + ':' + (c.dataset.overlaySrSoldScore || '0');
      })
      .join(',');
  }

  function quietListWatch(ms) {
    listWatchQuietUntil = Date.now() + (ms || 400);
  }

  function isOverlayListChrome(node) {
    if (!node || node.nodeType !== 1) return false;
    var cls = node.classList;
    return !!(
      cls.contains('overlay-sr-batch') ||
      cls.contains('overlay-sr-batch-break') ||
      cls.contains('overlay-sr-list-chrome') ||
      cls.contains('overlay-sr-show-more') ||
      cls.contains('overlay-sr-sold-chip') ||
      cls.contains('overlay-sr-card-sold') ||
      cls.contains('overlay-sr-card-tray') ||
      cls.contains('overlay-sr-tray-panel')
    );
  }

  function stripShowMore(list) {
    var node = document.getElementById('overlay-sr-show-more');
    if (node && node.parentNode) node.parentNode.removeChild(node);
    if (list) {
      list.querySelectorAll('.overlay-sr-show-more').forEach(function (n) {
        if (n.parentNode) n.parentNode.removeChild(n);
      });
    }
  }

  function applyCardWindow(list) {
    if (!list) return;
    stripShowMore(list);

    var cards = listItemNodes(list);
    var total = cards.length;
    if (visibleCardCount > total) visibleCardCount = total;

    var cardIndex = 0;
    Array.prototype.forEach.call(list.children, function (node) {
      if (!node || node.nodeType !== 1) return;
      if (node.id === 'overlay-sr-show-more' || node.classList.contains('overlay-sr-show-more')) {
        return;
      }
      var isCard =
        node.classList.contains('item') || node.classList.contains('overlay-sr-card');
      var isBreak = node.classList.contains('overlay-sr-batch-break');
      if (isCard) {
        if (cardIndex < visibleCardCount) {
          node.classList.remove('overlay-sr-card-collapsed');
        } else {
          node.classList.add('overlay-sr-card-collapsed');
        }
        cardIndex += 1;
      } else if (isBreak) {
        if (cardIndex >= visibleCardCount) {
          node.classList.add('overlay-sr-card-collapsed');
        } else {
          node.classList.remove('overlay-sr-card-collapsed');
        }
      }
    });

    if (visibleCardCount >= total || total === 0) {
      updateSessionPulse();
      return;
    }

    var left = total - visibleCardCount;
    var wrap = el('div', 'overlay-sr-show-more');
    wrap.id = 'overlay-sr-show-more';

    var fade = el('div', 'overlay-sr-show-more-fade');
    fade.setAttribute('aria-hidden', 'true');
    wrap.appendChild(fade);

    var btn = el('button', 'overlay-sr-show-more-btn');
    btn.type = 'button';
    btn.textContent = 'Show more';
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      visibleCardCount = Math.min(total, visibleCardCount + CHUNK_SIZE);
      applyCardWindow(list);
      showToast(
        'Showing ' +
          Math.min(visibleCardCount, total) +
          ' of ' +
          total +
          ' results',
        'ok'
      );
      var next = list.querySelector(
        '.overlay-sr-card:not(.overlay-sr-card-collapsed), .item:not(.overlay-sr-card-collapsed)'
      );
      /* Keep focus near the reveal edge */
      var all = listItemNodes(list);
      var revealAt = Math.max(0, visibleCardCount - CHUNK_SIZE);
      if (all[revealAt]) {
        all[revealAt].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        watchCardReveal(all[revealAt]);
      }
      void next;
    });

    var hint = el('div', 'overlay-sr-show-more-hint');
    hint.textContent =
      left + ' more result' + (left === 1 ? '' : 's') + ' · next ' + Math.min(CHUNK_SIZE, left);

    wrap.appendChild(btn);
    wrap.appendChild(hint);
    list.appendChild(wrap);
    updateSessionPulse();
  }

  function mutationTouchesResultItem(node) {
    if (!node || node.nodeType !== 1) return false;
    if (isOverlayListChrome(node)) return false;
    if (node.classList.contains('item')) return true;
    return !!(node.querySelector && node.querySelector(':scope > .item, .item'));
  }

  function regroupIntoBatches(list) {
    if (!list || listBusy) return;
    listBusy = true;
    quietListWatch(900);
    try {
      var cards = listItemNodes(list);
      cards.forEach(stampSoldScore);
      cards.sort(function (a, b) {
        var sb = parseInt(b.dataset.overlaySrSoldScore, 10) || 0;
        var sa = parseInt(a.dataset.overlaySrSoldScore, 10) || 0;
        return sb - sa;
      });

      var fp = batchFingerprint(cards);
      if (fp === lastBatchFingerprint) {
        cards.forEach(function (card) {
          syncSoldBadge(card);
        });
        applyCardWindow(list);
        return;
      }
      lastBatchFingerprint = fp;

      /* Unwrap first so removing wrappers never deletes cards */
      cards.forEach(function (card) {
        card.classList.remove('overlay-sr-card-collapsed');
        card.removeAttribute('hidden');
        list.appendChild(card);
      });
      list.querySelectorAll('.overlay-sr-batch, .overlay-sr-batch-break').forEach(function (n) {
        if (n.parentNode) n.parentNode.removeChild(n);
      });
      if (!cards.length) return;

      /* Three-dot gap between every card — in the flow, never overlaid */
      for (var i = 0; i < cards.length; i += 1) {
        if (i > 0) {
          var br = makeDotBreak();
          if (i % BATCH_SIZE === 0) br.classList.add('overlay-sr-batch-break-roomy');
          list.appendChild(br);
        }
        syncSoldBadge(cards[i]);
        list.appendChild(cards[i]);
        watchCardReveal(cards[i]);
      }
      applyCardWindow(list);
    } finally {
      listBusy = false;
      quietListWatch(900);
    }
  }

  function stripListChrome() {
    var chrome = document.getElementById('overlay-sr-list-chrome');
    if (chrome && chrome.parentNode) chrome.parentNode.removeChild(chrome);
  }

  function wireCardClick(item) {
    if (!item || item.dataset.overlaySrClick === '1') return;
    item.dataset.overlaySrClick = '1';
    item.setAttribute('role', 'link');
    item.setAttribute(
      'aria-label',
      'Copy snipe title, price, and item number, then search Amazon'
    );
    item.tabIndex = 0;
    item.style.cursor = 'pointer';

    item.addEventListener('selectstart', function (e) {
      if (
        e.target &&
        e.target.closest &&
        e.target.closest('.overlay-sr-tray-panel, .overlay-sr-face-sold-history')
      ) {
        return;
      }
      e.preventDefault();
    });

    function openPrimary(e) {
      if (e) {
        if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
        if (
          e.target &&
          e.target.closest &&
          e.target.closest('.overlay-sr-card-tray, .overlay-sr-tray-panel, .overlay-sr-tray-tab')
        ) {
          return;
        }
        if (e.type === 'keydown') e.preventDefault();
        if (e.type === 'click') {
          e.preventDefault();
          e.stopPropagation();
        }
      }
      /* Acting on a card = reviewed, regardless of whether the OS clipboard
         accepted the write (execCommand is flaky on extension pages). */
      markCardReviewed(item);
      /* Copy MUST win the user-gesture before opening a tab */
      var payload = snipeCopyPayload(item);
      var copied = fallbackCopy(payload);
      if (!copied) {
        writeClipboard(payload).then(function (ok) {
          showToast(ok ? 'Snipe JSON copied' : 'Opened — copy blocked by browser', ok ? 'ok' : 'fail');
        });
      } else {
        showToast('Snipe JSON copied', 'ok');
      }
      openAmazonSearch(item);
    }

    item.addEventListener('click', openPrimary, true);
    item.addEventListener('keydown', openPrimary);

    item.addEventListener('contextmenu', function (e) {
      if (
        e.target &&
        e.target.closest &&
        e.target.closest('.overlay-sr-card-tray, .overlay-sr-tray-panel, .overlay-sr-tray-tab')
      ) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      openCardMenu(item, e.clientX, e.clientY);
    });
  }

  function enhanceAllCards() {
    document
      .querySelectorAll('#items-list .item, #items-list-container .item')
      .forEach(function (item) {
        enhanceItemCard(item);
        stampSoldScore(item);
        wireCardClick(item);
        stripActionIconsForever(item);
      });
  }

  function refreshResultList(resetScores) {
    if (listBusy) return;
    var list = itemsListRoot();
    if (!list) return;
    if (resetScores) {
      unlockSoldScores(list);
      lastBatchFingerprint = '';
      visibleCardCount = CHUNK_SIZE;
    }
    listBusy = true;
    try {
      enhanceAllCards();
    } finally {
      listBusy = false;
    }
    stripListChrome();
    regroupIntoBatches(list);
    window.setTimeout(function () {
      document.querySelectorAll('.overlay-sr-card').forEach(stripActionIconsForever);
    }, 0);
    window.setTimeout(function () {
      document.querySelectorAll('.overlay-sr-card').forEach(stripActionIconsForever);
    }, 250);
  }

  function watchResultCards() {
    refreshResultList(true);
    var list = document.getElementById('items-list');
    if (!list) list = itemsListRoot();
    if (!list || list.dataset.overlaySrWatch === '1') return;
    list.dataset.overlaySrWatch = '1';

    listObserver = new MutationObserver(function (mutations) {
      var meaningful = false;
      var dirtyCards = [];
      for (var i = 0; i < mutations.length; i += 1) {
        var m = mutations[i];
        if (m.type !== 'childList') continue;
        Array.prototype.forEach.call(m.addedNodes || [], function (n) {
          if (mutationTouchesResultItem(n)) meaningful = true;
          if (!n || n.nodeType !== 1) return;
          var card = null;
          if (n.classList && n.classList.contains('item')) card = n;
          else if (n.querySelector) {
            var nested = n.querySelector('.item');
            if (nested) card = nested;
          }
          if (!card && n.closest) {
            card = n.closest('.item');
          }
          if (card && dirtyCards.indexOf(card) < 0) dirtyCards.push(card);
        });
        Array.prototype.forEach.call(m.removedNodes || [], function (n) {
          if (!n || n.nodeType !== 1) return;
          if (isOverlayListChrome(n)) return;
          if (n.classList.contains('item') || n.classList.contains('overlay-sr-batch')) {
            meaningful = true;
          }
        });
      }

      /* Never drop vendor paint during quiet — rebuild raw .item nodes immediately */
      if (dirtyCards.length && !listBusy) {
        dirtyCards.forEach(function (card) {
          enhanceItemCard(card);
          stampSoldScore(card);
          wireCardClick(card);
          stripActionIconsForever(card);
        });
      }

      if (!meaningful) return;
      if (listRefreshTimer) clearTimeout(listRefreshTimer);
      listRefreshTimer = setTimeout(function () {
        listRefreshTimer = 0;
        if (listBusy) return;
        /* If still in quiet, wait until quiet ends then refresh */
        var wait = Math.max(0, listWatchQuietUntil - Date.now());
        if (wait > 0) {
          listRefreshTimer = setTimeout(function () {
            listRefreshTimer = 0;
            if (!listBusy) refreshResultList(false);
          }, wait + 40);
          return;
        }
        refreshResultList(false);
      }, 400);
    });
    listObserver.observe(list, { childList: true, subtree: true });

    window.setInterval(function () {
      if (document.hidden || listBusy) return;
      /* Catch cards that appeared while observer was quiet / busy */
      document
        .querySelectorAll('#items-list .item, #items-list-container .item')
        .forEach(function (item) {
          if (item.dataset.overlaySrRebuilt !== '1') {
            enhanceItemCard(item);
            stampSoldScore(item);
            wireCardClick(item);
          } else {
            stripActionIconsForever(item);
          }
        });
    }, 600);

    document.addEventListener(
      'mousedown',
      function (e) {
        var open = document.querySelector('.overlay-sr-card.overlay-sr-tray-open');
        if (!open) return;
        if (open.contains(e.target)) return;
        open.classList.remove('overlay-sr-tray-open');
        var t = open.querySelector('.overlay-sr-tray-tab');
        if (t) t.setAttribute('aria-expanded', 'false');
      },
      true
    );

    ['apply_filters', 'clear_items'].forEach(function (id) {
      var btn = document.getElementById(id);
      if (!btn || btn.dataset.overlaySrCapReset === '1') return;
      btn.dataset.overlaySrCapReset = '1';
      btn.addEventListener('click', function () {
        setTimeout(function () {
          refreshResultList(true);
        }, 160);
      });
    });
  }

  function boot() {
    try {
      try {
        if (window.__overlayPageSplash) {
          window.__overlayPageSplash.show(
            'Loading results…',
            'Pulling your scanned listings into view.'
          );
        }
      } catch (err) { /* ignore */ }

      document.body.classList.add('overlay-scanner-results');
      buildHeader();
      layoutFilters();
      layoutResults();
      relabelButtons();
      ensureScannerSidebar();
      ensureHunterCta();
      ensureIntelligenceUi();
      watchResultCards();
      ensureLiveMirror();
      document.body.classList.add('overlay-sr-ready');

      window.setTimeout(function () {
        refreshResultList(false);
        try {
          if (window.__overlayPageSplash) window.__overlayPageSplash.hide(120);
        } catch (err) { /* ignore */ }
      }, 480);

      /* Vendor paints results async after storage — catch late waves */
      window.setTimeout(function () {
        refreshResultList(false);
      }, 800);
      window.setTimeout(function () {
        refreshResultList(false);
      }, 2200);
    } catch (err) {
      if (typeof console !== 'undefined' && console.error) {
        console.error('[overlay scanner-results]', err);
      }
      try {
        if (window.__overlayPageSplash) window.__overlayPageSplash.hide(0);
      } catch (e2) { /* ignore */ }
    }
  }

  /**
   * Live-mirror scan listings into the results list while a scan is running.
   * Vendor only dumps `_k243b915c` when extract finishes — mid-scan we read
   * `_overlay_sr_live_items`, which fills as each purchase-history hop opens.
   */
  var ITEMS_KEY = '_k243b915c';
  var LIVE_ITEMS_KEY = '_overlay_sr_live_items';
  var RUN_KEY = '_k491f1015';
  var LIVE_MIRROR_KEY = '_overlay_sr_live_mirror';
  var mirrorBusy = false;
  var mirrorLastCount = -1;
  var mirrorToastHostId = 'overlay-sr-live-toast';

  function mirrorItemId(item) {
    if (!item) return '';
    return String(
      item.itemNumber ||
        item.itemId ||
        item.id ||
        item.legacyItemId ||
        ''
    ).replace(/\D/g, '');
  }

  function mirrorItemTitle(item) {
    if (!item || typeof item !== 'object') return '';
    var keys = [
      'title',
      'Title',
      'name',
      'itemTitle',
      'listingTitle',
      'productTitle',
      'item_title',
    ];
    for (var i = 0; i < keys.length; i++) {
      var v = item[keys[i]];
      if (v != null && String(v).trim()) {
        return String(v).replace(/\s+/g, ' ').trim();
      }
    }
    return '';
  }

  function mirrorSoldWindows(item) {
    if (!item) return [];
    var keys = [
      [1, 'totalSoldIn1'],
      [3, 'totalSoldIn3'],
      [7, 'totalSoldIn7'],
      [14, 'totalSoldIn14'],
      [30, 'totalSoldIn30'],
      [60, 'totalSoldIn60'],
      [90, 'totalSoldIn90'],
    ];
    var rows = [];
    keys.forEach(function (pair) {
      var n = Number(item[pair[1]]);
      if (!isFinite(n) || n < 0) return;
      rows.push({ days: pair[0], sold: n });
    });
    if (!rows.length && isFinite(Number(item.totalSold))) {
      rows.push({ days: 30, sold: Number(item.totalSold) });
    }
    return rows;
  }

  function buildMirrorSoldTable(item) {
    var rows = mirrorSoldWindows(item);
    if (!rows.length) return '';
    var html =
      '<table class="total-sold-table"><thead><tr><th>Last X Days</th><th>Total Sold</th></tr></thead><tbody>';
    rows.forEach(function (r) {
      html +=
        '<tr><td>' +
        r.days +
        '</td><td>' +
        r.sold +
        '</td></tr>';
    });
    html += '</tbody></table>';
    return html;
  }

  function buildMirrorCard(item) {
    var id = mirrorItemId(item);
    var title = mirrorItemTitle(item) || 'Listing';
    var price = String((item && (item.price || item.currentPrice)) || '').trim();
    if (price && price.indexOf('$') !== 0 && /\d/.test(price)) price = '$' + price;
    var seller = String(
      (item && (item.username || item.seller || item.sellerName)) || ''
    ).trim();
    var img = String(
      (item && (item.image || item.imageUrl || item.img || (item.imageUrls && item.imageUrls[0]))) ||
        ''
    ).trim();
    var href = id
      ? 'https://www.ebay.com/itm/' + id
      : String((item && (item.url || item.link)) || '#').trim();

    var card = el('div', 'item');
    card.dataset.overlaySrMirror = '1';
    if (id) card.dataset.itemId = id;

    var info = el('div', 'item-info');
    if (img) {
      var a = document.createElement('a');
      a.href = href;
      a.target = '_blank';
      a.rel = 'noopener';
      var im = document.createElement('img');
      im.src = img;
      im.alt = title;
      a.appendChild(im);
      info.appendChild(a);
    }

    var titleEl = el('div', 'displayed-titles');
    titleEl.textContent = title;
    info.appendChild(titleEl);

    if (price) {
      var p = document.createElement('p');
      p.textContent = 'Price: ' + price;
      info.appendChild(p);
    }
    if (seller) {
      var s = document.createElement('p');
      s.textContent = 'Seller Name: ' + seller;
      info.appendChild(s);
    }
    if (id) {
      var n = document.createElement('p');
      n.textContent = 'Item Number: ' + id;
      info.appendChild(n);
    }

    var tableWrap = document.createElement('div');
    tableWrap.innerHTML = buildMirrorSoldTable(item);
    if (tableWrap.firstChild) info.appendChild(tableWrap.firstChild);

    card.appendChild(info);
    return card;
  }

  function showMirrorToast(title, text) {
    if (!title) return;
    var host = document.getElementById(mirrorToastHostId);
    if (!host) {
      host = el('div', 'overlay-sr-toast-host');
      host.id = mirrorToastHostId;
      document.body.appendChild(host);
    }
    var node = host.querySelector('.overlay-sr-toast.is-live');
    if (!node) {
      node = el('div', 'overlay-sr-toast is-live is-in');
      node.innerHTML =
        '<div class="overlay-sr-toast-bar"></div>' +
        '<div class="overlay-sr-toast-text"></div>';
      host.appendChild(node);
    }
    var textEl = node.querySelector('.overlay-sr-toast-text');
    if (textEl) {
      textEl.textContent = title + (text ? ' — ' + text : '');
    }
  }

  function hideMirrorToast() {
    var host = document.getElementById(mirrorToastHostId);
    if (host) host.innerHTML = '';
  }

  function knownDomItemIds(list) {
    var map = Object.create(null);
    listItemNodes(list).forEach(function (card) {
      var id =
        card.dataset.itemId ||
        card.dataset.overlaySrItemNumber ||
        cardItemNumber(card) ||
        '';
      id = String(id).replace(/\D/g, '');
      if (id) map[id] = card;
      var t = cardTitleText(card);
      if (t) map['t:' + t.toLowerCase()] = card;
    });
    return map;
  }

  function syncMirrorFromItems(items, running) {
    if (mirrorBusy) return;
    var list = itemsListRoot();
    if (!list) return;

    items = Array.isArray(items) ? items : [];

    /* Stay silent until there is something real to show */
    if (!items.length) {
      hideMirrorToast();
      mirrorLastCount = 0;
      return;
    }

    var known = knownDomItemIds(list);
    var added = 0;
    var lastTitle = '';

    mirrorBusy = true;
    try {
      items.forEach(function (item) {
        var id = mirrorItemId(item);
        var title = mirrorItemTitle(item);
        if (id && known[id]) return;
        if (title && known['t:' + title.toLowerCase()]) return;

        var card = buildMirrorCard(item);
        list.appendChild(card);
        enhanceItemCard(card);
        stampSoldScore(card);
        wireCardClick(card);
        stripActionIconsForever(card);
        watchCardReveal(card);
        added += 1;
        lastTitle = title;
        if (id) known[id] = card;
        if (title) known['t:' + title.toLowerCase()] = card;
      });

      if (added > 0) {
        var countEl = document.getElementById('total_results');
        if (countEl) {
          countEl.textContent = String(items.length) + ' results';
        }
        if (lastTitle) {
          showMirrorToast('Grabbed ' + lastTitle, items.length + ' listings');
        }
        quietListWatch(200);
        refreshResultList(false);
      }
      mirrorLastCount = items.length;
    } finally {
      mirrorBusy = false;
    }
  }

  function readMirrorState(cb) {
    try {
      chrome.storage.local.get(
        [ITEMS_KEY, LIVE_ITEMS_KEY, RUN_KEY, LIVE_MIRROR_KEY],
        function (data) {
          if (chrome.runtime.lastError) {
            cb([], false, false);
            return;
          }
          var vendor = (data && data[ITEMS_KEY]) || [];
          var liveItems = (data && data[LIVE_ITEMS_KEY]) || [];
          if (!Array.isArray(vendor)) vendor = [];
          if (!Array.isArray(liveItems)) liveItems = [];

          var byId = Object.create(null);
          var items = [];

          function upsert(it) {
            if (!it || typeof it !== 'object') return;
            var id = mirrorItemId(it);
            if (id && byId[id] != null) {
              var cur = items[byId[id]] || {};
              var merged = {};
              Object.keys(cur).forEach(function (k) {
                merged[k] = cur[k];
              });
              Object.keys(it).forEach(function (k) {
                merged[k] = it[k];
              });
              items[byId[id]] = merged;
              return;
            }
            if (id) byId[id] = items.length;
            items.push(it);
          }

          /* Progressive mid-scan bag first, then vendor end-dump enrichment */
          liveItems.forEach(upsert);
          vendor.forEach(upsert);

          cb(
            items,
            !!(data && data[RUN_KEY]),
            !!(data && data[LIVE_MIRROR_KEY])
          );
        }
      );
    } catch (err) {
      cb([], false, false);
    }
  }

  function ensureLiveMirror() {
    if (document.documentElement.dataset.overlaySrLiveMirror === '1') return;
    document.documentElement.dataset.overlaySrLiveMirror = '1';

    function tickMirror() {
      readMirrorState(function (items, running, live) {
        /* Never mirror / toast before a scan has produced listings */
        if (!items.length) {
          hideMirrorToast();
          return;
        }
        var list = itemsListRoot();
        var domCount = listItemNodes(list).length;
        var should =
          running ||
          live ||
          (domCount === 0 && items.length > 0) ||
          items.length > domCount;
        if (!should) return;
        syncMirrorFromItems(items, running || live);
      });
    }

    tickMirror();

    try {
      chrome.storage.onChanged.addListener(function (changes, area) {
        if (area !== 'local') return;
        if (
          !changes[ITEMS_KEY] &&
          !changes[LIVE_ITEMS_KEY] &&
          !changes[RUN_KEY] &&
          !changes[LIVE_MIRROR_KEY]
        ) {
          return;
        }
        tickMirror();
      });
    } catch (err) { /* ignore */ }

    window.setInterval(function () {
      if (document.hidden) return;
      tickMirror();
    }, 900);
  }

  /* Splash as early as this script runs */
  try {
    if (window.__overlayPageSplash) {
      window.__overlayPageSplash.show(
        'Loading results…',
        'Pulling your scanned listings into view.'
      );
    }
  } catch (err) { /* ignore */ }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
