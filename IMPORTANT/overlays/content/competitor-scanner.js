/**
 * Overlay: Competitor Scanner page polish + embed mode for Results sidebar.
 * When opened as ?embed=1 (or inside an iframe), strip page chrome that
 * belongs on Results and keep only the scan controls + a progress strip.
 */
(function () {
  function isEmbed() {
    try {
      if (/[?&]embed=1(?:&|$)/.test(String(location.search || ''))) return true;
    } catch (err) { /* ignore */ }
    try {
      return window.parent && window.parent !== window;
    } catch (err) {
      return true;
    }
  }

  function el(tag, className) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    return node;
  }

  function readPos() {
    var input = document.getElementById('currentPosition');
    var n = parseInt(input && input.value != null ? input.value : '0', 10);
    return isFinite(n) && n > 0 ? n : 0;
  }

  function readCount() {
    var span = document.getElementById('competitorCount');
    var n = parseInt(span && span.textContent ? span.textContent : '0', 10);
    return isFinite(n) && n > 0 ? n : 0;
  }

  function readUser() {
    var span = document.getElementById('currentUser');
    return span ? String(span.textContent || '').trim() : '';
  }

  function ensureProgressStrip() {
    var strip = document.getElementById('overlay-cs-progress');
    if (strip) return strip;

    strip = el('div', 'overlay-cs-progress');
    strip.id = 'overlay-cs-progress';

    var top = el('div', 'overlay-cs-progress-top');
    var label = el('span', 'overlay-cs-progress-label');
    label.id = 'overlay-cs-progress-label';
    label.textContent = 'Idle';
    var pct = el('span', 'overlay-cs-progress-pct');
    pct.id = 'overlay-cs-progress-pct';
    pct.textContent = '0%';
    top.appendChild(label);
    top.appendChild(pct);

    var track = el('div', 'overlay-cs-progress-track');
    var fill = el('div', 'overlay-cs-progress-fill');
    fill.id = 'overlay-cs-progress-fill';
    track.appendChild(fill);

    var user = el('div', 'overlay-cs-progress-user');
    user.id = 'overlay-cs-progress-user';

    strip.appendChild(top);
    strip.appendChild(track);
    strip.appendChild(user);
    document.body.appendChild(strip);
    return strip;
  }

  function syncProgress() {
    ensureProgressStrip();
    var pos = readPos();
    var count = readCount();
    var user = readUser();
    var ratio = count > 0 ? Math.min(1, pos / count) : 0;
    var pct = Math.round(ratio * 100);

    var label = document.getElementById('overlay-cs-progress-label');
    var pctEl = document.getElementById('overlay-cs-progress-pct');
    var fill = document.getElementById('overlay-cs-progress-fill');
    var userEl = document.getElementById('overlay-cs-progress-user');

    if (label) {
      label.textContent =
        count > 0 ? 'Scanning ' + Math.min(pos || 1, count) + ' of ' + count : 'Ready to scan';
    }
    if (pctEl) pctEl.textContent = pct + '%';
    if (fill) fill.style.width = pct + '%';
    if (userEl) {
      userEl.textContent = user ? 'Current: ' + user : '';
      userEl.hidden = !user;
    }

    document.body.classList.toggle('overlay-cs-scanning', count > 0 && pos > 0 && pos < count);
  }

  function polishControls() {
    var run = document.getElementById('runButton');
    var stop = document.getElementById('stopButton');
    var reset = document.getElementById('resetButton');
    if (run) run.classList.add('overlay-cs-btn', 'overlay-cs-btn-run');
    if (stop) stop.classList.add('overlay-cs-btn', 'overlay-cs-btn-stop');
    if (reset) {
      reset.classList.add('overlay-cs-btn', 'overlay-cs-btn-reset');
      if (/Reset/i.test(reset.textContent || '')) reset.textContent = 'Reset';
    }

    var info = document.getElementById('scan-info-container');
    if (info) info.classList.add('overlay-cs-info');
  }

  function boot() {
    document.body.classList.add('overlay-competitor-scanner');

    var embed = isEmbed();
    if (!embed) {
      try {
        if (window.__overlayPageSplash) {
          window.__overlayPageSplash.show(
            'Opening Competitor Research…',
            'Loading your seller list and scan controls.'
          );
        }
      } catch (err) { /* ignore */ }
    }

    if (!embed) {
      /* Full page — wire Show All Items splash, then settle UI */
      var showItems = document.getElementById('showItemsButton');
      if (showItems && showItems.dataset.overlaySplashBound !== '1') {
        showItems.dataset.overlaySplashBound = '1';
        showItems.addEventListener(
          'click',
          function () {
            try {
              if (window.__overlayPageSplash) {
                window.__overlayPageSplash.show(
                  'Loading results…',
                  'Opening Scanner Results with your items.'
                );
              }
            } catch (err) { /* ignore */ }
          },
          true
        );
      }

      window.setTimeout(function () {
        try {
          if (window.__overlayPageSplash) window.__overlayPageSplash.hide(80);
        } catch (err) { /* ignore */ }
      }, 420);
      return;
    }

    document.body.classList.add('overlay-cs-embed');

    var title = document.querySelector('h1.page-title');
    if (title) title.classList.add('overlay-cs-hidden');

    var showItemsEmbed = document.getElementById('showItemsButton');
    if (showItemsEmbed) {
      var wrap = showItemsEmbed.closest('#options-container') || showItemsEmbed.parentElement;
      if (wrap) wrap.classList.add('overlay-cs-hidden');
      else showItemsEmbed.classList.add('overlay-cs-hidden');
    }

    var captcha = document.getElementById('div');
    if (captcha) captcha.classList.add('overlay-cs-hidden');

    polishControls();
    ensureProgressStrip();
    syncProgress();

    window.setInterval(syncProgress, 400);
    document.addEventListener('input', syncProgress, true);
    document.addEventListener('change', syncProgress, true);
    document.addEventListener('click', function () {
      window.setTimeout(syncProgress, 50);
    }, true);
  }

  /* Early splash on full Competitor Research page */
  try {
    if (!isEmbed() && window.__overlayPageSplash) {
      window.__overlayPageSplash.show(
        'Opening Competitor Research…',
        'Loading your seller list and scan controls.'
      );
    }
  } catch (err) { /* ignore */ }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
