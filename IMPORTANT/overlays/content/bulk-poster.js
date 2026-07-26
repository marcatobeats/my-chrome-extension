/**
 * Bulk Poster overlay — SaaS workspace layout + DropSync styling.
 * Moves nodes only; keeps element ids so vendor handlers stay intact.
 */
(function () {
  var PRIMARY_IDS = [
    'list-btn',
    'chat-listing-button',
    'seo-listing-button',
  ];
  var SECONDARY_IDS = ['clear-btn', 'reset-btn'];
  var bpMetaCache = {};
  var bpQueueItems = [];
  var BP_META_KEY = 'bp_queue_meta';
  var BP_FORCE_EMPTY_KEY = '_overlay_bp_force_empty';
  var bpWipingQueue = false;

  var TAB_META = {
    'Run Settings': { id: 'run', label: 'Run' },
    Options: { id: 'options', label: 'Options' },
    Variations: { id: 'variations', label: 'Variations' },
  };

  var DISCORD_URL =
    (typeof OVERLAY !== 'undefined' && OVERLAY.discordUrl) ||
    'https://discord.com/invite/fDvnWtcXp';
  var WELCOME_NAME =
    (typeof OVERLAY !== 'undefined' && OVERLAY.welcomeName) || 'George';
  var TEAM_AVATAR =
    (typeof OVERLAY !== 'undefined' && OVERLAY.teamAvatar) ||
    '../IMPORTANT/overlays/shared/dropsync-team-avatar.png';
  var DARK_KEY = '_overlay_bp_dark';
  var WELCOME_DONE_KEY = '_overlay_bp_welcome_done';
  var DASHBOARD_URL =
    (typeof OVERLAY !== 'undefined' && OVERLAY.dashboardUrl) ||
    'https://app.dropsync.io/';
  var PRODUCT_HUNTER_PATH =
    (typeof OVERLAY !== 'undefined' && OVERLAY.productHunterPath) ||
    'cd534a47/product_finder.html';
  var TRANSFER_KEY =
    (typeof OVERLAY !== 'undefined' && OVERLAY.phBulkTransferKey) ||
    '_overlay_ph_bulk_transfer';
  /* Dev: show the welcome modal on every visit, ignoring the stored flag */
  var BP_ALWAYS_SHOW_WELCOME = true;
  var welcomeDismissed = false;
  var emptyLinksToastShown = false;
  /** Once user dismisses empty-links modal, stay gone until page refresh */
  var emptyLinksDismissed = false;

  function el(tag, className) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    return node;
  }

  function resolveAvatarUrl() {
    try {
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getURL) {
        return chrome.runtime.getURL('IMPORTANT/overlays/shared/dropsync-team-avatar.png');
      }
    } catch (err) { /* fall through */ }
    return TEAM_AVATAR;
  }

  function applyTheme(dark) {
    document.body.classList.toggle('overlay-bp-dark', !!dark);
    try {
      localStorage.setItem(DARK_KEY, dark ? '1' : '0');
    } catch (err) { /* ignore */ }
    var btn = document.getElementById('overlay-bp-theme-toggle');
    if (btn) btn.textContent = dark ? 'Light mode' : 'Dark mode';
  }

  function discordLink(className, label) {
    var a = el('a', className || 'overlay-bp-discord');
    a.href = DISCORD_URL;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    var icon = el('span', 'overlay-bp-discord-icon');
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = BP_DISCORD_SVG;
    a.appendChild(icon);
    a.appendChild(document.createTextNode(label || 'Discord'));
    return a;
  }

  function resolveProductHunterUrl() {
    try {
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getURL) {
        return chrome.runtime.getURL(PRODUCT_HUNTER_PATH);
      }
    } catch (err) { /* fall through */ }
    return '../' + PRODUCT_HUNTER_PATH;
  }

  function hasAmazonLinks() {
    return parseQueueFromTextarea().length > 0;
  }

  function hideEmptyLinksToast() {
    var tip = document.getElementById('overlay-bp-empty-links');
    if (!tip) {
      document.body.classList.remove('overlay-bp-spotlight-on');
      return;
    }
    /* Match CSS fade (0.55s) — removing early clips the outro */
    tip.classList.remove('is-visible');
    window.setTimeout(function () {
      document.body.classList.remove('overlay-bp-spotlight-on');
      if (tip.parentNode) tip.parentNode.removeChild(tip);
    }, 560);
  }

  function showEmptyLinksToast(force) {
    /* Dismissed this session — never come back until refresh */
    if (emptyLinksDismissed) return;
    if (!force && emptyLinksToastShown) return;
    if (hasAmazonLinks()) {
      hideEmptyLinksToast();
      return;
    }

    /* Never block behind a leftover welcome shell */
    var welcome = document.getElementById('overlay-bp-welcome');
    if (welcome) {
      if (!welcomeDismissed) return;
      try {
        welcome.parentNode.removeChild(welcome);
      } catch (err) { /* ignore */ }
    }

    var existing = document.getElementById('overlay-bp-empty-links');
    if (existing) {
      document.body.classList.add('overlay-bp-spotlight-on');
      existing.classList.add('is-visible');
      return;
    }

    emptyLinksToastShown = true;
    document.body.classList.add('overlay-bp-spotlight-on');

    var ta = document.getElementById('amazon-links');

    var tip = el('div', 'overlay-bp-empty-links');
    tip.id = 'overlay-bp-empty-links';
    tip.setAttribute('role', 'dialog');
    tip.setAttribute('aria-modal', 'true');
    tip.setAttribute('aria-labelledby', 'overlay-bp-empty-links-title');

    var scrim = el('div', 'overlay-bp-empty-links-scrim');
    var card = el('div', 'overlay-bp-empty-links-card');

    var emoji = el('div', 'overlay-bp-empty-links-emoji');
    emoji.setAttribute('aria-hidden', 'true');
    emoji.textContent = '\uD83D\uDD0D';

    var title = el('div', 'overlay-bp-empty-links-title');
    title.id = 'overlay-bp-empty-links-title';
    title.textContent = 'Hmm, no Amazon links yet';

    var body = el('p', 'overlay-bp-empty-links-copy');
    body.textContent =
      "Your Bulk Poster is empty. Grab winning links in Product Hunter, paste them here, and you're ready to list.";

    var actions = el('div', 'overlay-bp-empty-links-actions');
    var hunterBtn = el('a', 'overlay-bp-empty-links-primary');
    hunterBtn.href = resolveProductHunterUrl();
    hunterBtn.target = '_blank';
    hunterBtn.rel = 'noopener noreferrer';
    hunterBtn.textContent = 'Open Product Hunter \uD83D\uDE80';

    var selfBtn = el('button', 'overlay-bp-empty-links-secondary');
    selfBtn.type = 'button';
    selfBtn.textContent = "I'll paste links myself";

    actions.appendChild(hunterBtn);
    actions.appendChild(selfBtn);

    card.appendChild(emoji);
    card.appendChild(title);
    card.appendChild(body);
    card.appendChild(actions);
    tip.appendChild(scrim);
    tip.appendChild(card);
    document.body.appendChild(tip);

    /* Slow fade — wait a frame so the opacity:0 state paints first */
    window.requestAnimationFrame(function () {
      window.requestAnimationFrame(function () {
    tip.classList.add('is-visible');
      });
    });

    function onKey(e) {
      if (e.key === 'Escape') dismiss();
    }

    function dismiss() {
      emptyLinksDismissed = true;
      document.removeEventListener('keydown', onKey);
      hideEmptyLinksToast();
      try {
        if (ta) ta.focus();
      } catch (err) { /* ignore */ }
    }

    selfBtn.addEventListener('click', dismiss);
    scrim.addEventListener('click', dismiss);
    document.addEventListener('keydown', onKey);
    hunterBtn.addEventListener('click', function () {
      emptyLinksDismissed = true;
      document.removeEventListener('keydown', onKey);
      hideEmptyLinksToast();
    });
  }

  function queueEmptyLinksTip() {
    window.setTimeout(function () {
      if (emptyLinksDismissed || !welcomeDismissed || hasAmazonLinks()) return;
      showEmptyLinksToast(false);
    }, 100);
    window.setTimeout(function () {
      if (emptyLinksDismissed || !welcomeDismissed || hasAmazonLinks()) return;
      if (!document.getElementById('overlay-bp-empty-links') && !emptyLinksToastShown) {
        showEmptyLinksToast(false);
      }
    }, 450);
  }

  function watchEmptyLinks() {
    var ta = document.getElementById('amazon-links');
    if (!ta) return;

    function check() {
      if (hasAmazonLinks()) hideEmptyLinksToast();
    }

    ta.addEventListener('input', check);
    ta.addEventListener('change', check);
    /* Do NOT re-open on blur — once dismissed, stay dismissed until refresh */

    ['list-btn', 'chat-listing-button', 'seo-listing-button'].forEach(
      function (id) {
        var btn = document.getElementById(id);
        if (!btn) return;
        btn.addEventListener(
          'click',
          function () {
            if (emptyLinksDismissed) return;
            if (!hasAmazonLinks()) showEmptyLinksToast(false);
          },
          true
        );
      }
    );
  }

  function closeWelcome(root) {
    if (!root) return;
    root.classList.add('is-leaving');
    window.setTimeout(function () {
      if (root.parentNode) root.parentNode.removeChild(root);
    }, 160);
  }

  function isWelcomeDone() {
    try {
      return localStorage.getItem(WELCOME_DONE_KEY) === '1';
    } catch (err) {
      return false;
    }
  }

  function markWelcomeDone() {
    welcomeDismissed = true;
    try {
      localStorage.setItem(WELCOME_DONE_KEY, '1');
    } catch (err) { /* ignore */ }
  }

  function showWelcomeModal() {
    try {
      if (!BP_ALWAYS_SHOW_WELCOME && (welcomeDismissed || isWelcomeDone())) {
        welcomeDismissed = true;
        return;
      }
      var existing = document.getElementById('overlay-bp-welcome');
      if (existing) existing.remove();
      var oldTip = document.getElementById('overlay-bp-milestone');
      if (oldTip) oldTip.remove();

      var root = el('div', 'overlay-bp-welcome');
      root.id = 'overlay-bp-welcome';
      root.setAttribute('role', 'dialog');
      root.setAttribute('aria-modal', 'true');
      root.setAttribute('aria-labelledby', 'overlay-bp-welcome-title');
      root.style.cssText =
        'position:fixed;inset:0;z-index:2147483646;display:flex;align-items:center;justify-content:center;padding:28px;';

      var backdrop = el('div', 'overlay-bp-welcome-backdrop');
      backdrop.style.cssText = 'position:absolute;inset:0;background:rgba(0,0,0,0.88);';

      var card = el('div', 'overlay-bp-welcome-card');
      card.style.cssText =
        'position:relative;z-index:1;width:min(640px,100%);box-sizing:border-box;';

      /* —— Page 1: welcome —— */
      var page1 = el('div', 'overlay-bp-welcome-page is-active');
      page1.dataset.page = '1';

      var author = el('div', 'overlay-bp-welcome-author');
      var avatar = el('img', 'overlay-bp-welcome-avatar');
      avatar.src = resolveAvatarUrl();
      avatar.alt = 'DropSync Team';
      avatar.width = 64;
      avatar.height = 64;
      avatar.decoding = 'async';
      avatar.onerror = function () {
        avatar.style.display = 'none';
      };

      var authorText = el('div', 'overlay-bp-welcome-author-text');
      var kicker = el('div', 'overlay-bp-welcome-kicker');
      kicker.textContent = 'From the DropSync Team \uD83D\uDC4B';
      var authorSub = el('div', 'overlay-bp-welcome-author-sub');
      authorSub.textContent = 'Here to help you get listing';
      authorText.appendChild(kicker);
      authorText.appendChild(authorSub);
      author.appendChild(avatar);
      author.appendChild(authorText);

      var title = el('h2', 'overlay-bp-welcome-title');
      title.id = 'overlay-bp-welcome-title';
      title.textContent = 'Hey ' + WELCOME_NAME + ' — welcome to Bulk Poster';

      var pitch = el('p', 'overlay-bp-welcome-pitch');
      pitch.textContent =
        'Paste Amazon links here, and Bulk Poster turns them into eBay listings — simple and fast.';

      var p2 = el('p', 'overlay-bp-welcome-copy overlay-bp-welcome-type');
      p2.setAttribute('aria-live', 'polite');

      var actions1 = el('div', 'overlay-bp-welcome-actions overlay-bp-welcome-actions-single');
      var nextBtn = el('button', 'overlay-bp-welcome-primary');
      nextBtn.type = 'button';
      nextBtn.textContent = 'Next \u2014 show me the goal \uD83D\uDE80';
      actions1.appendChild(nextBtn);

      page1.appendChild(author);
      page1.appendChild(title);
      page1.appendChild(pitch);
      page1.appendChild(p2);
      page1.appendChild(actions1);

      /* Same typewriter as Product Hunter — plain text streams in,
         highlighted terms land as blue callout tags */
      function typeWelcomeCopy(target, segments, done) {
        var i = 0;
        var cursor = el('span', 'overlay-bp-welcome-cursor');
        cursor.setAttribute('aria-hidden', 'true');
        target.textContent = '';
        target.appendChild(cursor);

        function step() {
          if (i >= segments.length) {
            if (cursor.parentNode) cursor.parentNode.removeChild(cursor);
            if (done) done();
            return;
          }
          var seg = segments[i];
          i += 1;
          if (seg.mark) {
            var mark = el('strong', 'overlay-bp-welcome-term');
            mark.textContent = seg.text;
            target.insertBefore(mark, cursor);
            window.setTimeout(step, 28);
            return;
          }
          var chars = seg.text.split('');
          var c = 0;
          function tick() {
            if (c >= chars.length) {
              window.setTimeout(step, 40);
              return;
            }
            target.insertBefore(document.createTextNode(chars[c]), cursor);
            c += 1;
            window.setTimeout(tick, 16);
          }
          tick();
        }
        step();
      }

      window.setTimeout(function () {
        typeWelcomeCopy(p2, [
          { text: 'Paste your links, tap ' },
          { text: 'List to eBay', mark: true },
          { text: ', and DropSync builds the ' },
          { text: 'titles', mark: true },
          { text: ', ' },
          { text: 'photos', mark: true },
          { text: ' and ' },
          { text: 'pricing', mark: true },
          { text: ' for you' },
        ]);
      }, 280);

      /* —— Page 2: daily milestone —— */
      var page2 = el('div', 'overlay-bp-welcome-page');
      page2.dataset.page = '2';
      page2.hidden = true;

      var heroEmoji = el('div', 'overlay-bp-welcome-hero-emoji');
      heroEmoji.setAttribute('aria-hidden', 'true');
      heroEmoji.textContent = '\uD83C\uDFAF';

      var stepLabel = el('div', 'overlay-bp-welcome-step');
      stepLabel.textContent = 'Step 2 of 2 \u00B7 Your daily goal';

      var title2 = el('h2', 'overlay-bp-welcome-title');
      title2.id = 'overlay-bp-welcome-title-2';
      title2.textContent = 'Aim for 100 listings a day \uD83D\uDCAA';

      var p3 = el('p', 'overlay-bp-welcome-copy');
      p3.textContent =
        'After the warmup period, most people aim to list 100 items per day. That rhythm is how sellers start stacking real momentum.';

      var p4 = el('p', 'overlay-bp-welcome-copy');
      p4.appendChild(
        document.createTextNode(
          'You can always check your daily listing milestones in your '
        )
      );
      var dashLink = el('a', 'overlay-bp-welcome-link');
      dashLink.href = DASHBOARD_URL;
      dashLink.target = '_blank';
      dashLink.rel = 'noopener noreferrer';
      dashLink.textContent = 'dashboard';
      p4.appendChild(dashLink);
      p4.appendChild(document.createTextNode('. \u2728'));

      var chips = el('div', 'overlay-bp-welcome-chips');
      ['\uD83D\uDCC8 Build momentum', '\u26A1 Stay consistent', '\uD83C\uDFC6 Hit milestones'].forEach(
        function (label) {
          var chip = el('span', 'overlay-bp-welcome-chip');
          chip.textContent = label;
          chips.appendChild(chip);
        }
      );

      var actions2 = el('div', 'overlay-bp-welcome-actions overlay-bp-welcome-actions-single');
      var finishBtn = el('button', 'overlay-bp-welcome-primary');
      finishBtn.type = 'button';
      finishBtn.textContent = "Let's list \uD83D\uDE80";
      actions2.appendChild(finishBtn);

      page2.appendChild(heroEmoji);
      page2.appendChild(stepLabel);
      page2.appendChild(title2);
      page2.appendChild(p3);
      page2.appendChild(p4);
      page2.appendChild(chips);
      page2.appendChild(actions2);

      var dots = el('div', 'overlay-bp-welcome-dots');
      var dot1 = el('span', 'overlay-bp-welcome-dot is-active');
      var dot2 = el('span', 'overlay-bp-welcome-dot');
      dots.appendChild(dot1);
      dots.appendChild(dot2);

      card.appendChild(page1);
      card.appendChild(page2);
      card.appendChild(dots);
      root.appendChild(backdrop);
      root.appendChild(card);
      document.body.appendChild(root);

      function goToPage2() {
        page1.classList.remove('is-active');
        page1.hidden = true;
        page2.hidden = false;
        page2.classList.add('is-active');
        dot1.classList.remove('is-active');
        dot2.classList.add('is-active');
        root.setAttribute('aria-labelledby', 'overlay-bp-welcome-title-2');
        window.setTimeout(function () {
          try {
            finishBtn.focus();
          } catch (err) { /* ignore */ }
        }, 20);
      }

      function dismiss() {
        markWelcomeDone();
        /* Tear down welcome now so the empty-links modal can mount */
        try {
          if (root.parentNode) root.parentNode.removeChild(root);
        } catch (err) { /* ignore */ }
        queueEmptyLinksTip();
        window.setTimeout(focusPasteZone, 120);
      }

      nextBtn.addEventListener('click', goToPage2);
      finishBtn.addEventListener('click', dismiss);
      backdrop.addEventListener('click', function () {
        if (!page2.hidden) dismiss();
        else goToPage2();
      });
      document.addEventListener(
        'keydown',
        function onKey(e) {
          if (e.key === 'Escape') {
            document.removeEventListener('keydown', onKey);
            dismiss();
          }
        },
        true
      );
      window.setTimeout(function () {
        try {
          nextBtn.focus();
        } catch (err) { /* ignore */ }
      }, 30);
    } catch (err) {
      if (typeof console !== 'undefined' && console.error) {
        console.error('[bulk-poster welcome]', err);
      }
    }
  }

  function moveInto(parent, nodes) {
    nodes.forEach(function (n) {
      if (n) parent.appendChild(n);
    });
  }

  function takeUntil(start, stopPred) {
    var out = [];
    var n = start;
    while (n) {
      if (stopPred(n)) break;
      var next = n.nextElementSibling;
      out.push(n);
      n = next;
    }
    return out;
  }

  function isSubhead(n) {
    return n && n.classList && n.classList.contains('settings-subhead');
  }

  function isProgressOrAdd(n) {
    return (
      n &&
      n.classList &&
      (n.classList.contains('progress-container') ||
        n.classList.contains('add-links-container'))
    );
  }

  function groupButtons(section, ids, className, markerId) {
    if (!section || document.getElementById(markerId)) return null;
    var wrap = el('div', className);
    wrap.id = markerId;
    var moved = false;
    ids.forEach(function (id) {
      var btn = document.getElementById(id);
      if (!btn) return;
      wrap.appendChild(btn);
      moved = true;
    });
    if (!moved) return null;
    return wrap;
  }

  var BP_SPINNER_SVG =
    '<svg class="overlay-bp-spinner-svg" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">' +
    '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-opacity="0.25" stroke-width="3"></circle>' +
    '<path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"></path>' +
    '</svg>';

  /* DropSync flame mark — same as the Product Hunter header/footer */
  var BP_LOGO_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
    '<path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"/>' +
    '</svg>';

  /* Discord mark — Bootstrap Icons (MIT) */
  var BP_DISCORD_SVG =
    '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" focusable="false">' +
    '<path d="M13.545 2.907a13.2 13.2 0 0 0-3.257-1.011.05.05 0 0 0-.052.025c-.141.25-.297.577-.406.833a12.2 12.2 0 0 0-3.658 0 8 8 0 0 0-.412-.833.05.05 0 0 0-.052-.025c-1.125.194-2.22.534-3.257 1.011a.04.04 0 0 0-.021.018C.356 6.024-.213 9.047.066 12.032q.003.022.021.037a13.3 13.3 0 0 0 3.995 2.02.05.05 0 0 0 .056-.019q.463-.63.818-1.329a.05.05 0 0 0-.01-.059l-.018-.011a9 9 0 0 1-1.248-.595.05.05 0 0 1-.02-.066l.015-.019q.127-.095.248-.195a.05.05 0 0 1 .051-.007c2.619 1.196 5.454 1.196 8.041 0a.05.05 0 0 1 .053.007q.121.1.248.195a.05.05 0 0 1-.004.085 8 8 0 0 1-1.249.594.05.05 0 0 0-.03.03.05.05 0 0 0 .003.041c.24.465.515.909.817 1.329a.05.05 0 0 0 .056.019 13.2 13.2 0 0 0 4.001-2.02.05.05 0 0 0 .021-.037c.334-3.451-.559-6.449-2.366-9.106a.03.03 0 0 0-.02-.019m-8.198 7.307c-.789 0-1.438-.724-1.438-1.612s.637-1.613 1.438-1.613c.807 0 1.45.73 1.438 1.613 0 .888-.637 1.612-1.438 1.612m5.316 0c-.788 0-1.438-.724-1.438-1.612s.637-1.613 1.438-1.613c.807 0 1.451.73 1.438 1.613 0 .888-.631 1.612-1.438 1.612"/>' +
    '</svg>';

  /* Bootstrap Icons "stars" — the classic AI sparkle (MIT) */
  var SPARKLE_SVG =
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" viewBox="0 0 16 16" aria-hidden="true" focusable="false">' +
    '<path d="M7.657 6.247c.11-.33.576-.33.686 0l.645 1.937a2.89 2.89 0 0 0 1.829 1.828l1.936.645c.33.11.33.576 0 .686l-1.937.645a2.89 2.89 0 0 0-1.828 1.829l-.645 1.936a.361.361 0 0 1-.686 0l-.645-1.937a2.89 2.89 0 0 0-1.828-1.828l-1.937-.645a.361.361 0 0 1 0-.686l1.937-.645a2.89 2.89 0 0 0 1.828-1.828zM3.794 1.148a.217.217 0 0 1 .412 0l.387 1.162c.173.518.579.924 1.097 1.097l1.162.387a.217.217 0 0 1 0 .412l-1.162.387A1.73 1.73 0 0 0 4.593 5.69l-.387 1.162a.217.217 0 0 1-.412 0L3.407 5.69A1.73 1.73 0 0 0 2.31 4.593l-1.162-.387a.217.217 0 0 1 0-.412l1.162-.387A1.73 1.73 0 0 0 3.407 2.31zM10.863.099a.145.145 0 0 1 .274 0l.258.774c.115.346.386.617.732.732l.774.258a.145.145 0 0 1 0 .274l-.774.258a1.16 1.16 0 0 0-.732.732l-.258.774a.145.145 0 0 1-.274 0l-.258-.774a1.16 1.16 0 0 0-.732-.732L9.1 2.137a.145.145 0 0 1 0-.274l.774-.258c.346-.115.617-.386.732-.732z"/>' +
    '</svg>';

  /* Turn Opti-List into a premium "List to eBay" CTA with sparkle + AI badge */
  function enhanceListButton() {
    var btn = document.getElementById('list-btn');
    if (!btn || btn.dataset.overlayBpPremium === '1') return;
    btn.dataset.overlayBpPremium = '1';
    btn.classList.add('overlay-bp-list-premium');
    btn.setAttribute('aria-label', 'List to eBay — AI powered');

    btn.textContent = '';

    var icon = el('span', 'overlay-bp-list-icon');
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = SPARKLE_SVG;
    btn.appendChild(icon);

    var label = el('span', 'overlay-bp-list-label');
    label.textContent = 'List to eBay';
    btn.appendChild(label);

    var badge = el('span', 'overlay-bp-list-badge');
    badge.textContent = 'AI powered';
    btn.appendChild(badge);

    /* Block clicks while muted (covers keyboard shortcuts too) */
    btn.addEventListener(
      'click',
      function (e) {
        if (btn.classList.contains('is-muted') || btn.disabled) {
          e.preventDefault();
          e.stopImmediatePropagation();
          focusPasteZone();
        }
      },
      true
    );
  }

  function focusPasteZone() {
    var ta = document.getElementById('amazon-links');
    if (!ta) return;
    try {
      ta.focus();
      ta.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } catch (err) { /* ignore */ }
  }

  var bpPasteUnlocking = false;

  function prefersReducedMotionBp() {
    try {
      return (
        window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      );
    } catch (err) {
      return false;
    }
  }

  function finishPasteUnlock(done) {
    bpPasteUnlocking = false;
    document.body.classList.add('overlay-bp-paste-unlocked');
    document.body.classList.remove(
      'overlay-bp-paste-unlocking',
      'overlay-bp-paste-gates-open'
    );
    focusPasteZone();
    if (typeof done === 'function') done();
  }

  function unlockPasteGate(done, opts) {
    opts = opts || {};
    if (
      document.body.classList.contains('overlay-bp-paste-unlocked') ||
      document.body.classList.contains('overlay-bp-has-queue')
    ) {
      if (typeof done === 'function') done();
      return;
    }
    if (bpPasteUnlocking) return;

    if (opts.instant || prefersReducedMotionBp()) {
      finishPasteUnlock(done);
      return;
    }

    bpPasteUnlocking = true;
    document.body.classList.add('overlay-bp-paste-unlocking');
    window.requestAnimationFrame(function () {
      window.requestAnimationFrame(function () {
        document.body.classList.add('overlay-bp-paste-gates-open');
      });
    });
    window.setTimeout(function () {
      finishPasteUnlock(done);
    }, 580);
  }

  function pasteFromClipboard() {
    var ta = document.getElementById('amazon-links');
    var btn = document.getElementById('overlay-bp-paste-clip');
    if (!ta) return;

    function setBtnLabel(label) {
      if (btn) btn.textContent = label;
    }

    function applyText(text) {
      var incoming = String(text || '').trim();
      if (!incoming) {
        setBtnLabel('Clipboard empty \u2014 type or Ctrl+V');
        window.setTimeout(function () {
          setBtnLabel('Paste from clipboard');
        }, 1800);
        focusPasteZone();
        return;
      }
      insertAmazonLinksText(incoming);
      onAmazonLinksEdited();
      setBtnLabel('Pasted');
      window.setTimeout(function () {
        setBtnLabel('Paste from clipboard');
      }, 1200);
      focusPasteZone();
    }

    function failToManual() {
      setBtnLabel('Paste or type below');
      focusPasteZone();
      window.setTimeout(function () {
        setBtnLabel('Paste from clipboard');
      }, 2200);
    }

    if (bpPasteUnlocking) return;

    setBtnLabel('Unlocking\u2026');

    var pending = null;
    var clipSettled = false;
    var gateSettled = false;

    function maybeApply() {
      if (!gateSettled || !clipSettled) return;
      if (pending === null) {
        failToManual();
        return;
      }
      applyText(pending);
    }

    unlockPasteGate(function () {
      gateSettled = true;
      maybeApply();
    });

    setBtnLabel('Reading\u2026');
    var readPromise = null;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
        readPromise = navigator.clipboard.readText();
      }
    } catch (err) {
      readPromise = null;
    }

    if (readPromise && typeof readPromise.then === 'function') {
      readPromise
        .then(function (clip) {
          pending = clip;
          clipSettled = true;
          maybeApply();
        })
        .catch(function () {
          pending = null;
          clipSettled = true;
          maybeApply();
        });
      return;
    }

    pending = null;
    clipSettled = true;
    maybeApply();
  }

  function syncListCta(hasLinks) {
    var btn = document.getElementById('list-btn');
    if (!btn) return;
    var ready = !!hasLinks;
    btn.classList.toggle('is-muted', !ready);
    btn.disabled = !ready;
    btn.setAttribute('aria-disabled', ready ? 'false' : 'true');
    if (ready) {
      btn.removeAttribute('title');
    } else {
      btn.title = 'Paste Amazon links above to unlock';
    }
    if (ready) {
      window.setTimeout(function () {
        if (!hasAmazonLinks()) return;
        var again = document.getElementById('list-btn');
        if (!again) return;
        again.classList.remove('is-muted');
        again.disabled = false;
        again.setAttribute('aria-disabled', 'false');
        again.removeAttribute('title');
      }, 80);
    }
  }

  var BP_CTA_BASE_MESSAGE = '';
  var BP_CTA_READY_MESSAGE = '';
  var bpCtaTypeTimer = null;
  var bpCtaStarted = false;
  var bpCtaHasLinks = false;

  function typeBpCtaLine(text) {
    var hint = document.getElementById('overlay-bp-cta-hint');
    if (!hint) return;
    if (bpCtaTypeTimer) {
      window.clearTimeout(bpCtaTypeTimer);
      bpCtaTypeTimer = null;
    }
    hint.classList.remove('overlay-bp-typewriter');
    var msg = String(text || '').trim();
    hint.textContent = msg;
    hint.hidden = !msg;
  }

  function startCtaHint() {
    if (bpCtaStarted) return;
    bpCtaStarted = true;
    typeBpCtaLine(bpCtaHasLinks ? BP_CTA_READY_MESSAGE : BP_CTA_BASE_MESSAGE);
  }

  /* Only update on real transitions (empty <-> has links) */
  function syncCtaHint(hasLinks) {
    if (bpCtaHasLinks === hasLinks) return;
    bpCtaHasLinks = hasLinks;
    if (!bpCtaStarted) return;
    /* Blue button speaks for itself — no "Ready to list" echo */
    typeBpCtaLine(hasLinks ? '' : BP_CTA_BASE_MESSAGE);
  }

  /* Live product count + queue refresh */
  var bpLastLinksSnap = null;

  function updateLinkCounter() {
    var snap = readAmazonLinksText();
    if (bpWipingQueue && String(snap || '').trim()) {
      /* Mid-wipe: vendor/storage tried to refill — stamp empty again */
    var ta = document.getElementById('amazon-links');
      if (ta) ta.value = '';
      snap = '';
    }
    if (String(snap || '').trim()) {
      clearForceEmptyFlag();
    }
    if (snap === bpLastLinksSnap) {
      /* Value unchanged — still force CTA/chip sync once queue parse is cheap */
      var nQuick = bpQueueItems ? bpQueueItems.length : 0;
      if (String(snap || '').trim() && nQuick === 0) {
        /* Stale empty cache with non-empty field — force full parse */
      } else {
        syncListCta(nQuick > 0);
        return;
      }
    }
    bpLastLinksSnap = snap;
    refreshQueueUi();
  }

  function isAmazonLinksField(el) {
    return !!(el && el.id === 'amazon-links');
  }

  function isPasteAreaTarget(el) {
    if (!el) return false;
    if (isAmazonLinksField(el)) return true;
    return !!(el.closest && el.closest('.overlay-bp-paste-main'));
  }

  function readClipboardFromEvent(e) {
    try {
      if (e && e.clipboardData) {
        return (
          e.clipboardData.getData('text/plain') ||
          e.clipboardData.getData('text') ||
          ''
        );
      }
    } catch (err) { /* ignore */ }
    return '';
  }

  function scrubBulkLinksPollution() {
    var ta = document.getElementById('amazon-links');
    if (!ta) return;
    var raw = String(ta.value || '');
    if (
      !/Enter keyword\(s\) in the text field to get started/i.test(raw) &&
      !/Send to Bulk Poster whenever you/i.test(raw)
    ) {
      return;
    }
    var cleaned = raw
      .split(/\r?\n/)
      .filter(function (line) {
        if (/Enter keyword\(s\) in the text field to get started/i.test(line)) return false;
        if (/Send to Bulk Poster whenever you/i.test(line)) return false;
        return true;
      })
      .join('\n')
      .replace(/^\s+|\s+$/g, '');
    if (cleaned === raw.replace(/^\s+|\s+$/g, '')) return;
    ta.value = cleaned;
    try {
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      ta.dispatchEvent(new Event('change', { bubbles: true }));
    } catch (err) { /* ignore */ }
  }

  function insertAmazonLinksText(incoming) {
    var ta = document.getElementById('amazon-links');
    if (!ta) return;
    var add = String(incoming || '').replace(/\r\n/g, '\n').trim();
    if (!add) return;
    var prev = String(ta.value || '').replace(/\r\n/g, '\n').trim();
    ta.value = prev ? prev + '\n' + add : add;
    try {
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      ta.dispatchEvent(new Event('change', { bubbles: true }));
    } catch (err) { /* ignore */ }
  }

  function onAmazonLinksEdited() {
    scrubBulkLinksPollution();
    bpLastLinksSnap = null;
    updateLinkCounter();
  }

  function isPasteGateLocked() {
    return (
      !document.body.classList.contains('overlay-bp-paste-unlocked') &&
      !document.body.classList.contains('overlay-bp-has-queue')
    );
  }

  function wireLinkCounter() {
    if (document.documentElement.dataset.overlayBpCountWired === '1') {
      bpLastLinksSnap = null;
      onAmazonLinksEdited();
      return;
    }
    document.documentElement.dataset.overlayBpCountWired = '1';

    /* Delegate — vendor may replace #amazon-links after boot */
    function onFieldEvent(e) {
      if (!isAmazonLinksField(e.target)) return;
      onAmazonLinksEdited();
    }
    document.addEventListener('input', onFieldEvent, true);
    document.addEventListener('change', onFieldEvent, true);
    document.addEventListener(
      'paste',
      function (e) {
        if (!isPasteAreaTarget(e.target)) return;
        var clip = readClipboardFromEvent(e);
        if (isPasteGateLocked()) {
          e.preventDefault();
          unlockPasteGate(function () {
            if (clip) insertAmazonLinksText(clip);
            onAmazonLinksEdited();
          });
          return;
        }
        bpLastLinksSnap = null;
        window.setTimeout(onAmazonLinksEdited, 0);
        window.setTimeout(onAmazonLinksEdited, 50);
        window.setTimeout(onAmazonLinksEdited, 200);
      },
      true
    );
    document.addEventListener(
      'keyup',
      function (e) {
        if (!isAmazonLinksField(e.target)) return;
        onAmazonLinksEdited();
      },
      true
    );

    onAmazonLinksEdited();
    [100, 300, 800, 1600, 3000].forEach(function (ms) {
      window.setTimeout(onAmazonLinksEdited, ms);
    });

    /* Catch silent value writes (no input event) */
    window.setInterval(function () {
      var ta = document.getElementById('amazon-links');
      if (!ta) return;
      var now = String(ta.value != null ? ta.value : '');
      if (now === bpLastLinksSnap) return;
      onAmazonLinksEdited();
    }, 400);
  }

  function hideUnusedListButtons() {
    var btn = document.getElementById('standard-listing-button');
    if (!btn) return;
    btn.hidden = true;
    btn.setAttribute('aria-hidden', 'true');
    btn.style.display = 'none';
    btn.classList.add('overlay-bp-hidden-tool');
  }

  function extractAsinFromLine(line) {
    var raw = String(line || '')
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .trim();
    if (!raw) return null;
    if (/media-amazon|images\/I\//i.test(raw)) return null;
    /* Accept full URLs, /dp/ASIN, asin=ASIN, or bare ASIN */
    var m = raw.match(/\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})(?:[/?#&]|$)/i);
    if (m) return m[1].toUpperCase();
    m = raw.match(/(?:^|[/?#&=])asin=([A-Z0-9]{10})\b/i);
    if (m) return m[1].toUpperCase();
    m = raw.match(/\b([A-Z0-9]{10})\b/i);
    if (m && /[A-Z]/i.test(m[1]) && /\d/.test(m[1])) return m[1].toUpperCase();
    if (/^[A-Z0-9]{10}$/i.test(raw)) return raw.toUpperCase();
    return null;
  }

  function readAmazonLinksText() {
    var ta = document.getElementById('amazon-links');
    if (!ta) return '';
    return String(ta.value != null ? ta.value : ta.textContent || '');
  }

  function parseQueueFromTextarea() {
    var items = [];
    var seen = {};
    String(readAmazonLinksText())
      .split(/\r?\n/)
      .forEach(function (line) {
        var asin = extractAsinFromLine(line);
        if (!asin || seen[asin]) return;
        seen[asin] = true;
        loadMetaCacheFromSession(asin);
        var cached = bpMetaCache[asin] || {};
        items.push({
          asin: asin,
          url: 'https://www.amazon.com/dp/' + asin,
          title: cached.title || '',
          image: cached.image || '',
        });
      });
    bpQueueItems = items;
    return items;
  }

  function writeQueueToTextarea(items) {
    var ta = document.getElementById('amazon-links');
    if (!ta) return;
    ta.value = (items || [])
      .map(function (it) {
        return it.url;
      })
      .join('\n');
    try {
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      ta.dispatchEvent(new Event('change', { bubbles: true }));
    } catch (err) { /* ignore */ }
  }

  function setDomCounter(id, value) {
    var node = document.getElementById(id);
    if (!node) return;
    var text = String(value);
    if ('value' in node && node.tagName === 'INPUT') node.value = text;
    else node.textContent = text;
  }

  function looksLikeAmazonLinkBag(raw) {
    var s = String(raw || '');
    if (s.length < 8) return false;
    return /amazon\.[a-z.]+\/(?:dp|gp\/product|gp\/aw\/d)\//i.test(s) ||
      /\/dp\/[A-Z0-9]{10}/i.test(s);
  }

  function storageValueMentionsAsins(val, asins) {
    if (!asins || !asins.length) return looksLikeAmazonLinkBag(val);
    var s = typeof val === 'string' ? val : '';
    try {
      if (typeof val !== 'string') s = JSON.stringify(val);
    } catch (err) {
      return false;
    }
    if (!s) return false;
    for (var i = 0; i < asins.length; i++) {
      if (s.indexOf(asins[i]) >= 0) return true;
    }
    return looksLikeAmazonLinkBag(s) && asins.length > 0;
  }

  /** Clear must wipe UI + every place the queue can come back from after refresh */
  function wipeBulkPosterState() {
    bpWipingQueue = true;
    var beforeItems = parseQueueFromTextarea();
    var asins = beforeItems.map(function (it) {
      return it.asin;
    });

    var ta = document.getElementById('amazon-links');
    if (ta) {
      ta.value = '';
      try {
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        ta.dispatchEvent(new Event('change', { bubbles: true }));
      } catch (err) { /* ignore */ }
    }
    var addTa = document.getElementById('add-links');
    if (addTa) {
      addTa.value = '';
      try {
        addTa.dispatchEvent(new Event('input', { bubbles: true }));
        addTa.dispatchEvent(new Event('change', { bubbles: true }));
      } catch (err) { /* ignore */ }
    }

    bpMetaCache = {};
    bpQueueItems = [];
    bpLastLinksSnap = null;

    try {
      var keys = [];
      for (var i = 0; i < sessionStorage.length; i++) {
        var sk = sessionStorage.key(i);
        if (sk && sk.indexOf('bp_meta_') === 0) keys.push(sk);
      }
      keys.forEach(function (k) {
        sessionStorage.removeItem(k);
      });
    } catch (err) { /* ignore */ }

    try {
      for (var li = localStorage.length - 1; li >= 0; li--) {
        var lk = localStorage.key(li);
        if (!lk || lk.indexOf('_overlay_') === 0) continue;
        var lv = localStorage.getItem(lk);
        if (storageValueMentionsAsins(lv, asins) || looksLikeAmazonLinkBag(lv)) {
          localStorage.removeItem(lk);
        }
      }
    } catch (err) { /* ignore */ }

    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        var removeKeys = [BP_META_KEY, TRANSFER_KEY];
        var stamp = {};
        stamp[BP_FORCE_EMPTY_KEY] = Date.now();
        /* Stamp first so a refresh mid-wipe still stays empty */
        chrome.storage.local.set(stamp, function () {
          chrome.storage.local.get(null, function (all) {
            try {
              Object.keys(all || {}).forEach(function (key) {
                if (key === BP_FORCE_EMPTY_KEY) return;
                if (key.indexOf('_overlay_') === 0) {
                  if (
                    key === TRANSFER_KEY ||
                    key === BP_META_KEY ||
                    key.indexOf('bulk') >= 0 ||
                    key.indexOf('transfer') >= 0
                  ) {
                    removeKeys.push(key);
                  }
                  return;
                }
                if (storageValueMentionsAsins(all[key], asins)) removeKeys.push(key);
              });
            } catch (err) { /* ignore */ }
            var uniq = {};
            removeKeys.forEach(function (k) {
              uniq[k] = true;
            });
            chrome.storage.local.remove(Object.keys(uniq));
          });
        });
      }
    } catch (err) { /* ignore */ }

    setDomCounter('position-input', 0);
    setDomCounter('total-links-label', 0);
    setDomCounter('successful-listings', 0);
    setDomCounter('failed-listings', 0);

    document.body.classList.remove(
      'overlay-bp-has-queue',
      'overlay-bp-paste-unlocked',
      'overlay-bp-paste-unlocking',
      'overlay-bp-paste-gates-open'
    );

    if (bpRunActive) bpEndRun(false);
    clearRunFeed();
    removeRunFeed();
    refreshQueueUi();
    publishPosterChrome(true);

    /* Vendor often restores from storage a beat later — stamp it empty again */
    [40, 120, 400, 1000].forEach(function (ms) {
      window.setTimeout(function () {
        var again = document.getElementById('amazon-links');
        if (again && String(again.value || '').trim()) {
          again.value = '';
          try {
            again.dispatchEvent(new Event('input', { bubbles: true }));
            again.dispatchEvent(new Event('change', { bubbles: true }));
          } catch (err) { /* ignore */ }
        }
        refreshQueueUi();
        if (ms >= 1000) bpWipingQueue = false;
      }, ms);
    });
  }

  function clearForceEmptyFlag() {
    try {
      if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) return;
      chrome.storage.local.remove(BP_FORCE_EMPTY_KEY);
    } catch (err) { /* ignore */ }
  }

  function enforceForceEmptyIfNeeded() {
    try {
      if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) return;
      chrome.storage.local.get(BP_FORCE_EMPTY_KEY, function (data) {
        if (!data || !data[BP_FORCE_EMPTY_KEY]) return;
        var ta = document.getElementById('amazon-links');
        if (ta && String(ta.value || '').trim()) {
          ta.value = '';
          try {
            ta.dispatchEvent(new Event('input', { bubbles: true }));
            ta.dispatchEvent(new Event('change', { bubbles: true }));
          } catch (err) { /* ignore */ }
        }
        document.body.classList.remove('overlay-bp-has-queue', 'overlay-bp-paste-unlocked');
        refreshQueueUi();
      });
    } catch (err) { /* ignore */ }
  }

  function removeQueueAsin(asin) {
    var next = parseQueueFromTextarea().filter(function (it) {
      return it.asin !== asin;
    });
    writeQueueToTextarea(next);
    refreshQueueUi();
  }

  function loadMetaCacheFromSession(asin) {
    if (bpMetaCache[asin]) return;
    try {
      var raw = sessionStorage.getItem('bp_meta_' + asin);
      if (!raw) return;
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') bpMetaCache[asin] = parsed;
    } catch (err) { /* ignore */ }
  }

  /** Title/image come from the live Amazon DP tab (opti-amazon-capture), not OG fetch. */
  function applyBpMetaMap(map) {
    if (!map || typeof map !== 'object') return false;
    var changed = false;
    Object.keys(map).forEach(function (asin) {
      var m = map[asin];
      if (!m || typeof m !== 'object') return;
      var next = {
        title: String(m.title || '').trim(),
        image: String(m.image || '').trim(),
        fetched: true,
      };
      var prev = bpMetaCache[asin];
      if (
        !prev ||
        prev.title !== next.title ||
        prev.image !== next.image
      ) {
        bpMetaCache[asin] = next;
        changed = true;
        try {
          sessionStorage.setItem('bp_meta_' + asin, JSON.stringify(next));
        } catch (err) { /* ignore */ }
      }
    });
    return changed;
  }

  function loadBpMetaFromStorage() {
    try {
      if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) return;
      chrome.storage.local.get(BP_META_KEY, function (data) {
        if (applyBpMetaMap(data && data[BP_META_KEY])) refreshQueueUi();
      });
    } catch (err) { /* ignore */ }
  }

  function watchBpQueueMeta() {
    loadBpMetaFromStorage();
    try {
      if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.onChanged) {
        return;
      }
      chrome.storage.onChanged.addListener(function (changes, area) {
        if (area !== 'local' || !changes[BP_META_KEY]) return;
        if (applyBpMetaMap(changes[BP_META_KEY].newValue)) refreshQueueUi();
      });
    } catch (err) { /* ignore */ }
  }

  function queueStatusForIndex(index, pos, total) {
    if (bpRunActive || (pos > 0 && total > 0)) {
      if (pos > 0 && index + 1 < pos) return { key: 'done', label: 'Done' };
      if (pos > 0 && index + 1 === pos) return { key: 'current', label: 'Listing\u2026' };
      if (!bpRunActive && pos >= total && index + 1 <= total) {
        return { key: 'done', label: 'Done' };
      }
    }
    return { key: 'queued', label: 'Queued' };
  }

  function updateRunBar() {
    var label = document.getElementById('overlay-bp-run-label');
    var hint = document.getElementById('overlay-bp-run-hint');
    var pctEl = document.getElementById('overlay-bp-run-pct');
    var runBar = document.getElementById('overlay-bp-run-bar');
    var items = bpQueueItems.length ? bpQueueItems : parseQueueFromTextarea();
    var pos = bpReadInt('position-input');
    var total = bpReadInt('total-links-label') || items.length;
    var pct = 0;
    try {
      pct = bpReadProgressPct();
    } catch (err) { /* defined later in file; safe once booted */ }

    var statusText = 'Run status';
    var hintText = 'Pause, position, progress';
    var showRun = !!(bpRunActive || (pos > 0 && items.length > 0));
    if (!items.length) {
      statusText = 'Run status';
      hintText = 'Idle';
      showRun = !!bpRunActive;
    } else if (bpRunActive || pos > 0) {
      var cur = Math.min(Math.max(pos || 1, 1), total || items.length);
      statusText = 'Listing ' + cur + ' of ' + (total || items.length);
      hintText = bpRunActive ? 'In progress' : 'Paused / ready';
      showRun = true;
    } else {
      statusText = items.length + ' ready';
      hintText = 'Controls when you list';
      showRun = false;
    }

    if (label) label.textContent = statusText;
    if (hint) hint.textContent = hintText;
    if (pctEl) {
      pctEl.textContent = showRun && pct > 0 ? Math.round(pct) + '%' : '';
    }
    if (runBar) {
      runBar.hidden = !showRun;
      runBar.classList.toggle('is-visible', showRun);
      if (showRun && bpRunActive) runBar.open = true;
    }
  }

  function refreshQueueUi() {
    var list = document.getElementById('overlay-bp-queue-list');
    var chip = document.getElementById('overlay-bp-link-count');
    var items = parseQueueFromTextarea();
    var n = items.length;

    if (chip) {
      chip.textContent = n === 1 ? '1 product' : n + ' products';
      chip.classList.toggle('has-links', n > 0);
    }
    syncCtaHint(n > 0);
    syncListCta(n > 0);
    document.body.classList.toggle('overlay-bp-has-queue', n > 0);
    if (n > 0) {
      document.body.classList.add('overlay-bp-paste-unlocked');
    } else if (!bpPasteUnlocking) {
      document.body.classList.remove(
        'overlay-bp-paste-unlocked',
        'overlay-bp-paste-unlocking',
        'overlay-bp-paste-gates-open'
      );
    }

    var sub = document.querySelector('.overlay-bp-hero-sub');
    if (sub) {
      sub.textContent = n > 0
        ? 'Products ready \u2014 hit List to eBay'
        : 'Step 1: paste Amazon links below';
    }

    if (!list) {
      updateRunBar();
      return;
    }

    var pos = bpReadInt('position-input');
    var total = bpReadInt('total-links-label') || items.length;
    list.innerHTML = '';
    list.hidden = n === 0;
    list.classList.toggle('is-empty', n === 0);

    if (!items.length) {
      updateRunBar();
      return;
    }

    items.forEach(function (item, i) {
      var st = queueStatusForIndex(i, pos, total);
      var row = el('div', 'overlay-bp-queue-row is-' + st.key);
      row.dataset.asin = item.asin;
      row.dataset.index = String(i);

      var thumb = el('div', 'overlay-bp-queue-thumb');
      if (item.image) {
        var img = document.createElement('img');
        img.src = item.image;
        img.alt = '';
        img.loading = 'lazy';
        img.referrerPolicy = 'no-referrer';
        thumb.appendChild(img);
      } else {
        thumb.classList.add('is-placeholder');
        thumb.textContent = item.asin.slice(0, 4);
      }

      var main = el('div', 'overlay-bp-queue-main');
      var titleEl = el('div', 'overlay-bp-queue-title');
      titleEl.textContent = item.title || ('Waiting for Amazon\u2026 ' + item.asin);
      var metaEl = el('div', 'overlay-bp-queue-meta');
      metaEl.textContent = item.asin;
      main.appendChild(titleEl);
      main.appendChild(metaEl);

      var statusChip = el('span', 'overlay-bp-queue-chip is-' + st.key);
      statusChip.textContent = st.label;

      var remove = el('button', 'overlay-bp-queue-remove');
      remove.type = 'button';
      remove.setAttribute('aria-label', 'Remove ' + item.asin);
      remove.textContent = '\u00d7';
      remove.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        removeQueueAsin(item.asin);
      });

      row.appendChild(thumb);
      row.appendChild(main);
      row.appendChild(statusChip);
      row.appendChild(remove);
      list.appendChild(row);
    });

    updateRunBar();
  }

  function styleHeader() {
    var header = document.querySelector('header');
    if (!header || header.dataset.overlayBpHeader === '1') return;
    header.dataset.overlayBpHeader = '1';
    var h1 = header.querySelector('h1');
    if (!h1) return;

    var brand = el('div', 'overlay-bp-brand');
    var logo = el('span', 'overlay-bp-logo');
    logo.setAttribute('aria-hidden', 'true');
    logo.innerHTML = BP_LOGO_SVG;
    brand.appendChild(logo);
    var mark = el('span', 'overlay-bp-mark');
    mark.textContent = 'DropSync';
    var product = el('span', 'overlay-bp-product');
    product.textContent = 'Bulk Poster';
    brand.appendChild(mark);
    brand.appendChild(product);

    h1.textContent = '';
    h1.appendChild(brand);

    var actions = el('div', 'overlay-bp-header-actions');
    actions.appendChild(discordLink('overlay-bp-discord', 'Community'));
    header.appendChild(actions);
  }

  /* —— Boot splash + page reveal — same choreography as Product Hunter —— */

  function showBootSplash() {
    if (document.getElementById('overlay-bp-splash')) return;
    var splash = el('div', 'overlay-bp-splash');
    splash.id = 'overlay-bp-splash';
    splash.setAttribute('role', 'status');

    var inner = el('div', 'overlay-bp-splash-inner');
    var logo = el('div', 'overlay-bp-splash-logo');
    logo.setAttribute('aria-hidden', 'true');
    logo.innerHTML = BP_LOGO_SVG;
    inner.appendChild(logo);
    var spin = el('div', 'overlay-bp-splash-spinner');
    spin.setAttribute('aria-hidden', 'true');
    spin.innerHTML = BP_SPINNER_SVG;
    inner.appendChild(spin);
    var label = el('div', 'overlay-bp-splash-label');
    label.textContent = 'Preparing Bulk Poster\u2026';
    inner.appendChild(label);
    splash.appendChild(inner);
    document.body.appendChild(splash);
  }

  var bootSequenceDone = false;
  var pendingTransferToast = null;

  function finishBootSequence() {
    if (bootSequenceDone) return;
    bootSequenceDone = true;

    var splash = document.getElementById('overlay-bp-splash');
    if (splash) {
      splash.classList.add('is-leaving');
      window.setTimeout(function () {
        if (splash.parentNode) splash.parentNode.removeChild(splash);
      }, 500);
    }

    /* Two frames so the hidden state is committed before transitioning */
    window.requestAnimationFrame(function () {
      window.requestAnimationFrame(function () {
        document.body.classList.add('overlay-bp-reveal');
        document.body.classList.remove('overlay-bp-preveal');
      });
    });

    /* Welcome modal (first visit) and any queued transfer toast enter
       once the panels have landed */
    window.setTimeout(function () {
      startCtaHint();
      if (!welcomeDismissed) {
        showWelcomeModal();
      } else {
        focusPasteZone();
      }
      if (pendingTransferToast) {
        var info = pendingTransferToast;
        pendingTransferToast = null;
        showBulkTransferToast(info.count, info.keywords);
        refreshQueueUi();
        focusPasteZone();
      }
    }, 700);
  }

  /* Fixed status bar at the bottom — same language as Product Hunter */
  function ensureFooter() {
    if (document.querySelector('.overlay-bp-footer')) return;

    var footer = el('footer', 'overlay-bp-footer');

    var brand = el('div', 'overlay-bp-footer-brand');
    var logo = el('span', 'overlay-bp-footer-logo');
    logo.setAttribute('aria-hidden', 'true');
    logo.innerHTML = BP_LOGO_SVG;
    brand.appendChild(logo);
    var brandName = el('span', 'overlay-bp-footer-name');
    brandName.textContent = 'DropSync';
    brand.appendChild(brandName);
    var brandProduct = el('span', 'overlay-bp-footer-product');
    brandProduct.textContent = 'Bulk Poster';
    brand.appendChild(brandProduct);
    footer.appendChild(brand);

    var status = el('div', 'overlay-bp-footer-status');
    var dot = el('span', 'overlay-bp-footer-dot');
    dot.setAttribute('aria-hidden', 'true');
    status.appendChild(dot);
    var statusText = el('span', 'overlay-bp-footer-status-text');
    statusText.textContent = 'Ready to list';
    status.appendChild(statusText);
    footer.appendChild(status);

    var right = el('div', 'overlay-bp-footer-links');
    var keysBtn = el('button', 'overlay-bp-footer-keys');
    keysBtn.type = 'button';
    keysBtn.title = 'Keyboard shortcuts';
    keysBtn.setAttribute('aria-label', 'Keyboard shortcuts');
    keysBtn.textContent = '?';
    keysBtn.addEventListener('click', function () {
      toggleBpShortcutSheet();
    });
    right.appendChild(keysBtn);
    var version = '';
    try {
      if (window.chrome && chrome.runtime && chrome.runtime.getManifest) {
        version = chrome.runtime.getManifest().version || '';
      }
    } catch (err) { /* ignore */ }
    if (version) {
      var ver = el('span', 'overlay-bp-footer-version');
      ver.textContent = 'v' + version;
      right.appendChild(ver);
    }
    var community = el('a', 'overlay-bp-footer-community');
    community.href = DISCORD_URL;
    community.target = '_blank';
    community.rel = 'noopener noreferrer';
    var dIcon = el('span', 'overlay-bp-discord-icon');
    dIcon.setAttribute('aria-hidden', 'true');
    dIcon.innerHTML = BP_DISCORD_SVG;
    community.appendChild(dIcon);
    community.appendChild(document.createTextNode('Community'));
    right.appendChild(community);
    footer.appendChild(right);

    document.body.appendChild(footer);
  }

  function buildTabs(sections) {
    var shell = el('details', 'overlay-bp-config');
    shell.open = false;

    var summary = el('summary', 'overlay-bp-config-summary');
    var title = el('span', 'overlay-bp-config-title');
    title.textContent = 'Configure';
    var hint = el('span', 'overlay-bp-config-hint');
    hint.textContent = 'Clear, defaults, and advanced';
    var chevron = el('span', 'overlay-bp-config-chevron');
    chevron.setAttribute('aria-hidden', 'true');
    summary.appendChild(title);
    summary.appendChild(hint);
    summary.appendChild(chevron);
    shell.appendChild(summary);

    var body = el('div', 'overlay-bp-config-body');

    var tabs = el('div', 'overlay-bp-tabs');
    tabs.setAttribute('role', 'tablist');
    var panes = el('div', 'overlay-bp-panes');

    sections.forEach(function (sec, index) {
      var tabId = 'overlay-bp-tab-' + sec.id;
      var paneId = 'overlay-bp-pane-' + sec.id;

      var tab = el('button', 'overlay-bp-tab');
      tab.type = 'button';
      tab.id = tabId;
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-controls', paneId);
      tab.setAttribute('aria-selected', index === 0 ? 'true' : 'false');
      tab.dataset.tab = sec.id;
      tab.textContent = sec.label;
      if (index === 0) tab.classList.add('is-active');

      var pane = el('div', 'overlay-bp-pane overlay-bp-panel-body');
      pane.id = paneId;
      pane.setAttribute('role', 'tabpanel');
      pane.setAttribute('aria-labelledby', tabId);
      pane.hidden = index !== 0;
      if (index === 0) pane.classList.add('is-active');
      moveInto(pane, sec.nodes);

      tabs.appendChild(tab);
      panes.appendChild(pane);
    });

    tabs.addEventListener('click', function (e) {
      var btn = e.target.closest('.overlay-bp-tab');
      if (!btn || !tabs.contains(btn)) return;
      var id = btn.dataset.tab;
      Array.prototype.forEach.call(tabs.querySelectorAll('.overlay-bp-tab'), function (t) {
        var on = t === btn;
        t.classList.toggle('is-active', on);
        t.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      Array.prototype.forEach.call(panes.querySelectorAll('.overlay-bp-pane'), function (p) {
        var on = p.id === 'overlay-bp-pane-' + id;
        p.hidden = !on;
        p.classList.toggle('is-active', on);
      });
    });

    if (sections.length) {
    body.appendChild(tabs);
    body.appendChild(panes);
    }
    shell.appendChild(body);
    return shell;
  }

  function layoutSection(section) {
    if (!section || section.dataset.overlayBpLaidOut === '1') return;
    section.dataset.overlayBpLaidOut = '1';

    var h2 = section.querySelector('h2');
    var intro =
      h2 && h2.nextElementSibling && h2.nextElementSibling.tagName === 'P'
        ? h2.nextElementSibling
        : null;
    var textarea = section.querySelector('textarea#amazon-links');
    var textareaWrap = textarea && textarea.parentElement;
    var buttonGroup = section.querySelector('.button-group');
    var position = section.querySelector('.position-container');
    var progress = section.querySelector('.progress-container');
    var addLinks = section.querySelector('.add-links-container');

    var primary = groupButtons(
      section,
      PRIMARY_IDS,
      'overlay-bulk-actions',
      'overlay-bulk-actions'
    );
    var secondary = groupButtons(
      section,
      SECONDARY_IDS,
      'overlay-bulk-actions-secondary',
      'overlay-bulk-actions-secondary'
    );

    var workspace = el('div', 'overlay-bp-workspace');

    /* 1) Queue */
    var hero = el('div', 'overlay-bp-hero');
    var heroTop = el('div', 'overlay-bp-hero-top');

    var heroText = el('div', 'overlay-bp-hero-text');
    var title = el('h2', 'overlay-bp-hero-title');
    var titleIcon = el('span', 'overlay-bp-hero-icon');
    titleIcon.setAttribute('aria-hidden', 'true');
    titleIcon.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      '<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/>' +
      '<line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>' +
      '</svg>';
    title.appendChild(titleIcon);
    var titleLabel = el('span', 'overlay-bp-hero-title-label');
    titleLabel.textContent = 'Queue';
    title.appendChild(titleLabel);
    heroText.appendChild(title);
    var sub = el('p', 'overlay-bp-hero-sub');
    sub.textContent = 'Step 1: paste Amazon links below';
    heroText.appendChild(sub);
    heroTop.appendChild(heroText);

    var heroMeta = el('div', 'overlay-bp-hero-meta');
    var linkCount = el('span', 'overlay-bp-link-count');
    linkCount.id = 'overlay-bp-link-count';
    linkCount.textContent = '0 products';
    heroMeta.appendChild(linkCount);
    heroTop.appendChild(heroMeta);

    if (h2) h2.remove();
    if (intro) intro.remove();

    hero.appendChild(heroTop);

    var heroBody = el('div', 'overlay-bp-hero-body');

    /* Empty state = big paste dropzone (the one obvious action) */
    var pasteBlock = el('div', 'overlay-bp-paste overlay-bp-paste-main');
    pasteBlock.id = 'overlay-bp-paste-main';

    var pasteZone = el('div', 'overlay-bp-paste-zone');
    pasteZone.id = 'overlay-bp-paste-zone';
    pasteZone.setAttribute('role', 'button');
    pasteZone.tabIndex = 0;
    pasteZone.setAttribute('aria-label', 'Paste Amazon product links');

    var zoneIcon = el('div', 'overlay-bp-paste-zone-icon');
    zoneIcon.setAttribute('aria-hidden', 'true');
    zoneIcon.innerHTML =
      '<svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">' +
      '<rect x="10" y="8" width="28" height="34" rx="4" stroke="currentColor" stroke-width="1.75"/>' +
      '<path d="M18 16h12M18 22h12M18 28h8" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/>' +
      '<circle cx="34" cy="34" r="10" fill="var(--ds-card)" stroke="currentColor" stroke-width="1.75"/>' +
      '<path d="M34 29v10M29 34h10" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/>' +
      '</svg>';

    var zoneTitle = el('div', 'overlay-bp-paste-zone-title');
    zoneTitle.textContent = 'Paste Amazon links here';
    var zoneSub = el('p', 'overlay-bp-paste-zone-sub');
    zoneSub.textContent = 'One product URL per line \u2014 then List to eBay.';

    var zoneActions = el('div', 'overlay-bp-paste-zone-actions');
    var pasteClipBtn = el('button', 'overlay-bp-paste-clip');
    pasteClipBtn.type = 'button';
    pasteClipBtn.id = 'overlay-bp-paste-clip';
    pasteClipBtn.textContent = 'Paste from clipboard';
    zoneActions.appendChild(pasteClipBtn);

    pasteZone.appendChild(zoneIcon);
    pasteZone.appendChild(zoneTitle);
    pasteZone.appendChild(zoneSub);
    pasteZone.appendChild(zoneActions);

    var pasteLabel = el('label', 'overlay-bp-paste-label');
    pasteLabel.htmlFor = 'amazon-links';
    pasteLabel.textContent = 'Amazon links';
    pasteBlock.appendChild(pasteLabel);

    pasteBlock.appendChild(pasteZone);

    if (textareaWrap) {
      textareaWrap.classList.add('overlay-bp-paste-wrap');
      pasteBlock.appendChild(textareaWrap);
    }
    if (textarea) {
      textarea.setAttribute(
        'placeholder',
        'Paste Amazon links here — one product URL per line\nhttps://www.amazon.com/dp/\u2026'
      );
      textarea.setAttribute('aria-label', 'Amazon product links, one per line');
    }

    /* Hint only when queue has products (never on empty unlocked — looked like a glitch) */
    var pasteFoot = el('div', 'overlay-bp-paste-foot');
    var pasteHint = el('p', 'overlay-bp-paste-hint');
    pasteHint.textContent = 'One product link per line';
    pasteFoot.appendChild(pasteHint);
    pasteBlock.appendChild(pasteFoot);

    var pasteGates = el('div', 'overlay-bp-paste-gates');
    pasteGates.setAttribute('aria-hidden', 'true');
    pasteGates.innerHTML =
      '<div class="overlay-bp-paste-gate is-left"></div>' +
      '<div class="overlay-bp-paste-gate is-right"></div>';
    pasteBlock.appendChild(pasteGates);

    heroBody.appendChild(pasteBlock);

    function activatePasteField(e) {
      if (e && e.target && e.target.closest && e.target.closest('#overlay-bp-paste-clip')) {
        return;
      }
      focusPasteZone();
    }
    pasteZone.addEventListener('click', activatePasteField);
    pasteZone.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        focusPasteZone();
      }
    });
    pasteClipBtn.addEventListener(
      'click',
      function (e) {
        e.preventDefault();
        e.stopPropagation();
        pasteFromClipboard();
      },
      true
    );
    pasteClipBtn.addEventListener(
      'mousedown',
      function (e) {
        e.stopPropagation();
      },
      true
    );

    var queueList = el('div', 'overlay-bp-queue-list is-empty');
    queueList.id = 'overlay-bp-queue-list';
    queueList.hidden = true;
    heroBody.appendChild(queueList);
    hero.appendChild(heroBody);
    workspace.appendChild(hero);

    /* Run status — only appears once a listing run starts */
    var runBar = el('details', 'overlay-bp-status overlay-bp-run-bar');
    runBar.id = 'overlay-bp-run-bar';
    runBar.open = false;
    runBar.hidden = true;

    var runHead = el('summary', 'overlay-bp-status-summary');
    var runLabel = el('span', 'overlay-bp-status-label overlay-bp-run-label');
    runLabel.id = 'overlay-bp-run-label';
    runLabel.textContent = 'Run status';
    var runHint = el('span', 'overlay-bp-status-hint');
    runHint.id = 'overlay-bp-run-hint';
    runHint.textContent = 'Pause, position, progress';
    var runPct = el('span', 'overlay-bp-run-pct');
    runPct.id = 'overlay-bp-run-pct';
    var runChevron = el('span', 'overlay-bp-status-chevron');
    runChevron.setAttribute('aria-hidden', 'true');
    runHead.appendChild(runLabel);
    runHead.appendChild(runHint);
    runHead.appendChild(runPct);
    runHead.appendChild(runChevron);
    runBar.appendChild(runHead);

    var runBody = el('div', 'overlay-bp-status-body overlay-bp-run-body');
    var controls = el('div', 'overlay-bp-status-controls');
    moveInto(controls, [buttonGroup, position]);
    runBody.appendChild(controls);
    if (progress) runBody.appendChild(progress);
    runBar.appendChild(runBody);
    workspace.appendChild(runBar);

    /* Advanced settings — Clear / Reset live here, not in the main flow */
    var tabSections = [];
    var subheads = Array.prototype.slice.call(
      section.querySelectorAll(':scope > .settings-subhead')
    );
    if (!subheads.length) {
      subheads = Array.prototype.slice.call(section.querySelectorAll('.settings-subhead'));
    }

    subheads.forEach(function (subhead) {
      if (subhead.parentElement !== section) return;
      var raw = (subhead.textContent || '').trim() || 'Settings';
      var meta = TAB_META[raw] || {
        id: raw.toLowerCase().replace(/\s+/g, '-'),
        label: raw,
      };
      var following = takeUntil(subhead.nextElementSibling, function (n) {
        return (
          isSubhead(n) ||
          isProgressOrAdd(n) ||
          (n.classList && n.classList.contains('overlay-bp-workspace'))
        );
      });
      subhead.remove();
      tabSections.push({ id: meta.id, label: meta.label, nodes: following });
    });

    var config = buildTabs(tabSections);
    if (secondary) {
      secondary.classList.add('overlay-bp-secondary-actions', 'overlay-bp-config-utils');
      var configBody = config.querySelector('.overlay-bp-config-body');
      if (configBody) {
        configBody.insertBefore(secondary, configBody.firstChild);
      } else {
        config.appendChild(secondary);
      }
    }
    workspace.appendChild(config);

    var ctaBlock = el('div', 'overlay-bp-cta-block');
    var toolbar = el('div', 'overlay-bp-toolbar');
    if (primary) toolbar.appendChild(primary);
    ctaBlock.appendChild(toolbar);
    var ctaHint = el('p', 'overlay-bp-cta-hint');
    ctaHint.id = 'overlay-bp-cta-hint';
    ctaHint.setAttribute('aria-live', 'polite');
    ctaBlock.appendChild(ctaHint);
    workspace.appendChild(ctaBlock);
    enhanceListButton();
    hideUnusedListButtons();
    wireLinkCounter();
    syncListCta(false);

    section.insertBefore(workspace, section.firstChild);

    if (addLinks && addLinks.parentElement === section) {
      workspace.appendChild(addLinks);
    }
  }

  function scrubProgressLabels(root) {
    var nodes = (root || document).querySelectorAll('.progress-percentage');
    Array.prototype.forEach.call(nodes, function (node) {
      var t = (node.textContent || '').trim();
      if (!t || t === 'NaN%' || t.indexOf('NaN') !== -1) {
        node.textContent = '';
      }
    });
  }

  function watchProgressLabels() {
    var bar = document.querySelector('.progress-container');
    if (!bar || typeof MutationObserver === 'undefined') return;
    var obs = new MutationObserver(function () {
      scrubProgressLabels(bar);
    });
    obs.observe(bar, { subtree: true, characterData: true, childList: true });
  }

  function mergeAmazonLinks(existingText, incoming) {
    var seen = {};
    var out = [];
    function add(line) {
      var url = String(line || '').trim();
      if (!url || seen[url]) return;
      if (/media-amazon|images\/I\//i.test(url)) return;
      if (url.indexOf('/dp/') < 0 && url.indexOf('/gp/product/') < 0) return;
      var asinMatch = url.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})/i);
      if (!asinMatch) return;
      url = 'https://www.amazon.com/dp/' + asinMatch[1].toUpperCase();
      if (seen[url]) return;
      seen[url] = true;
      out.push(url);
    }
    String(existingText || '')
      .split(/\r?\n/)
      .forEach(add);
    (incoming || []).forEach(add);
    return out;
  }

  function showBulkTransferToast(linkCount, keywordCount) {
    var subtitle =
      keywordCount > 0
        ? 'From ' + keywordCount + ' search words you hunted on Product Hunter'
        : 'Ready to list on eBay';

    if (window.OverlayCelebrate && window.OverlayCelebrate.achievement) {
      window.OverlayCelebrate.achievement({
        badge: 'From Product Hunter',
        title: linkCount + ' Amazon links loaded',
        subtitle: subtitle,
        icon: '\uD83D\uDCE6',
        confettiMs: 2400,
        duration: 4500,
      });
      return;
    }

    var toast = document.getElementById('overlay-paste-toast');
    if (!toast) return;
    toast.classList.add('is-visible');
  }

  function applyBulkTransfer(payload) {
    if (!payload || !payload.links || !payload.links.length) return;
    if (bpWipingQueue) return;

    var ta = document.getElementById('amazon-links');
    if (!ta) return;

    clearForceEmptyFlag();

    var merged = mergeAmazonLinks(ta.value, payload.links);
    ta.value = merged.join('\n');
    try {
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      ta.dispatchEvent(new Event('change', { bubbles: true }));
    } catch (err) { /* ignore */ }

    hideEmptyLinksToast();

    refreshQueueUi();

    if (!bootSequenceDone) {
      pendingTransferToast = {
        count: merged.length,
        keywords: payload.keywordCount || 0,
      };
      return;
    }

    showBulkTransferToast(merged.length, payload.keywordCount || 0);

    try {
      focusPasteZone();
    } catch (err) { /* ignore */ }
  }

  function readBulkTransfer() {
    try {
      if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) return;
      chrome.storage.local.get([TRANSFER_KEY, BP_FORCE_EMPTY_KEY], function (data) {
        if (data && data[BP_FORCE_EMPTY_KEY]) {
          /* User cleared — do not revive an old Product Hunter handoff */
          if (data[TRANSFER_KEY]) chrome.storage.local.remove(TRANSFER_KEY);
          return;
        }
        var payload = data && data[TRANSFER_KEY];
        if (!payload || !payload.links || !payload.links.length) return;
        chrome.storage.local.remove(TRANSFER_KEY, function () {
          applyBulkTransfer(payload);
        });
      });
    } catch (err) { /* ignore */ }
  }

  function watchBulkTransfer() {
    readBulkTransfer();
    try {
      if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.onChanged) return;
      chrome.storage.onChanged.addListener(function (changes, area) {
        if (area !== 'local' || !changes[TRANSFER_KEY] || !changes[TRANSFER_KEY].newValue) return;
        var payload = changes[TRANSFER_KEY].newValue;
        chrome.storage.local.remove(TRANSFER_KEY, function () {
          applyBulkTransfer(payload);
        });
      });
    } catch (err) { /* ignore */ }
  }

  /* —— Listing run telemetry ——
     Same nervous system as Product Hunter: extension-icon badge, eBay tab
     grouping (via the background), live tab title, footer status, a
     floating activity feed, and a celebration when the run completes. */

  var bpRunActive = false;
  var bpRunPaused = false;
  var bpIdleTitle = '';
  var bpPublishTimer = null;
  var bpWatchTimer = null;
  var bpLastSuccess = -1;
  var bpLastFailed = -1;
  var bpLastPos = -1;

  function bpReadInt(id) {
    var node = document.getElementById(id);
    if (!node) return 0;
    var raw = 'value' in node && node.tagName === 'INPUT' ? node.value : node.textContent;
    var n = parseInt(String(raw || '').replace(/[^\d]/g, ''), 10);
    return isFinite(n) && n > 0 ? n : 0;
  }

  function bpReadProgressPct() {
    var label = document.querySelector('.progress-container .progress-percentage');
    if (!label) return 0;
    var m = String(label.textContent || '').match(/(\d+)/);
    return m ? parseInt(m[1], 10) || 0 : 0;
  }

  function publishPosterChrome(immediate) {
    function send() {
      bpPublishTimer = null;
      try {
        if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.sendMessage) {
          return;
        }
        chrome.runtime.sendMessage({
          type: 'overlay-hunt-state',
          state: {
            source: 'poster',
            active: !!bpRunActive,
            paused: !!bpRunPaused,
            products: bpReadInt('successful-listings'),
          },
        });
      } catch (err) { /* ignore */ }
    }
    if (immediate) {
      if (bpPublishTimer) {
        window.clearTimeout(bpPublishTimer);
        bpPublishTimer = null;
      }
      send();
      return;
    }
    if (bpPublishTimer) return;
    bpPublishTimer = window.setTimeout(send, 280);
  }

  function bpSetFooterStatus(text) {
    var node = document.querySelector('.overlay-bp-footer-status-text');
    if (node && node.textContent !== text) node.textContent = text;
  }

  function bpApplyRunUi() {
    document.body.classList.toggle('overlay-bp-listing', bpRunActive && !bpRunPaused);
    if (bpRunActive) {
      if (!bpIdleTitle) bpIdleTitle = document.title || 'Bulk Poster';
      document.title = bpRunPaused
        ? '\u2016 Listing paused'
        : '\u25D0 Listing to eBay\u2026';
      bpSetFooterStatus(bpRunPaused ? 'Listing paused' : 'Listing to eBay\u2026');
    } else {
      if (bpIdleTitle) document.title = bpIdleTitle;
      bpSetFooterStatus('Ready to list');
    }
  }

  /* —— Floating live feed, bottom right — same voice as Product Hunter —— */

  var BP_FEED_MAX = 4;

  function ensureRunFeed() {
    var feed = document.getElementById('overlay-bp-run-feed');
    if (feed) return feed.querySelector('.overlay-bp-run-feed-items');
    feed = el('div', 'overlay-bp-run-feed');
    feed.id = 'overlay-bp-run-feed';
    feed.setAttribute('role', 'status');
    feed.setAttribute('aria-live', 'polite');

    var head = el('div', 'overlay-bp-run-feed-head');
    var pulse = el('span', 'overlay-bp-run-feed-pulse');
    pulse.setAttribute('aria-hidden', 'true');
    head.appendChild(pulse);
    var title = el('span', 'overlay-bp-run-feed-title');
    title.textContent = 'Live listing feed';
    head.appendChild(title);
    feed.appendChild(head);

    var items = el('div', 'overlay-bp-run-feed-items');
    feed.appendChild(items);
    document.body.appendChild(feed);
    return items;
  }

  function addRunFeedItem(text, kind) {
    var items = ensureRunFeed();
    if (!items) return;
    var item = el('div', 'overlay-bp-run-feed-item' + (kind ? ' is-' + kind : ''));
    var dot = el('span', 'overlay-bp-run-feed-dot');
    dot.setAttribute('aria-hidden', 'true');
    item.appendChild(dot);
    var span = el('span', 'overlay-bp-run-feed-text');
    span.textContent = text;
    item.appendChild(span);
    items.insertBefore(item, items.firstChild);
    while (items.childElementCount > BP_FEED_MAX) {
      items.removeChild(items.lastChild);
    }
  }

  function clearRunFeed() {
    var feed = document.getElementById('overlay-bp-run-feed');
    if (feed) {
      var items = feed.querySelector('.overlay-bp-run-feed-items');
      if (items) items.innerHTML = '';
    }
  }

  function removeRunFeed() {
    if (bpRunActive) return; /* a fresh run reclaimed the feed */
    var feed = document.getElementById('overlay-bp-run-feed');
    if (feed && feed.parentNode) feed.parentNode.removeChild(feed);
  }

  /* —— Run lifecycle —— */

  function bpStartRun() {
    if (bpRunActive) return;
    bpRunActive = true;
    bpRunPaused = false;
    bpLastSuccess = bpReadInt('successful-listings');
    bpLastFailed = bpReadInt('failed-listings');
    bpLastPos = bpReadInt('position-input');
    clearRunFeed();
    addRunFeedItem('Warming up the lister\u2026', 'term');
    bpApplyRunUi();
    refreshQueueUi();
    publishPosterChrome(true);
    if (!bpWatchTimer) bpWatchTimer = window.setInterval(bpWatchTick, 1200);
  }

  function bpEndRun(completed) {
    if (!bpRunActive) return;
    bpRunActive = false;
    bpRunPaused = false;
    bpApplyRunUi();
    publishPosterChrome(true);
    if (bpWatchTimer) {
      window.clearInterval(bpWatchTimer);
      bpWatchTimer = null;
    }
    window.setTimeout(removeRunFeed, completed ? 2500 : 400);

    var success = bpReadInt('successful-listings');
    if (completed && success > 0 && window.OverlayCelebrate && window.OverlayCelebrate.achievement) {
      var failed = bpReadInt('failed-listings');
      window.OverlayCelebrate.achievement({
        badge: 'Bulk Poster',
        title: success + (success === 1 ? ' listing' : ' listings') + ' live on eBay',
        subtitle: failed > 0 ? failed + ' failed \u2014 the rest went through' : 'Clean run \u2014 no failures',
        icon: '\uD83C\uDF89',
        confettiMs: 2600,
        duration: 5000,
      });
    }
  }

  function bpWatchTick() {
    var success = bpReadInt('successful-listings');
    var failed = bpReadInt('failed-listings');
    var pos = bpReadInt('position-input');
    var total = bpReadInt('total-links-label');

    if (success > bpLastSuccess && bpLastSuccess >= 0) {
      addRunFeedItem(
        'Listed \u2014 ' + success + ' live so far',
        'found'
      );
      publishPosterChrome();
    }
    if (failed > bpLastFailed && bpLastFailed >= 0) {
      addRunFeedItem('One listing failed \u2014 moving on', 'skip');
    }
    if (pos !== bpLastPos && pos > 0 && total > 0) {
      addRunFeedItem('Working on link ' + pos + ' of ' + total + '\u2026', 'term');
    }
    bpLastSuccess = success;
    bpLastFailed = failed;
    bpLastPos = pos;
    refreshQueueUi();

    /* Finished? Progress hits 100% or the position runs off the end */
    if (bpRunActive && total > 0) {
      var pct = bpReadProgressPct();
      if (pct >= 100 || pos >= total) {
        bpEndRun(true);
      }
    }
  }

  function wireListingTelemetry() {
    if (document.body.dataset.overlayBpTelemetry === '1') return;
    document.body.dataset.overlayBpTelemetry = '1';

    ['list-btn', 'chat-listing-button', 'seo-listing-button'].forEach(
      function (id) {
        var btn = document.getElementById(id);
        if (!btn) return;
        btn.addEventListener('click', function () {
          window.setTimeout(bpStartRun, 0);
        });
      }
    );

    var pauseBtn = document.getElementById('pause_button');
    if (pauseBtn) {
      pauseBtn.addEventListener('click', function () {
        if (!bpRunActive) return;
        bpRunPaused = true;
        addRunFeedItem('Paused \u2014 resume whenever you\u2019re ready', 'skip');
        bpApplyRunUi();
        publishPosterChrome(true);
      });
    }
    var resumeBtn = document.getElementById('resume_button');
    if (resumeBtn) {
      resumeBtn.addEventListener('click', function () {
        if (!bpRunActive) return;
        bpRunPaused = false;
        addRunFeedItem('Back at it \u2014 listing resumed', 'term');
        bpApplyRunUi();
        publishPosterChrome(true);
      });
    }

    var resetBtn = document.getElementById('reset-btn');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        window.setTimeout(function () {
          bpEndRun(false);
          publishPosterChrome(true);
        }, 0);
      });
    }
    var clearBtn = document.getElementById('clear-btn');
    if (clearBtn) {
      clearBtn.addEventListener(
        'click',
        function () {
          wipeBulkPosterState();
        },
        true
      );
    }

    /* Page opened mid-run (reload while vendor kept going): detect movement */
    window.setTimeout(function () {
      if (bpRunActive) return;
      var pct = bpReadProgressPct();
      var pos = bpReadInt('position-input');
      var total = bpReadInt('total-links-label');
      if (pct > 0 && pct < 100 && pos > 0 && total > 0 && pos < total) {
        bpStartRun();
      }
    }, 2000);
  }

  /* —— Keyboard shortcuts + cheat sheet — same pattern as Product Hunter —— */

  var BP_SHORTCUTS = [
    { key: 'L', label: 'List to eBay' },
    { key: 'P', label: 'Pause or resume the run' },
    { key: 'C', label: 'Clear links' },
    { key: '?', label: 'Show or hide this sheet' },
  ];

  function dismissBpShortcutSheet() {
    var root = document.getElementById('overlay-bp-shortcuts');
    if (!root) return;
    root.classList.add('is-leaving');
    window.setTimeout(function () {
      if (root.parentNode) root.parentNode.removeChild(root);
    }, 200);
  }

  function toggleBpShortcutSheet() {
    if (document.getElementById('overlay-bp-shortcuts')) {
      dismissBpShortcutSheet();
      return;
    }
    var root = el('div', 'overlay-bp-shortcuts');
    root.id = 'overlay-bp-shortcuts';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', 'Keyboard shortcuts');

    var card = el('div', 'overlay-bp-shortcuts-card');
    var title = el('h3', 'overlay-bp-shortcuts-title');
    title.textContent = 'Keyboard shortcuts';
    card.appendChild(title);

    var list = el('dl', 'overlay-bp-shortcuts-list');
    BP_SHORTCUTS.forEach(function (s) {
      var dt = el('dt');
      var kbd = el('kbd', 'overlay-bp-kbd');
      kbd.textContent = s.key;
      dt.appendChild(kbd);
      var dd = el('dd');
      dd.textContent = s.label;
      list.appendChild(dt);
      list.appendChild(dd);
    });
    card.appendChild(list);

    var note = el('p', 'overlay-bp-shortcuts-note');
    note.textContent = 'Shortcuts stay out of the way while you type in a box';
    card.appendChild(note);

    root.addEventListener('click', function (e) {
      if (e.target === root) dismissBpShortcutSheet();
    });
    root.appendChild(card);
    document.body.appendChild(root);
    window.requestAnimationFrame(function () {
      root.classList.add('is-visible');
    });
  }

  function bpIsTypingTarget(target) {
    if (!target || target.nodeType !== 1) return false;
    var tag = target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    return !!target.isContentEditable;
  }

  function bpClickIfUsable(id) {
    var btn = document.getElementById(id);
    if (!btn || btn.disabled) return false;
    try {
      btn.click();
      return true;
    } catch (err) {
      return false;
    }
  }

  function wireBpKeyboardShortcuts() {
    if (document.body.dataset.overlayBpKeys === '1') return;
    document.body.dataset.overlayBpKeys = '1';
    document.addEventListener('keydown', function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (bpIsTypingTarget(e.target)) return;

      if (e.key === 'Escape') {
        dismissBpShortcutSheet();
        return;
      }
      if (e.key === '?') {
        e.preventDefault();
        toggleBpShortcutSheet();
        return;
      }

      var k = String(e.key || '').toLowerCase();
      if (k === 'l') {
        e.preventDefault();
        bpClickIfUsable('list-btn');
      } else if (k === 'p') {
        e.preventDefault();
        if (bpRunPaused) bpClickIfUsable('resume_button');
        else bpClickIfUsable('pause_button');
      } else if (k === 'c') {
        e.preventDefault();
        bpClickIfUsable('clear-btn');
      }
    });
  }

  function boot() {
    document.body.classList.add('overlay-bulk-poster');
    document.body.classList.add('overlay-bp-preveal');
    /* Theme is owned by the global toggle (overlays/shared/theme.js) */
    showBootSplash();
    if (!BP_ALWAYS_SHOW_WELCOME && isWelcomeDone()) welcomeDismissed = true;
    try {
      styleHeader();
      ensureFooter();
      layoutSection(document.querySelector('section.bulk-list'));
      enhanceListButton();
      wireLinkCounter();
      scrubProgressLabels();
      watchProgressLabels();
      watchEmptyLinks();
      watchBulkTransfer();
      watchBpQueueMeta();
      wireListingTelemetry();
      wireBpKeyboardShortcuts();
      enforceForceEmptyIfNeeded();
      window.setTimeout(enforceForceEmptyIfNeeded, 200);
      window.setTimeout(enforceForceEmptyIfNeeded, 800);
      window.setTimeout(enforceForceEmptyIfNeeded, 2000);
      publishPosterChrome(true);
    } catch (err) {
      if (typeof console !== 'undefined' && console.error) {
        console.error('[bulk-poster overlay]', err);
      }
    }
    /* Splash holds ~1s, then the page rises in and the welcome modal /
       transfer toast follow. Safety timer so the page can never stay hidden. */
    window.setTimeout(finishBootSequence, 1050);
    window.setTimeout(finishBootSequence, 4000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
