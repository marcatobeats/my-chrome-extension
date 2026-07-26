/**
 * Shared overlay: help drawer with the DropSync team avatar.
 *
 * A handle on the right edge pulls open a drawer that explains the page
 * in plain English, shows a "Recommended for beginners" badge, a social
 * proof line, and a built-in FAQ. Used on Bulk Poster and Product Hunter;
 * the copy is picked by which page we detect.
 */
(function () {
  var TEAM_AVATAR =
    (typeof OVERLAY !== 'undefined' && OVERLAY.teamAvatar) ||
    '../IMPORTANT/overlays/shared/dropsync-team-avatar.png';
  var A2E_BANNER =
    (typeof OVERLAY !== 'undefined' && OVERLAY.a2eBanner) ||
    '../IMPORTANT/overlays/shared/a2e-group-banner.png';
  var DISCORD_URL =
    (typeof OVERLAY !== 'undefined' && OVERLAY.discordUrl) ||
    'https://discord.com/invite/fDvnWtcXp';
  var DISCORD_SVG =
    '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" focusable="false">' +
    '<path d="M13.545 2.907a13.2 13.2 0 0 0-3.257-1.011.05.05 0 0 0-.052.025c-.141.25-.297.577-.406.833a12.2 12.2 0 0 0-3.658 0 8 8 0 0 0-.412-.833.05.05 0 0 0-.052-.025c-1.125.194-2.22.534-3.257 1.011a.04.04 0 0 0-.021.018C.356 6.024-.213 9.047.066 12.032q.003.022.021.037a13.3 13.3 0 0 0 3.995 2.02.05.05 0 0 0 .056-.019q.463-.63.818-1.329a.05.05 0 0 0-.01-.059l-.018-.011a9 9 0 0 1-1.248-.595.05.05 0 0 1-.02-.066l.015-.019q.127-.095.248-.195a.05.05 0 0 1 .051-.007c2.619 1.196 5.454 1.196 8.041 0a.05.05 0 0 1 .053.007q.121.1.248.195a.05.05 0 0 1-.004.085 8 8 0 0 1-1.249.594.05.05 0 0 0-.03.03.05.05 0 0 0 .003.041c.24.465.515.909.817 1.329a.05.05 0 0 0 .056.019 13.2 13.2 0 0 0 4.001-2.02.05.05 0 0 0 .021-.037c.334-3.451-.559-6.449-2.366-9.106a.03.03 0 0 0-.02-.019m-8.198 7.307c-.789 0-1.438-.724-1.438-1.612s.637-1.613 1.438-1.613c.807 0 1.45.73 1.438 1.613 0 .888-.637 1.612-1.438 1.612m5.316 0c-.788 0-1.438-.724-1.438-1.612s.637-1.613 1.438-1.613c.807 0 1.451.73 1.438 1.613 0 .888-.631 1.612-1.438 1.612"/>' +
    '</svg>';

  function resolveAssetUrl(relativePath, fallback) {
    try {
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getURL) {
        return chrome.runtime.getURL(relativePath);
      }
    } catch (err) { /* fall through */ }
    return fallback;
  }

  function resolveAvatarUrl() {
    return resolveAssetUrl(
      'IMPORTANT/overlays/shared/dropsync-team-avatar.png',
      TEAM_AVATAR
    );
  }

  function resolveBannerUrl() {
    return resolveAssetUrl(
      'IMPORTANT/overlays/shared/a2e-group-banner.png',
      A2E_BANNER
    );
  }

  var PAGES = {
    bulkPoster: {
      detect: function () {
        return !!document.getElementById('amazon-links');
      },
      kicker: 'From the DropSync Team',
      title: 'What is Bulk Poster?',
      explainer:
        'Bulk Poster converts Amazon product links into ready-to-publish eBay listings. Paste your links, choose List to eBay, and DropSync builds each listing for you \u2014 titles, photos, and item specifics included.',
      proof: 'Most operators target around 100 listings a day',
      faq: [
        {
          q: 'How many links can I paste at once?',
          a: 'As many as you need \u2014 one per line. Start with 10\u201320 on your first run so you can confirm the flow, then scale up.',
        },
        {
          q: 'Do I need to keep this tab open?',
          a: 'Yes. Keep the tab open while a run is in progress. You can pause with Stop & Reset and resume from the position counter.',
        },
        {
          q: 'What does AI powered mean?',
          a: 'DropSync uses AI to draft optimized titles and fill item specifics for each product, so listings are closer to publish-ready with less manual work.',
        },
        {
          q: 'Where do my listings show up?',
          a: 'In your eBay store as active listings. Open Seller Hub to confirm they have gone live.',
        },
      ],
    },
    productHunter: {
      detect: function () {
        return !!document.getElementById('productTable');
      },
      kicker: 'From the DropSync Team',
      title: 'What is Product Hunter?',
      explainer:
        'Product Hunter finds Amazon products with strong resale potential on eBay. Enter keywords, run Find on Amazon, and collect the best matches into your results \u2014 then send them to Bulk Poster when you are ready to list.',
      proof: 'Most operators target around 100 listings a day \u2014 hunts here keep Bulk Poster supplied',
      faq: [
        {
          q: 'What keywords should I try?',
          a: 'Everyday product types work best \u2014 for example cat house, cable organizer, or kitchen gadgets. Enter one keyword per line.',
        },
        {
          q: 'What does the block list do?',
          a: 'Any keyword or product that matches a blocked word is skipped automatically, which helps keep restricted brands out of your results.',
        },
        {
          q: 'What happens when I send to Bulk Poster?',
          a: 'Your selected product links transfer to Bulk Poster, where you can list them to eBay in one run.',
        },
        {
          q: 'Why did some products disappear?',
          a: 'They matched a blocked word and were removed for safety. A toast names the matched word so you know why.',
        },
      ],
    },
  };

  var staggerTimers = [];

  function el(tag, className) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    return node;
  }

  function stagger(node) {
    node.classList.add('overlay-hd-stagger');
    return node;
  }

  function clearStaggerTimers() {
    staggerTimers.forEach(function (id) {
      clearTimeout(id);
    });
    staggerTimers = [];
  }

  function resetStagger(root) {
    clearStaggerTimers();
    root.querySelectorAll('.overlay-hd-stagger').forEach(function (node) {
      node.classList.remove('is-in');
    });
  }

  /** Reveal sections one-by-one after the drawer slide starts. */
  function runStagger(root) {
    resetStagger(root);
    var items = root.querySelectorAll('.overlay-hd-stagger');
    var gap = 110;
    var start = 220;
    items.forEach(function (node, i) {
      var id = setTimeout(function () {
        node.classList.add('is-in');
      }, start + i * gap);
      staggerTimers.push(id);
    });
  }

  function pickPage() {
    if (PAGES.bulkPoster.detect()) return PAGES.bulkPoster;
    if (PAGES.productHunter.detect()) return PAGES.productHunter;
    return null;
  }

  function setOpen(open) {
    var root = document.getElementById('overlay-hd-root');
    if (!root) return;
    root.classList.toggle('is-open', open);
    /* Closing resets the Discord interrupt so reopening shows the guide */
    if (!open) root.classList.remove('is-discord');
    var drawer = root.querySelector('.overlay-hd-drawer');
    if (drawer) drawer.setAttribute('aria-hidden', open ? 'false' : 'true');
    var handle = document.getElementById('overlay-hd-handle');
    if (handle) handle.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) runStagger(root);
    else resetStagger(root);
  }

  function buildDrawer(page) {
    if (document.getElementById('overlay-hd-root')) return;

    var root = el('div');
    root.id = 'overlay-hd-root';

    /* Handle: avatar peeking from the right edge */
    var handle = el('button', 'overlay-hd-handle');
    handle.id = 'overlay-hd-handle';
    handle.type = 'button';
    handle.setAttribute('aria-expanded', 'false');
    handle.setAttribute('aria-label', 'Open the help guide');
    var handleAvatar = el('img', 'overlay-hd-handle-avatar');
    handleAvatar.src = resolveAvatarUrl();
    handleAvatar.alt = '';
    handleAvatar.width = 36;
    handleAvatar.height = 36;
    handleAvatar.decoding = 'async';
    handleAvatar.onerror = function () {
      handleAvatar.style.display = 'none';
    };
    handle.appendChild(handleAvatar);
    var handleLabel = el('span', 'overlay-hd-handle-label');
    handleLabel.textContent = 'Help';
    handle.appendChild(handleLabel);
    handle.addEventListener('click', function () {
      setOpen(!root.classList.contains('is-open'));
    });
    root.appendChild(handle);

    /* Scrim */
    var scrim = el('div', 'overlay-hd-scrim');
    scrim.addEventListener('click', function () {
      setOpen(false);
    });
    root.appendChild(scrim);

    /* Drawer */
    var drawer = el('aside', 'overlay-hd-drawer');
    drawer.setAttribute('role', 'dialog');
    drawer.setAttribute('aria-hidden', 'true');
    drawer.setAttribute('aria-labelledby', 'overlay-hd-title');

    var head = el('div', 'overlay-hd-head');
    var avatar = el('img', 'overlay-hd-avatar');
    avatar.src = resolveAvatarUrl();
    avatar.alt = 'DropSync Team';
    avatar.width = 52;
    avatar.height = 52;
    avatar.decoding = 'async';
    avatar.onerror = function () {
      avatar.style.display = 'none';
    };
    head.appendChild(avatar);
    var headText = el('div', 'overlay-hd-head-text');
    var kicker = el('div', 'overlay-hd-kicker');
    kicker.textContent = page.kicker;
    headText.appendChild(kicker);
    var badge = el('span', 'overlay-hd-badge');
    badge.textContent = 'Recommended for beginners';
    headText.appendChild(badge);
    head.appendChild(headText);
    var close = el('button', 'overlay-hd-close');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close the help guide');
    close.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
    close.addEventListener('click', function () {
      setOpen(false);
    });
    head.appendChild(close);
    drawer.appendChild(head);

    var body = el('div', 'overlay-hd-body');

    var title = stagger(el('h2', 'overlay-hd-title'));
    title.id = 'overlay-hd-title';
    title.textContent = page.title;
    body.appendChild(title);

    var explainer = stagger(el('p', 'overlay-hd-explainer'));
    explainer.textContent = page.explainer;
    body.appendChild(explainer);

    /* Social proof */
    var proof = stagger(el('div', 'overlay-hd-proof'));
    var proofIcon = el('span', 'overlay-hd-proof-icon');
    proofIcon.setAttribute('aria-hidden', 'true');
    proofIcon.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>';
    proof.appendChild(proofIcon);
    var proofText = el('span', 'overlay-hd-proof-text');
    proofText.textContent = page.proof;
    proof.appendChild(proofText);
    body.appendChild(proof);

    /* FAQ */
    var faqTitle = stagger(el('h3', 'overlay-hd-faq-title'));
    faqTitle.textContent = 'Common questions';
    body.appendChild(faqTitle);

    page.faq.forEach(function (item) {
      var d = stagger(el('details', 'overlay-hd-faq'));
      var s = el('summary', 'overlay-hd-faq-q');
      s.textContent = item.q;
      d.appendChild(s);
      var a = el('p', 'overlay-hd-faq-a');
      a.textContent = item.a;
      d.appendChild(a);
      body.appendChild(d);
    });

    /* Still need help? -> warm Discord pattern interrupt */
    var moreBtn = stagger(el('button', 'overlay-hd-more'));
    moreBtn.type = 'button';
    moreBtn.textContent = 'Still need help?';
    moreBtn.addEventListener('click', function () {
      root.classList.add('is-discord');
    });
    body.appendChild(moreBtn);

    drawer.appendChild(body);

    var discord = el('div', 'overlay-hd-discord');
    var discordCard = el('div', 'overlay-hd-discord-card');

    var banner = el('img', 'overlay-hd-discord-banner');
    banner.src = resolveBannerUrl();
    banner.alt = 'A2E Group — Flip smart. Build freedom.';
    banner.decoding = 'async';
    banner.onerror = function () {
      banner.style.display = 'none';
    };
    discordCard.appendChild(banner);

    var wave = el('div', 'overlay-hd-discord-wave');
    wave.textContent = 'Hey, we\u2019ve got you';
    discordCard.appendChild(wave);

    var discordCopy = el('p', 'overlay-hd-discord-copy');
    discordCopy.innerHTML =
      'Join the <strong>A2E Group Discord</strong> for 1-on-1 help and community support — ' +
      'Amazon sourcing, eBay listing, and profit growth.';
    discordCard.appendChild(discordCopy);

    var discordCta = el('a', 'overlay-hd-discord-cta');
    discordCta.href = DISCORD_URL;
    discordCta.target = '_blank';
    discordCta.rel = 'noopener noreferrer';
    discordCta.innerHTML =
      '<span class="overlay-hd-discord-icon" aria-hidden="true">' +
      DISCORD_SVG +
      '</span><span>Join A2E Group</span>';
    discordCard.appendChild(discordCta);

    var backBtn = el('button', 'overlay-hd-discord-back');
    backBtn.type = 'button';
    backBtn.textContent = 'Back to the guide';
    backBtn.addEventListener('click', function () {
      root.classList.remove('is-discord');
    });
    discordCard.appendChild(backBtn);

    discord.appendChild(discordCard);
    drawer.appendChild(discord);

    root.appendChild(drawer);
    document.body.appendChild(root);

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && root.classList.contains('is-open')) {
        setOpen(false);
      }
    });
  }

  /* Keep trying until the page's anchor element exists — vendor scripts
     build parts of the DOM late, and the drawer must show up no matter
     what opened the page (direct visit, transfer, background tab) */
  var bootTries = 0;

  function boot() {
    try {
      if (document.getElementById('overlay-hd-root')) return;
      var page = pickPage();
      if (page) {
        buildDrawer(page);
        return;
      }
    } catch (err) {
      if (typeof console !== 'undefined' && console.error) {
        console.error('[overlay help-drawer]', err);
      }
    }
    bootTries += 1;
    if (bootTries < 40) window.setTimeout(boot, 250);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
