/**
 * Popup overlay: DropSync redesign (v2) with a look toggle.
 *
 * Classic = the popup exactly as it is today (popup-simplify look).
 * New     = design-system restyle (IMPORTANT/DESIGN-SYSTEM.md): brand
 *           header with sheen strip, tool cards with icons, blue wash.
 *
 * Everything is additive — flipping the switch back to Classic restores
 * the old UI without a reload. Preference persists in localStorage.
 */
(function () {
  var LOOK_KEY = '_overlay_popup_look';

  var LOGO_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
    '<path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"/>' +
    '</svg>';

  /* Lucide-style stroke icons, per the design system */
  var TOOL_ICONS = {
    hunter:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      '<circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>' +
      '</svg>',
    bulk:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      '<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/>' +
      '<line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>' +
      '</svg>',
    cloner:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      '<rect x="8" y="8" width="11" height="11" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>' +
      '</svg>',
    tracker:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>' +
      '</svg>',
    boost:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>' +
      '</svg>',
    scanner:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><line x1="12" y1="3" x2="12" y2="7"/><line x1="12" y1="17" x2="12" y2="21"/><line x1="3" y1="12" x2="7" y2="12"/><line x1="17" y1="12" x2="21" y2="12"/>' +
      '</svg>',
  };

  var TOOL_META = [
    {
      ids: ['open_competitor_research'],
      icon: 'scanner',
      title: 'Competitor Research',
      hint: 'Scan sellers and winning listings',
      accent: true,
    },
    {
      ids: ['open_product_finder_button'],
      icon: 'hunter',
      title: 'Product Hunter',
      hint: 'Find products on Amazon',
      options: true,
    },
    {
      ids: ['open_bulk_lister'],
      icon: 'bulk',
      title: 'Bulk Lister',
      hint: 'List products to eBay',
      options: true,
    },
    {
      ids: ['open_competitor_cloner'],
      icon: 'cloner',
      title: 'Competitor Cloner',
      hint: 'Clone winning competitor listings',
      options: true,
    },
    {
      ids: ['open_stock_monitor', 'open_tracker'],
      icon: 'tracker',
      title: 'Price Tracker',
      hint: 'Watch stock and prices',
      bonus: true,
    },
    {
      ids: ['open_boost_my_listings'],
      icon: 'boost',
      title: 'Boost My Listings',
      hint: 'Get more eyes on your store',
      bonus: true,
    },
  ];

  var built = false;

  function el(tag, className) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    return node;
  }

  function isV2() {
    try {
      return localStorage.getItem(LOOK_KEY) !== 'classic';
    } catch (err) {
      return true;
    }
  }

  function saveLook(v2) {
    try {
      localStorage.setItem(LOOK_KEY, v2 ? 'v2' : 'classic');
    } catch (err) { /* ignore */ }
  }

  function findToolButton(meta) {
    for (var i = 0; i < meta.ids.length; i++) {
      var btn = document.getElementById(meta.ids[i]);
      if (btn) return btn;
    }
    return null;
  }

  /* Swap a promoted button between classic text and the v2 card body.
     Listeners live on the button element itself, so innerHTML is safe. */
  function renderButton(btn, meta, v2) {
    if (!btn.dataset.overlayClassicLabel) {
      btn.dataset.overlayClassicLabel = btn.textContent || meta.title;
    }
    if (v2) {
      btn.classList.add('overlay-popup-v2-btn');
      if (meta.accent) btn.classList.add('is-accent');
      btn.innerHTML =
        '<span class="overlay-popup-v2-btn-icon" aria-hidden="true">' +
        TOOL_ICONS[meta.icon] +
        '</span>' +
        '<span class="overlay-popup-v2-btn-text">' +
        '<span class="overlay-popup-v2-btn-title"></span>' +
        '<span class="overlay-popup-v2-btn-hint"></span>' +
        '</span>' +
        '<span class="overlay-popup-v2-btn-chevron" aria-hidden="true">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>' +
        '</span>';
      btn.querySelector('.overlay-popup-v2-btn-title').textContent = meta.title;
      btn.querySelector('.overlay-popup-v2-btn-hint').textContent = meta.hint;
    } else {
      btn.classList.remove('overlay-popup-v2-btn', 'is-accent');
      btn.textContent = btn.dataset.overlayClassicLabel;
    }
  }

  /* —— Bonus section: eyebrow badge + the two extra tools —— */
  var toolHomes = {};

  function ensureBonusSection() {
    var bonus = document.getElementById('overlay-popup-bonus');
    if (bonus) return bonus;
    var primary = document.getElementById('overlay-popup-primary');
    if (!primary || !primary.parentNode) return null;

    bonus = el('div');
    bonus.id = 'overlay-popup-bonus';

    var eyebrow = el('div', 'overlay-popup-bonus-eyebrow');
    var badge = el('span', 'overlay-popup-bonus-badge');
    badge.textContent = 'Bonus';
    eyebrow.appendChild(badge);
    var line = el('span', 'overlay-popup-bonus-line');
    eyebrow.appendChild(line);
    bonus.appendChild(eyebrow);

    var list = el('div', 'overlay-popup-bonus-list');
    list.id = 'overlay-popup-bonus-list';
    bonus.appendChild(list);

    primary.insertAdjacentElement('afterend', bonus);
    return bonus;
  }

  function placeBonusTools(v2) {
    var bonus = ensureBonusSection();
    if (!bonus) return;
    var list = bonus.querySelector('#overlay-popup-bonus-list');
    TOOL_META.forEach(function (meta) {
      if (!meta.bonus) return;
      var btn = findToolButton(meta);
      if (!btn) return;
      var id = btn.id;
      if (v2) {
        if (!toolHomes[id]) {
          toolHomes[id] = {
            parent: btn.parentNode,
            next: btn.nextSibling,
            display: btn.style.display,
          };
        }
        if (btn.parentNode !== list) list.appendChild(btn);
        /* Clear inline display (vendor uses display:block) so the card
           layout from the stylesheet can apply */
        btn.style.display = '';
      } else if (toolHomes[id] && toolHomes[id].parent) {
        toolHomes[id].parent.insertBefore(btn, toolHomes[id].next);
        btn.style.display = toolHomes[id].display || '';
      }
    });
    bonus.style.display = v2 ? '' : 'none';
  }

  /* The API key panel is settings, not a daily tool — it lives at the
     very top of the Options section. Classic restores its original spot. */
  var keyPanelHome = null;

  function placeKeyPanel(v2) {
    var panel = document.getElementById('overlay-openai-key-panel');
    if (!panel) return;
    if (v2) {
      if (!keyPanelHome) {
        keyPanelHome = { parent: panel.parentNode, next: panel.nextSibling };
      }
      var optBody = document.getElementById('overlay-popup-options-body');
      if (optBody && optBody.firstElementChild !== panel) {
        optBody.insertBefore(panel, optBody.firstChild);
      }
    } else if (keyPanelHome && keyPanelHome.parent) {
      keyPanelHome.parent.insertBefore(panel, keyPanelHome.next);
    }
  }

  /* Options-only tools stay under Options, in TOOL_META order. */
  function placeOptionsTools() {
    var optBody = document.getElementById('overlay-popup-options-body');
    if (!optBody) return;
    var key = document.getElementById('overlay-openai-key-panel');
    var anchor =
      key && key.parentNode === optBody ? key.nextSibling : optBody.firstChild;
    TOOL_META.forEach(function (meta) {
      if (!meta.options) return;
      var btn = findToolButton(meta);
      if (!btn) return;
      btn.style.display = '';
      if (btn.parentNode !== optBody || btn.nextSibling !== anchor) {
        optBody.insertBefore(btn, anchor);
      }
      anchor = btn.nextSibling;
    });
  }

  function applyLook(v2) {
    document.body.classList.toggle('overlay-popup-v2', v2);
    TOOL_META.forEach(function (meta) {
      var btn = findToolButton(meta);
      if (btn) renderButton(btn, meta, v2);
    });
    placeBonusTools(v2);
    placeKeyPanel(v2);
    placeOptionsTools();
    var knob = document.getElementById('overlay-popup-look-switch');
    if (knob) {
      knob.setAttribute('aria-pressed', v2 ? 'true' : 'false');
      knob.classList.toggle('is-on', v2);
    }
    saveLook(v2);
  }

  function buildHeader() {
    if (document.getElementById('overlay-popup-v2-header')) return;

    var header = el('div');
    header.id = 'overlay-popup-v2-header';

    var brand = el('div', 'overlay-popup-v2-brand');
    var logo = el('span', 'overlay-popup-v2-logo');
    logo.setAttribute('aria-hidden', 'true');
    logo.innerHTML = LOGO_SVG;
    brand.appendChild(logo);
    var name = el('span', 'overlay-popup-v2-name');
    name.textContent = 'DropSync';
    brand.appendChild(name);
    header.appendChild(brand);

    var toggleWrap = el('div', 'overlay-popup-look-toggle');
    var label = el('span', 'overlay-popup-look-label');
    label.textContent = 'New look';
    toggleWrap.appendChild(label);
    var knob = el('button', 'overlay-popup-look-switch');
    knob.id = 'overlay-popup-look-switch';
    knob.type = 'button';
    knob.setAttribute('role', 'switch');
    knob.setAttribute('aria-label', 'Toggle new look');
    knob.innerHTML = '<span class="overlay-popup-look-knob"></span>';
    knob.addEventListener('click', function () {
      applyLook(!document.body.classList.contains('overlay-popup-v2'));
    });
    toggleWrap.appendChild(knob);

    /* Dark mode: one switch for the popup and every tool page */
    var themeBtn = el('button', 'overlay-popup-theme-btn');
    themeBtn.id = 'overlay-popup-theme-btn';
    themeBtn.type = 'button';
    themeBtn.setAttribute('aria-label', 'Toggle dark mode');
    themeBtn.title = 'Dark mode';

    var SUN_SVG =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><line x1="12" y1="2" x2="12" y2="5"/><line x1="12" y1="19" x2="12" y2="22"/><line x1="2" y1="12" x2="5" y2="12"/><line x1="19" y1="12" x2="22" y2="12"/><line x1="4.9" y1="4.9" x2="7" y2="7"/><line x1="17" y1="17" x2="19.1" y2="19.1"/><line x1="4.9" y1="19.1" x2="7" y2="17"/><line x1="17" y1="7" x2="19.1" y2="4.9"/></svg>';
    var MOON_SVG =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z"/></svg>';

    function paintThemeBtn() {
      var dark = document.body.classList.contains('overlay-theme-dark');
      themeBtn.innerHTML = dark ? SUN_SVG : MOON_SVG;
      themeBtn.title = dark ? 'Light mode' : 'Dark mode';
      themeBtn.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
    }

    themeBtn.addEventListener('click', function () {
      var dark = !document.body.classList.contains('overlay-theme-dark');
      if (window.OverlayTheme && window.OverlayTheme.set) {
        window.OverlayTheme.set(dark);
      } else {
        document.body.classList.toggle('overlay-theme-dark', dark);
      }
      paintThemeBtn();
    });
    /* Theme script applies the saved preference asynchronously */
    document.addEventListener('overlay-theme', paintThemeBtn);
    paintThemeBtn();
    toggleWrap.appendChild(themeBtn);

    header.appendChild(toggleWrap);

    document.body.insertBefore(header, document.body.firstChild);
  }

  /* —— Tutorial: avatar walkthrough with an iPhone mockup —— */

  function resolveAvatarUrl() {
    try {
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getURL) {
        return chrome.runtime.getURL('IMPORTANT/overlays/shared/dropsync-team-avatar.png');
      }
    } catch (err) { /* fall through */ }
    return '../IMPORTANT/overlays/shared/dropsync-team-avatar.png';
  }

  var TUTORIAL_TOOLS = [
    { icon: 'hunter', title: 'Product Hunter' },
    { icon: 'bulk', title: 'Bulk Lister' },
    { icon: 'tracker', title: 'Price Tracker' },
    { icon: 'boost', title: 'Boost My Listings' },
    { icon: 'scanner', title: 'Competitor Scanner' },
  ];

  /* [[Tool Name]] renders as a blue badge in the speech bubble */
  var TUTORIAL_STEPS = [
    {
      tool: -1,
      text:
        'Welcome to DropSync! There are 5 main tools you\u2019ll use day to day \u2014 together they turn everyday Amazon products into eBay profits. Let me show you around!',
    },
    {
      tool: 0,
      text:
        '[[Product Hunter]] finds proven products people already buy on Amazon. No guesswork \u2014 type a keyword, press Find, and watch the results roll in',
    },
    {
      tool: 1,
      text:
        '[[Bulk Lister]] turns those products into live eBay listings, hundreds at a time. This is where your store grows fast \u2014 most sellers aim for 100 listings a day',
    },
    {
      tool: 2,
      text:
        '[[Price Tracker]] quietly watches stock and prices for you, so you never sell something that\u2019s out of stock or lose money on a price drop',
    },
    {
      tool: 3,
      text:
        '[[Boost My Listings]] gives your older listings a fresh push so more buyers see them \u2014 easy sales from work you\u2019ve already done',
    },
    {
      tool: 4,
      text:
        'And the [[Competitor Scanner]] shows you exactly what successful sellers are listing, so you can copy what already works',
    },
    {
      tool: 'all',
      finale: true,
      text:
        'That\u2019s your daily loop \u2014 hunt, list, track, boost, scan. Every day you run it, your store gets stronger. Your first hunt is one keyword away \u2014 we\u2019re rooting for you! \uD83C\uDF89',
    },
  ];

  var tutorialStep = 0;

  function closeTutorial() {
    var root = document.getElementById('overlay-popup-tutorial');
    if (root && root.parentNode) root.parentNode.removeChild(root);
  }

  /* Our own copy, escaped anyway; [[Tool]] becomes a definitive blue badge */
  function tutorialHtml(text) {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/\[\[(.+?)\]\]/g, '<span class="overlay-popup-tut-tool">$1</span>');
  }

  function renderTutorialStep() {
    var root = document.getElementById('overlay-popup-tutorial');
    if (!root) return;
    var step = TUTORIAL_STEPS[tutorialStep];

    root.classList.toggle('is-finale', !!step.finale);

    var bubble = root.querySelector('.overlay-popup-tut-bubble-text');
    if (bubble) {
      bubble.innerHTML = tutorialHtml(step.text);
      var wrap = root.querySelector('.overlay-popup-tut-bubble');
      if (wrap) {
        wrap.classList.remove('is-pop');
        void wrap.offsetWidth;
        wrap.classList.add('is-pop');
      }
    }

    var rows = root.querySelectorAll('.overlay-popup-tut-row');
    Array.prototype.forEach.call(rows, function (row, i) {
      var active = step.tool === 'all' || i === step.tool;
      row.classList.toggle('is-active', active);
      row.classList.toggle('is-dim', typeof step.tool === 'number' && step.tool !== -1 && i !== step.tool);
    });

    var dots = root.querySelectorAll('.overlay-popup-tut-dot');
    Array.prototype.forEach.call(dots, function (dot, i) {
      dot.classList.toggle('is-on', i === tutorialStep);
    });

    var back = root.querySelector('.overlay-popup-tut-back');
    if (back) back.disabled = tutorialStep === 0;
    var next = root.querySelector('.overlay-popup-tut-next');
    if (next) {
      next.textContent = step.finale ? 'Let\u2019s go!' : 'Next';
    }
  }

  function openTutorial() {
    closeTutorial();
    tutorialStep = 0;

    var root = el('div');
    root.id = 'overlay-popup-tutorial';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', 'DropSync tutorial');

    var close = el('button', 'overlay-popup-tut-close');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close the tutorial');
    close.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
    close.addEventListener('click', closeTutorial);
    root.appendChild(close);

    /* Coach: avatar + speech bubble */
    var coach = el('div', 'overlay-popup-tut-coach');
    var avatar = el('img', 'overlay-popup-tut-avatar');
    avatar.src = resolveAvatarUrl();
    avatar.alt = 'DropSync Team';
    avatar.width = 48;
    avatar.height = 48;
    avatar.decoding = 'async';
    avatar.onerror = function () {
      avatar.style.display = 'none';
    };
    coach.appendChild(avatar);
    var bubble = el('div', 'overlay-popup-tut-bubble');
    var bubbleText = el('p', 'overlay-popup-tut-bubble-text');
    bubble.appendChild(bubbleText);
    coach.appendChild(bubble);
    root.appendChild(coach);

    /* iPhone mockup with the mini popup inside */
    var phone = el('div', 'overlay-popup-tut-phone');
    var notch = el('div', 'overlay-popup-tut-notch');
    phone.appendChild(notch);
    var screen = el('div', 'overlay-popup-tut-screen');

    var miniHead = el('div', 'overlay-popup-tut-mini-head');
    var miniLogo = el('span', 'overlay-popup-tut-mini-logo');
    miniLogo.innerHTML = LOGO_SVG;
    miniHead.appendChild(miniLogo);
    var miniName = el('span', 'overlay-popup-tut-mini-name');
    miniName.textContent = 'DropSync';
    miniHead.appendChild(miniName);
    screen.appendChild(miniHead);

    var list = el('div', 'overlay-popup-tut-rows');
    TUTORIAL_TOOLS.forEach(function (tool) {
      var row = el('div', 'overlay-popup-tut-row');
      var icon = el('span', 'overlay-popup-tut-row-icon');
      icon.innerHTML = TOOL_ICONS[tool.icon];
      row.appendChild(icon);
      var label = el('span', 'overlay-popup-tut-row-label');
      label.textContent = tool.title;
      row.appendChild(label);
      list.appendChild(row);
    });
    screen.appendChild(list);

    var homeBar = el('div', 'overlay-popup-tut-homebar');
    screen.appendChild(homeBar);
    phone.appendChild(screen);
    root.appendChild(phone);

    /* Controls */
    var controls = el('div', 'overlay-popup-tut-controls');
    var back = el('button', 'overlay-popup-tut-back');
    back.type = 'button';
    back.textContent = 'Back';
    back.addEventListener('click', function () {
      if (tutorialStep > 0) {
        tutorialStep -= 1;
        renderTutorialStep();
      }
    });
    controls.appendChild(back);

    var dotsWrap = el('div', 'overlay-popup-tut-dots');
    TUTORIAL_STEPS.forEach(function () {
      dotsWrap.appendChild(el('span', 'overlay-popup-tut-dot'));
    });
    controls.appendChild(dotsWrap);

    var next = el('button', 'overlay-popup-tut-next');
    next.type = 'button';
    next.textContent = 'Next';
    next.addEventListener('click', function () {
      if (tutorialStep >= TUTORIAL_STEPS.length - 1) {
        closeTutorial();
        return;
      }
      tutorialStep += 1;
      renderTutorialStep();
    });
    controls.appendChild(next);
    root.appendChild(controls);

    document.body.appendChild(root);
    renderTutorialStep();
  }

  function buildTutorialLink() {
    if (document.getElementById('overlay-popup-tutorial-link')) return;
    var tools = el('div', 'overlay-popup-dev-links');

    var link = el('button', 'overlay-popup-tutorial-link');
    link.id = 'overlay-popup-tutorial-link';
    link.type = 'button';
    link.textContent = 'Tutorial';
    link.addEventListener('click', openTutorial);
    tools.appendChild(link);

    var divider = el('span', 'overlay-popup-dev-divider');
    divider.textContent = '\u00b7';
    divider.setAttribute('aria-hidden', 'true');
    tools.appendChild(divider);

    var testAlert = el('button', 'overlay-popup-test-alert');
    testAlert.id = 'overlay-popup-test-alert';
    testAlert.type = 'button';
    testAlert.textContent = 'Test Discord alert';
    testAlert.title = 'Show the native Discord reminder now';
    testAlert.addEventListener('click', function () {
      var original = 'Test Discord alert';
      testAlert.disabled = true;
      try {
        chrome.runtime.sendMessage(
          { type: 'overlay-test-discord-reminder' },
          function (response) {
            var failed = chrome.runtime.lastError || !response || !response.ok;
            testAlert.textContent = failed ? 'Could not send' : 'Alert sent \u2713';
            window.setTimeout(function () {
              testAlert.textContent = original;
              testAlert.disabled = false;
            }, 1800);
          }
        );
      } catch (err) {
        testAlert.textContent = 'Could not send';
        window.setTimeout(function () {
          testAlert.textContent = original;
          testAlert.disabled = false;
        }, 1800);
      }
    });
    tools.appendChild(testAlert);

    document.body.appendChild(tools);
  }

  function collapseSidePanelSoon() {
    /* Let the vendor click handler open the tool tab first, then tuck the
       sidebar away so it isn't covering the new page. */
    window.setTimeout(function () {
      try {
        chrome.runtime.sendMessage({ type: 'overlay-sidepanel-close' });
      } catch (err) { /* ignore */ }
      try {
        /* Side panel pages can close themselves this way on older Chrome */
        window.close();
      } catch (err2) { /* ignore */ }
    }, 180);
  }

  function wireToolOpenCollapse() {
    var ids = {};
    TOOL_META.forEach(function (meta) {
      meta.ids.forEach(function (id) {
        ids[id] = true;
      });
    });
    /* Any other full-page tools that might appear in the popup */
    [
      'open_product_finder_button',
      'open_bulk_lister',
      'open_stock_monitor',
      'open_tracker',
      'open_boost_my_listings',
      'open_competitor_cloner',
      'open_competitor_research',
      'open_scanner',
      'open_competitor_dashboard',
    ].forEach(function (id) {
      ids[id] = true;
    });

    Object.keys(ids).forEach(function (id) {
      var btn = document.getElementById(id);
      if (!btn || btn.dataset.overlaySideCollapse === '1') return;
      btn.dataset.overlaySideCollapse = '1';
      btn.addEventListener('click', collapseSidePanelSoon);
    });
  }

  function enhance() {
    if (built) return;
    /* Wait for popup-simplify to promote the tool buttons */
    if (!document.getElementById('overlay-popup-primary')) return;
    built = true;

    buildHeader();
    buildTutorialLink();
    wireToolOpenCollapse();
    applyLook(isV2());
  }

  function boot() {
    enhance();
    var obs = new MutationObserver(function () {
      enhance();
      if (built) obs.disconnect();
    });
    obs.observe(document.documentElement, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
