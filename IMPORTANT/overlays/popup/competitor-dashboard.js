/**
 * Overlay: Competitor Research — More Options seller dashboard.
 * Syncs seller list with vendor storage key _k4f0b58eb + #competitorInput.
 * Metadata (star/flag/feedback/scrape) lives in _overlay_competitor_meta.
 */
(function () {
  var VENDOR_LIST_KEY = '_k4f0b58eb';
  var META_KEY = '_overlay_competitor_meta';
  var PREFS_KEY = '_overlay_competitor_dash_prefs';
  var STALE_MS = 7 * 24 * 60 * 60 * 1000;
  var HIGH_FB = 5000;
  var TOP_FB = 10000;
  var MID_FB = 1000;
  var LOW_FB = 1000;

  var state = {
    sellers: [],
    meta: {},
    selected: {},
    lastClickedIndex: -1,
    search: '',
    filters: {},
    sortBy: 'feedback',
    sortDir: 'desc',
    cols: 6,
    rows: 15,
    page: 1,
    open: false,
    syncing: false,
    indexMode: 'global',
  };

  var toastTimer = null;
  var els = {};

  function svgIcon(name, sizeClass) {
    var paths = {
      plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
      download:
        '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>' +
        '<polyline points="7 10 12 15 17 10"/>' +
        '<line x1="12" x2="12" y1="15" y2="3"/>',
      arrowUpDown:
        '<path d="m21 16-4 4-4-4"/><path d="M17 20V4"/>' +
        '<path d="m3 8 4-4 4 4"/><path d="M7 4v16"/>',
      arrowDown: '<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>',
      arrowUp: '<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
      layout:
        '<rect width="7" height="7" x="3" y="3" rx="1"/>' +
        '<rect width="7" height="7" x="14" y="3" rx="1"/>' +
        '<rect width="7" height="7" x="14" y="14" rx="1"/>' +
        '<rect width="7" height="7" x="3" y="14" rx="1"/>',
      chevronDown: '<path d="m6 9 6 6 6-6"/>',
      x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
      star:
        '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
      flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" x2="4" y1="22" y2="15"/>',
      trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
      sliders:
        '<line x1="4" x2="4" y1="21" y2="14"/><line x1="4" x2="4" y1="10" y2="3"/>' +
        '<line x1="12" x2="12" y1="21" y2="12"/><line x1="12" x2="12" y1="8" y2="3"/>' +
        '<line x1="20" x2="20" y1="21" y2="16"/><line x1="20" x2="20" y1="12" y2="3"/>' +
        '<line x1="2" x2="6" y1="14" y2="14"/><line x1="10" x2="14" y1="8" y2="8"/>' +
        '<line x1="18" x2="22" y1="16" y2="16"/>',
      chevronLeft: '<path d="m15 18-6-6 6-6"/>',
      chevronRight: '<path d="m9 18 6-6-6-6"/>',
    };
    var cls = 'overlay-cr-ico' + (sizeClass ? ' ' + sizeClass : '');
    return (
      '<svg class="' +
      cls +
      '" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" aria-hidden="true">' +
      (paths[name] || '') +
      '</svg>'
    );
  }

  function openModal() {
    state.open = true;
    if (els.modal) els.modal.classList.add('is-open');
    document.body.classList.add('overlay-cr-modal-open');
    persistPrefs();
    pullFromTextareaOrStorage(function () {
      render();
      if (els.search) {
        setTimeout(function () {
          els.search.focus();
        }, 30);
      }
    });
  }

  function closeModal() {
    state.open = false;
    if (els.modal) els.modal.classList.remove('is-open');
    document.body.classList.remove('overlay-cr-modal-open');
    persistPrefs();
  }

  function normName(name) {
    return String(name || '')
      .trim()
      .replace(/^@/, '');
  }

  function metaKey(name) {
    return normName(name).toLowerCase();
  }

  function getMeta(name) {
    var k = metaKey(name);
    return state.meta[k] || { starred: false, flagged: false, feedback: 0, lastScraped: 0 };
  }

  function ensureMeta(name) {
    var k = metaKey(name);
    if (!state.meta[k]) {
      state.meta[k] = { starred: false, flagged: false, feedback: 0, lastScraped: 0 };
    }
    return state.meta[k];
  }

  function scrapeStatus(m) {
    if (!m.lastScraped) return 'never';
    return Date.now() - m.lastScraped > STALE_MS ? 'stale' : 'fresh';
  }

  function tierOf(m) {
    var fb = Number(m.feedback) || 0;
    if (fb >= TOP_FB) return 'top';
    if (fb >= MID_FB) return 'mid';
    return 'rest';
  }

  function showToast(msg, kind) {
    var el = document.getElementById('overlay-cr-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'overlay-cr-toast';
      el.setAttribute('role', 'status');
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.remove('is-visible', 'is-warn');
    if (kind === 'warn') el.classList.add('is-warn');
    void el.offsetWidth;
    el.classList.add('is-visible');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove('is-visible');
    }, 2400);
  }

  function parseNames(text) {
    var seen = {};
    var out = [];
    String(text || '')
      .split(/[\r\n,]+/)
      .forEach(function (part) {
        var n = normName(part);
        if (!n) return;
        var k = n.toLowerCase();
        if (seen[k]) return;
        seen[k] = true;
        out.push(n);
      });
    return out;
  }

  function readTextarea() {
    var ta = document.getElementById('competitorInput');
    return ta ? parseNames(ta.value) : [];
  }

  function writeTextarea(names) {
    var ta = document.getElementById('competitorInput');
    if (!ta) return;
    state.syncing = true;
    ta.value = names.join('\n');
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    ta.dispatchEvent(new Event('change', { bubbles: true }));
    setTimeout(function () {
      state.syncing = false;
    }, 0);
  }

  function persistList(names, done) {
    state.sellers = names.slice();
    writeTextarea(names);
    var payload = {};
    payload[VENDOR_LIST_KEY] = names;
    chrome.storage.local.set(payload, function () {
      if (done) done();
    });
  }

  function persistMeta(done) {
    var payload = {};
    payload[META_KEY] = state.meta;
    chrome.storage.local.set(payload, done || function () {});
  }

  function persistPrefs() {
    var payload = {};
    payload[PREFS_KEY] = {
      cols: state.cols,
      rows: state.rows,
      sortBy: state.sortBy,
      sortDir: state.sortDir,
      open: state.open,
      filters: state.filters,
      indexMode: state.indexMode,
    };
    chrome.storage.local.set(payload);
  }

  function selectedCount() {
    return Object.keys(state.selected).filter(function (k) {
      return state.selected[k];
    }).length;
  }

  function clearSelection() {
    state.selected = {};
    state.lastClickedIndex = -1;
  }

  function applyFiltersClean() {
    var q = state.search.trim().toLowerCase();
    var hasTier = state.filters.top || state.filters.mid || state.filters.rest;
    var hasScrape = state.filters.never || state.filters.stale || state.filters.fresh;

    var list = state.sellers.filter(function (name) {
      var m = getMeta(name);
      if (q && name.toLowerCase().indexOf(q) === -1) return false;

      if (hasTier) {
        var t = tierOf(m);
        if (
          !(
            (state.filters.top && t === 'top') ||
            (state.filters.mid && t === 'mid') ||
            (state.filters.rest && t === 'rest')
          )
        ) {
          return false;
        }
      }

      if (hasScrape) {
        var st = scrapeStatus(m);
        if (
          !(
            (state.filters.never && st === 'never') ||
            (state.filters.stale && st === 'stale') ||
            (state.filters.fresh && st === 'fresh')
          )
        ) {
          return false;
        }
      }

      if (state.filters.highFb && (Number(m.feedback) || 0) < HIGH_FB) return false;
      if (state.filters.lowFb && (Number(m.feedback) || 0) >= LOW_FB) return false;
      if (state.filters.flagged && !m.flagged) return false;
      if (state.filters.starred && !m.starred) return false;
      return true;
    });

    var dir = state.sortDir === 'asc' ? 1 : -1;
    list.sort(function (a, b) {
      var ma = getMeta(a);
      var mb = getMeta(b);
      var cmp = 0;
      switch (state.sortBy) {
        case 'name':
          cmp = a.toLowerCase().localeCompare(b.toLowerCase());
          break;
        case 'index':
          cmp = state.sellers.indexOf(a) - state.sellers.indexOf(b);
          break;
        case 'starred':
          cmp = (ma.starred ? 1 : 0) - (mb.starred ? 1 : 0);
          break;
        case 'flagged':
          cmp = (ma.flagged ? 1 : 0) - (mb.flagged ? 1 : 0);
          break;
        case 'scraped':
          cmp = (ma.lastScraped || 0) - (mb.lastScraped || 0);
          break;
        case 'feedback':
        default:
          cmp = (Number(ma.feedback) || 0) - (Number(mb.feedback) || 0);
          break;
      }
      if (cmp === 0) cmp = a.toLowerCase().localeCompare(b.toLowerCase());
      return cmp * dir;
    });

    return list;
  }

  function pageSize() {
    return Math.max(1, state.cols * state.rows);
  }

  function pageSlice(list) {
    var size = pageSize();
    var pages = Math.max(1, Math.ceil(list.length / size));
    if (state.page > pages) state.page = pages;
    if (state.page < 1) state.page = 1;
    var start = (state.page - 1) * size;
    return {
      items: list.slice(start, start + size),
      total: list.length,
      pages: pages,
      start: start,
    };
  }

  function renderBulk() {
    var n = selectedCount();
    els.bulk.classList.toggle('is-visible', n > 0);
    els.bulkCount.textContent = n + ' selected';
  }

  function renderGrid() {
    var list = applyFiltersClean();
    var page = pageSlice(list);
    els.count.textContent =
      list.length === state.sellers.length
        ? list.length.toLocaleString()
        : list.length.toLocaleString() + '/' + state.sellers.length.toLocaleString();
    els.count.title =
      list.length.toLocaleString() +
      ' of ' +
      state.sellers.length.toLocaleString() +
      ' sellers';

    var footerMeta = document.getElementById('overlay-cr-footer-meta');
    if (footerMeta) {
      footerMeta.textContent =
        'Showing ' +
        page.items.length +
        ' · ' +
        state.cols +
        '×' +
        state.rows +
        ' grid · ' +
        selectedCount() +
        ' selected';
    }

    els.grid.style.gridTemplateColumns = 'repeat(' + state.cols + ', minmax(0, 1fr))';
    els.grid.innerHTML = '';

    if (!page.items.length) {
      var empty = document.createElement('div');
      empty.className = 'overlay-cr-empty';
      empty.textContent = state.sellers.length
        ? 'No sellers match the current search / filters.'
        : 'No sellers yet — search or paste names, then tap +.';
      els.grid.appendChild(empty);
    } else {
      page.items.forEach(function (name, i) {
        var absIndex = page.start + i;
        var globalIndex = state.sellers.indexOf(name);
        var displayIndex =
          state.indexMode === 'page'
            ? absIndex + 1
            : globalIndex >= 0
              ? globalIndex + 1
              : absIndex + 1;
        var m = getMeta(name);
        var k = metaKey(name);
        var cell = document.createElement('div');
        cell.className = 'overlay-cr-cell';
        cell.dataset.name = name;
        cell.dataset.k = k;
        if (state.selected[k]) cell.classList.add('is-selected');
        if (m.starred) cell.classList.add('is-starred');
        if (m.flagged) cell.classList.add('is-flagged');

        cell.innerHTML =
          '<span class="overlay-cr-idx">' +
          displayIndex +
          '.</span>' +
          '<span class="overlay-cr-name" title="' +
          escapeAttr(name) +
          '"></span>' +
          '<span class="overlay-cr-cell-actions">' +
          '<button type="button" class="overlay-cr-mini overlay-cr-star' +
          (m.starred ? ' is-on' : '') +
          '" title="Star" data-act="star">' +
          svgIcon('star', 'overlay-cr-ico-sm') +
          '</button>' +
          '<button type="button" class="overlay-cr-mini overlay-cr-flag' +
          (m.flagged ? ' is-flag-on' : '') +
          '" title="Flag" data-act="flag">' +
          svgIcon('flag', 'overlay-cr-ico-sm') +
          '</button>' +
          '<button type="button" class="overlay-cr-mini" title="Remove" data-act="remove">' +
          svgIcon('trash', 'overlay-cr-ico-sm') +
          '</button>' +
          '</span>';

        cell.querySelector('.overlay-cr-name').textContent = name;

        cell.addEventListener('click', function (e) {
          var actBtn = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
          if (actBtn) {
            e.stopPropagation();
            handleCellAction(actBtn.getAttribute('data-act'), name);
            return;
          }
          handleSelectClick(name, absIndex, e);
        });

        cell.addEventListener('dblclick', function () {
          var fb = window.prompt(
            'Feedback count for ' + name + ':',
            String(getMeta(name).feedback || 0)
          );
          if (fb === null) return;
          var num = parseInt(fb, 10);
          if (isNaN(num) || num < 0) {
            showToast('Invalid feedback number.', 'warn');
            return;
          }
          ensureMeta(name).feedback = num;
          persistMeta();
          render();
          showToast('Feedback set for ' + name + '.');
        });

        els.grid.appendChild(cell);
      });
    }

    els.pageInfo.textContent = 'Page ' + state.page + ' / ' + page.pages;
    els.prevBtn.disabled = state.page <= 1;
    els.nextBtn.disabled = state.page >= page.pages;
    renderBulk();
  }

  function escapeAttr(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;');
  }

  function handleSelectClick(name, visualIndex, e) {
    var k = metaKey(name);
    if (e.shiftKey && state.lastClickedIndex >= 0) {
      var list = applyFiltersClean();
      var page = pageSlice(list);
      var from = Math.min(state.lastClickedIndex, visualIndex);
      var to = Math.max(state.lastClickedIndex, visualIndex);
      for (var i = from; i <= to; i++) {
        if (page.items[i]) state.selected[metaKey(page.items[i])] = true;
      }
    } else if (e.ctrlKey || e.metaKey) {
      state.selected[k] = !state.selected[k];
      if (!state.selected[k]) delete state.selected[k];
    } else {
      var onlyThis = state.selected[k] && selectedCount() === 1;
      clearSelection();
      if (!onlyThis) state.selected[k] = true;
    }
    state.lastClickedIndex = visualIndex;
    renderGrid();
  }

  function handleCellAction(act, name) {
    var m = ensureMeta(name);
    if (act === 'star') {
      m.starred = !m.starred;
      persistMeta();
      render();
      showToast((m.starred ? 'Starred ' : 'Unstarred ') + name);
      return;
    }
    if (act === 'flag') {
      m.flagged = !m.flagged;
      persistMeta();
      render();
      showToast((m.flagged ? 'Flagged ' : 'Unflagged ') + name);
      return;
    }
    if (act === 'remove') {
      removeNames([name]);
    }
  }

  function removeNames(names) {
    if (!names.length) return;
    var kill = {};
    names.forEach(function (n) {
      kill[metaKey(n)] = true;
    });
    var next = state.sellers.filter(function (n) {
      return !kill[metaKey(n)];
    });
    names.forEach(function (n) {
      delete state.selected[metaKey(n)];
    });
    persistList(next, function () {
      render();
      showToast('Removed ' + names.length + ' seller' + (names.length === 1 ? '' : 's') + '.');
    });
  }

  function addFromSearch() {
    var raw = els.search.value;
    var toAdd = parseNames(raw);
    if (!toAdd.length) {
      showToast('Type or paste seller name(s) first.', 'warn');
      return;
    }
    var existing = {};
    state.sellers.forEach(function (n) {
      existing[metaKey(n)] = true;
    });
    var added = [];
    toAdd.forEach(function (n) {
      if (existing[metaKey(n)]) return;
      existing[metaKey(n)] = true;
      added.push(n);
    });
    if (!added.length) {
      showToast('Those sellers are already in the list.', 'warn');
      return;
    }
    var next = state.sellers.concat(added);
    persistList(next, function () {
      els.search.value = '';
      state.search = '';
      render();
      showToast('Added ' + added.length + ' seller' + (added.length === 1 ? '' : 's') + '.');
    });
  }

  function exportTxt() {
    var list = applyFiltersClean();
    if (!list.length) {
      showToast('Nothing to export.', 'warn');
      return;
    }
    var blob = new Blob([list.join('\n') + '\n'], { type: 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'competitors-' + list.length + '.txt';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Exported ' + list.length + ' sellers (.txt).');
  }

  function selectedNames() {
    return state.sellers.filter(function (n) {
      return state.selected[metaKey(n)];
    });
  }

  function render() {
    if (!els.root) return;
    renderGrid();
    els.sort.value = state.sortBy;
    els.sortDir.innerHTML = svgIcon(state.sortDir === 'asc' ? 'arrowUp' : 'arrowDown');
    els.sortDir.setAttribute(
      'title',
      state.sortDir === 'asc' ? 'Ascending' : 'Descending'
    );
    els.colsInput.value = String(state.cols);
    els.rowsInput.value = String(state.rows);
    if (els.indexMode) els.indexMode.value = state.indexMode;
    Object.keys(els.chips).forEach(function (key) {
      els.chips[key].classList.toggle('is-active', !!state.filters[key]);
    });
  }

  function buildHtml() {
    var root = document.createElement('div');
    root.id = 'overlay-cr-more';
    root.innerHTML =
      '<button type="button" id="overlay-cr-more-toggle">' +
      svgIcon('sliders') +
      '<span>More Options</span>' +
      '</button>' +
      '<div id="overlay-cr-modal" role="dialog" aria-modal="true" aria-labelledby="overlay-cr-title">' +
      '<div id="overlay-cr-backdrop" data-close="1"></div>' +
      '<div id="overlay-cr-dialog">' +
      '<div class="overlay-cr-chrome" role="toolbar" aria-label="Seller dashboard">' +
      '<span class="overlay-cr-title" id="overlay-cr-title">Sellers</span>' +
      '<div class="overlay-cr-chrome-main">' +
      '<input id="overlay-cr-search" type="text" placeholder="Search or add…" autocomplete="off" />' +
      '<button type="button" id="overlay-cr-add" title="Add seller(s)">' +
      svgIcon('plus') +
      '</button>' +
      '<div class="overlay-cr-select-wrap">' +
      '<select id="overlay-cr-sort" title="Sort by">' +
      '<option value="feedback">Feedback</option>' +
      '<option value="name">Name</option>' +
      '<option value="index">Index</option>' +
      '<option value="starred">Starred</option>' +
      '<option value="flagged">Flagged</option>' +
      '<option value="scraped">Scraped</option>' +
      '</select>' +
      svgIcon('chevronDown').replace(
        'overlay-cr-ico',
        'overlay-cr-ico overlay-cr-select-chevron overlay-cr-ico-sm'
      ) +
      '</div>' +
      '<button type="button" id="overlay-cr-sort-dir" title="Sort direction">' +
      svgIcon('arrowDown') +
      '</button>' +
      '<span class="overlay-cr-vsep" aria-hidden="true"></span>' +
      '<div class="overlay-cr-filters" id="overlay-cr-filters"></div>' +
      '</div>' +
      '<div class="overlay-cr-chrome-end">' +
      '<span class="overlay-cr-count" id="overlay-cr-count">0</span>' +
      '<button type="button" id="overlay-cr-export" title="Export .txt">' +
      svgIcon('download') +
      '<span>Export</span>' +
      '<span class="overlay-cr-kbd">E</span>' +
      '</button>' +
      '<div class="overlay-cr-layout-wrap">' +
      '<button type="button" id="overlay-cr-layout" title="Grid settings">' +
      svgIcon('layout') +
      '</button>' +
      '<div class="overlay-cr-layout-menu" id="overlay-cr-layout-menu">' +
      '<label>Per row <input id="overlay-cr-cols" type="number" min="1" max="12" value="6" /></label>' +
      '<label>Rows <input id="overlay-cr-rows" type="number" min="1" max="50" value="15" /></label>' +
      '<label>Index <select id="overlay-cr-index-mode"><option value="global">List order</option><option value="page">Page order</option></select></label>' +
      '</div>' +
      '</div>' +
      '<button type="button" id="overlay-cr-close" title="Close (Esc)" aria-label="Close">' +
      svgIcon('x') +
      '</button>' +
      '</div>' +
      '</div>' +
      '<div class="overlay-cr-body">' +
      '<div class="overlay-cr-bulk" id="overlay-cr-bulk">' +
      '<span class="overlay-cr-bulk-count" id="overlay-cr-bulk-count">0 selected</span>' +
      '<button type="button" data-bulk="select-all">Select page</button>' +
      '<button type="button" data-bulk="clear">Clear</button>' +
      '<button type="button" data-bulk="star">Star</button>' +
      '<button type="button" data-bulk="unstar">Unstar</button>' +
      '<button type="button" data-bulk="flag">Flag</button>' +
      '<button type="button" data-bulk="unflag">Unflag</button>' +
      '<button type="button" data-bulk="fresh">Mark Fresh</button>' +
      '<button type="button" data-bulk="copy">Copy</button>' +
      '<button type="button" class="is-danger" data-bulk="delete">Delete</button>' +
      '</div>' +
      '<div class="overlay-cr-pane">' +
      '<div class="overlay-cr-grid-wrap"><div id="overlay-cr-grid"></div></div>' +
      '</div>' +
      '<div class="overlay-cr-footer">' +
      '<span id="overlay-cr-footer-meta"></span>' +
      '<div class="overlay-cr-pager">' +
      '<button type="button" id="overlay-cr-prev" title="Previous page">' +
      svgIcon('chevronLeft', 'overlay-cr-ico-sm') +
      '</button>' +
      '<span id="overlay-cr-page-info">Page 1 / 1</span>' +
      '<button type="button" id="overlay-cr-next" title="Next page">' +
      svgIcon('chevronRight', 'overlay-cr-ico-sm') +
      '</button>' +
      '</div>' +
      '</div>' +
      '</div>' +
      '</div>' +
      '</div>';

    return root;
  }

  function buildChips() {
    var defs = [
      { key: 'top', label: 'Top' },
      { key: 'mid', label: 'Mid' },
      { key: 'rest', label: 'Rest' },
      { sep: true },
      { key: 'never', label: 'Never' },
      { key: 'stale', label: 'Stale' },
      { key: 'fresh', label: 'Fresh' },
      { sep: true },
      { key: 'highFb', label: 'High FB' },
      { key: 'lowFb', label: 'Low FB' },
      { sep: true },
      { key: 'flagged', label: 'Flagged' },
      { key: 'starred', label: 'Starred' },
    ];
    els.chips = {};
    defs.forEach(function (d) {
      if (d.sep) {
        var sep = document.createElement('span');
        sep.className = 'overlay-cr-chip-sep';
        els.filters.appendChild(sep);
        return;
      }
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'overlay-cr-chip';
      btn.textContent = d.label;
      btn.title = d.label;
      btn.dataset.filter = d.key;
      btn.addEventListener('click', function () {
        state.filters[d.key] = !state.filters[d.key];
        state.page = 1;
        persistPrefs();
        render();
      });
      els.filters.appendChild(btn);
      els.chips[d.key] = btn;
    });
  }

  function wireEvents() {
    els.toggle.addEventListener('click', function () {
      if (state.open) closeModal();
      else openModal();
    });

    els.closeBtn.addEventListener('click', closeModal);
    els.backdrop.addEventListener('click', closeModal);

    var searchTimer = null;
    els.search.addEventListener('input', function () {
      state.search = els.search.value;
      state.page = 1;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(render, 80);
    });
    els.search.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        addFromSearch();
      }
    });
    els.addBtn.addEventListener('click', addFromSearch);

    els.sort.addEventListener('change', function () {
      state.sortBy = els.sort.value;
      persistPrefs();
      render();
    });
    els.sortDir.addEventListener('click', function () {
      state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
      persistPrefs();
      render();
    });

    els.exportBtn.addEventListener('click', exportTxt);
    els.layoutBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      els.layoutMenu.classList.toggle('is-open');
    });
    document.addEventListener('click', function (e) {
      if (!els.layoutMenu || !els.layoutMenu.classList.contains('is-open')) return;
      var wrap = els.layoutBtn && els.layoutBtn.closest('.overlay-cr-layout-wrap');
      if (wrap && wrap.contains(e.target)) return;
      els.layoutMenu.classList.remove('is-open');
    });

    els.colsInput.addEventListener('change', function () {
      var n = parseInt(els.colsInput.value, 10);
      if (isNaN(n) || n < 1) n = 1;
      if (n > 12) n = 12;
      state.cols = n;
      state.page = 1;
      persistPrefs();
      render();
    });
    els.rowsInput.addEventListener('change', function () {
      var n = parseInt(els.rowsInput.value, 10);
      if (isNaN(n) || n < 1) n = 1;
      if (n > 50) n = 50;
      state.rows = n;
      state.page = 1;
      persistPrefs();
      render();
    });

    els.indexMode.addEventListener('change', function () {
      state.indexMode = els.indexMode.value === 'page' ? 'page' : 'global';
      persistPrefs();
      render();
    });

    els.prevBtn.addEventListener('click', function () {
      if (state.page > 1) {
        state.page -= 1;
        render();
      }
    });
    els.nextBtn.addEventListener('click', function () {
      state.page += 1;
      render();
    });

    els.bulk.addEventListener('click', function (e) {
      var actBtn = e.target && e.target.closest ? e.target.closest('[data-bulk]') : null;
      var act = actBtn && actBtn.getAttribute('data-bulk');
      if (!act) return;
      var names = selectedNames();
      if (act === 'clear') {
        clearSelection();
        render();
        return;
      }
      if (act === 'select-all') {
        var page = pageSlice(applyFiltersClean());
        page.items.forEach(function (n) {
          state.selected[metaKey(n)] = true;
        });
        render();
        return;
      }
      if (!names.length && act !== 'select-all') {
        showToast('Select sellers first.', 'warn');
        return;
      }
      if (act === 'delete') {
        if (!window.confirm('Delete ' + names.length + ' selected seller(s)?')) return;
        removeNames(names);
        return;
      }
      if (act === 'copy') {
        var text = names.join('\n');
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(function () {
            showToast('Copied ' + names.length + ' names.');
          });
        } else {
          showToast('Clipboard write failed.', 'warn');
        }
        return;
      }
      names.forEach(function (n) {
        var m = ensureMeta(n);
        if (act === 'star') m.starred = true;
        if (act === 'unstar') m.starred = false;
        if (act === 'flag') m.flagged = true;
        if (act === 'unflag') m.flagged = false;
        if (act === 'fresh') m.lastScraped = Date.now();
      });
      persistMeta();
      render();
      showToast('Updated ' + names.length + ' seller' + (names.length === 1 ? '' : 's') + '.');
    });

    document.addEventListener('keydown', function (e) {
      if (!state.open) return;
      if (e.key === 'Escape') {
        if (els.layoutMenu && els.layoutMenu.classList.contains('is-open')) {
          els.layoutMenu.classList.remove('is-open');
          e.preventDefault();
          return;
        }
        e.preventDefault();
        closeModal();
        return;
      }
      var tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ((e.key === 'e' || e.key === 'E') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        exportTxt();
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        var names = selectedNames();
        if (!names.length) return;
        e.preventDefault();
        if (window.confirm('Delete ' + names.length + ' selected seller(s)?')) {
          removeNames(names);
        }
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'a' || e.key === 'A')) {
        e.preventDefault();
        var page = pageSlice(applyFiltersClean());
        page.items.forEach(function (n) {
          state.selected[metaKey(n)] = true;
        });
        render();
      }
    });

    var ta = document.getElementById('competitorInput');
    if (ta) {
      ta.addEventListener('input', function () {
        if (state.syncing || !state.open) return;
        state.sellers = readTextarea();
        state.page = 1;
        render();
      });
    }

    chrome.storage.onChanged.addListener(function (changes, area) {
      if (area !== 'local') return;
      if (changes[VENDOR_LIST_KEY] && !state.syncing) {
        var v = changes[VENDOR_LIST_KEY].newValue;
        if (Array.isArray(v)) {
          state.sellers = v.map(normName).filter(Boolean);
          if (state.open) render();
        }
      }
      if (changes[META_KEY]) {
        state.meta = changes[META_KEY].newValue || {};
        if (state.open) render();
      }
    });
  }

  function pullFromTextareaOrStorage(done) {
    chrome.storage.local.get([VENDOR_LIST_KEY, META_KEY, PREFS_KEY], function (data) {
      var fromStore = Array.isArray(data[VENDOR_LIST_KEY]) ? data[VENDOR_LIST_KEY] : null;
      var fromTa = readTextarea();
      state.sellers = (fromStore && fromStore.length ? fromStore : fromTa)
        .map(normName)
        .filter(Boolean);
      var seen = {};
      state.sellers = state.sellers.filter(function (n) {
        var k = metaKey(n);
        if (seen[k]) return false;
        seen[k] = true;
        return true;
      });
      state.meta = data[META_KEY] && typeof data[META_KEY] === 'object' ? data[META_KEY] : {};
      var prefs = data[PREFS_KEY] || {};
      if (prefs.cols) state.cols = prefs.cols;
      if (prefs.rows) state.rows = prefs.rows;
      if (prefs.sortBy) state.sortBy = prefs.sortBy;
      if (prefs.sortDir) state.sortDir = prefs.sortDir;
      if (prefs.filters) state.filters = prefs.filters;
      if (prefs.indexMode) state.indexMode = prefs.indexMode;
      // Do not auto-open modal from prefs — user opens via More Options
      if (done) done();
    });
  }

  function mount() {
    if (document.getElementById('overlay-cr-more')) return;

    if (!document.getElementById('overlay-cr-inter-font')) {
      var font = document.createElement('link');
      font.id = 'overlay-cr-inter-font';
      font.rel = 'stylesheet';
      font.href =
        'https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500&display=swap';
      document.head.appendChild(font);
    }

    var anchor =
      document.getElementById('usernames-container') ||
      document.getElementById('competitor-controls-container') ||
      document.body;
    var root = buildHtml();
    if (anchor.parentNode && anchor !== document.body) {
      anchor.parentNode.insertBefore(root, anchor.nextSibling);
    } else {
      document.body.appendChild(root);
    }

    els.root = root;
    els.toggle = root.querySelector('#overlay-cr-more-toggle');
    els.modal = root.querySelector('#overlay-cr-modal');
    els.backdrop = root.querySelector('#overlay-cr-backdrop');
    els.closeBtn = root.querySelector('#overlay-cr-close');
    els.search = root.querySelector('#overlay-cr-search');
    els.addBtn = root.querySelector('#overlay-cr-add');
    els.sort = root.querySelector('#overlay-cr-sort');
    els.sortDir = root.querySelector('#overlay-cr-sort-dir');
    els.count = root.querySelector('#overlay-cr-count');
    els.exportBtn = root.querySelector('#overlay-cr-export');
    els.layoutBtn = root.querySelector('#overlay-cr-layout');
    els.layoutMenu = root.querySelector('#overlay-cr-layout-menu');
    els.colsInput = root.querySelector('#overlay-cr-cols');
    els.rowsInput = root.querySelector('#overlay-cr-rows');
    els.indexMode = root.querySelector('#overlay-cr-index-mode');
    els.filters = root.querySelector('#overlay-cr-filters');
    els.bulk = root.querySelector('#overlay-cr-bulk');
    els.bulkCount = root.querySelector('#overlay-cr-bulk-count');
    els.grid = root.querySelector('#overlay-cr-grid');
    els.prevBtn = root.querySelector('#overlay-cr-prev');
    els.nextBtn = root.querySelector('#overlay-cr-next');
    els.pageInfo = root.querySelector('#overlay-cr-page-info');

    buildChips();
    wireEvents();
    pullFromTextareaOrStorage();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount);
  } else {
    mount();
  }
})();
