/**
 * Overlay: paste confirm toast on link / search textareas.
 * DropSync copy + design-system toast styling.
 */
(function () {
  var toastTimer = null;
  var TARGETS = [
    {
      id: 'amazon-links',
      emoji: '\uD83D\uDCE6',
      singular: 'Amazon link',
      plural: 'Amazon links',
      pastedOk: 'Amazon links pasted',
      parse: countAmazonProductLinks,
    },
    {
      id: 'searchTerms',
      emoji: '\uD83D\uDD0D',
      singular: 'search word',
      plural: 'search words',
      pastedOk: 'Search words pasted',
      parse: countNonEmptyLines,
    },
    {
      id: 'amazon-search-querys',
      emoji: '\uD83D\uDD0D',
      singular: 'search line',
      plural: 'search lines',
      pastedOk: 'Search lines pasted',
      parse: countNonEmptyLines,
    },
    {
      id: 'competitorInput',
      emoji: '\uD83C\uDFAF',
      singular: 'competitor',
      plural: 'competitors',
      pastedOk: 'Competitors pasted',
      parse: countNonEmptyLines,
    },
  ];

  function countUrls(text) {
    var matches = text.match(/https?:\/\/[^\s<>"']+/gi);
    return matches ? matches.length : 0;
  }

  function countAmazonProductLinks(text) {
    var n = 0;
    String(text || '')
      .split(/\r?\n/)
      .forEach(function (line) {
        var raw = String(line || '')
          .replace(/[\u200B-\u200D\uFEFF]/g, '')
          .trim();
        if (!raw || /media-amazon|images\/I\//i.test(raw)) return;
        if (/\/(?:dp|gp\/product|gp\/aw\/d)\/[A-Z0-9]{10}(?:[/?#&]|$)/i.test(raw)) {
          n += 1;
          return;
        }
        if (/(?:^|[/?#&=])asin=[A-Z0-9]{10}\b/i.test(raw)) {
          n += 1;
          return;
        }
        if (/^[A-Z0-9]{10}$/i.test(raw) && /[A-Z]/i.test(raw) && /\d/.test(raw)) {
          n += 1;
        }
      });
    return n;
  }

  function countNonEmptyLines(text) {
    return text
      .split(/\r?\n/)
      .map(function (line) {
        return line.trim();
      })
      .filter(Boolean).length;
  }

  function ensureToast() {
    var el = document.getElementById('overlay-paste-toast');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'overlay-paste-toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');

    var emoji = document.createElement('span');
    emoji.className = 'overlay-paste-toast-emoji';
    emoji.setAttribute('aria-hidden', 'true');

    var text = document.createElement('span');
    text.className = 'overlay-paste-toast-text';

    el.appendChild(emoji);
    el.appendChild(text);
    document.body.appendChild(el);
    return el;
  }

  function showToast(message, kind, emoji) {
    var el = ensureToast();
    var emojiEl = el.querySelector('.overlay-paste-toast-emoji');
    var textEl = el.querySelector('.overlay-paste-toast-text');
    if (emojiEl) emojiEl.textContent = emoji || '\u2728';
    if (textEl) textEl.textContent = message;
    else el.textContent = message;

    el.classList.remove('is-visible', 'is-ok', 'is-info', 'is-warn');
    if (kind === 'ok') el.classList.add('is-ok');
    else if (kind === 'warn') el.classList.add('is-warn');
    else el.classList.add('is-info');

    void el.offsetWidth;
    el.classList.add('is-visible');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove('is-visible');
    }, 2800);
  }

  function clipboardFromEvent(e) {
    try {
      if (e.clipboardData) {
        return e.clipboardData.getData('text') || e.clipboardData.getData('text/plain') || '';
      }
    } catch (_) {}
    return '';
  }

  function labelForCount(target, n) {
    return n === 1 ? target.singular : target.plural;
  }

  function isProductHunterKeywords(target) {
    return (
      target.id === 'searchTerms' &&
      document.body &&
      document.body.classList.contains('overlay-product-hunter')
    );
  }

  function celebrateKeywordPaste(target, n) {
    if (!isProductHunterKeywords(target) || n <= 0) return false;

    if (window.OverlayProductHunter && window.OverlayProductHunter.hideSpotlight) {
      window.OverlayProductHunter.hideSpotlight();
    }

    var celebrated = false;
    if (window.OverlayCelebrate && window.OverlayCelebrate.achievement) {
      window.OverlayCelebrate.achievement({
        badge: 'Achievement unlocked',
        title: 'Keyword list loaded',
        subtitle: n + ' ' + labelForCount(target, n) + ' ready to hunt',
        icon: '\uD83C\uDFAF',
        confettiMs: 3400,
        duration: 4500,
      });
      celebrated = true;
    }

    if (window.OverlayProductHunter && window.OverlayProductHunter.onKeywordsPasted) {
      window.OverlayProductHunter.onKeywordsPasted(n);
    }

    return celebrated;
  }

  function confirmPaste(target, text) {
    var trimmed = (text || '').trim();

    if (!trimmed) {
      showToast('Clipboard was empty — nothing pasted.', 'warn', '\uD83D\uDCEB');
      return;
    }

    var n = target.parse(trimmed);
    if (n <= 0 && target.fallbackParse) {
      n = target.fallbackParse(trimmed);
    }

    if (n > 0) {
      if (celebrateKeywordPaste(target, n)) return;
      showToast(
        target.pastedOk + ' \u2014 ' + n + ' ' + labelForCount(target, n) + ' ready.',
        'ok',
        target.emoji
      );
    } else if (target.id === 'amazon-links') {
      showToast(
        'No Amazon product links found \u2014 paste a /dp/ URL, one per line.',
        'warn',
        target.emoji
      );
    } else {
      showToast(target.pastedOk + '.', 'info', target.emoji);
    }
  }

  function wireTarget(target) {
    var el = document.getElementById(target.id);
    if (!el || el.dataset.overlayPasteWired === '1') return;
    el.dataset.overlayPasteWired = '1';

    el.addEventListener('paste', function (e) {
      var text = clipboardFromEvent(e);

      if (text) {
        confirmPaste(target, text);
        return;
      }

      if (navigator.clipboard && navigator.clipboard.readText) {
        navigator.clipboard.readText().then(
          function (clip) {
            confirmPaste(target, clip);
          },
          function () {
            showToast('Could not read clipboard.', 'warn', '\u26A0\uFE0F');
          }
        );
      } else {
        showToast('Clipboard unavailable.', 'warn', '\u26A0\uFE0F');
      }
    });
  }

  function scan() {
    TARGETS.forEach(wireTarget);
  }

  function boot() {
    scan();
    /* Only watch until all known targets are wired — avoid perpetual full-tree scans */
    var pending = TARGETS.filter(function (t) {
      return !document.getElementById(t.id) || !document.getElementById(t.id).dataset.overlayPasteWired;
    });
    if (!pending.length) return;

    var observer = new MutationObserver(function () {
      scan();
      var left = TARGETS.some(function (t) {
        var node = document.getElementById(t.id);
        return !node || node.dataset.overlayPasteWired !== '1';
      });
      if (!left) observer.disconnect();
    });
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
    window.setTimeout(function () {
      try {
        observer.disconnect();
      } catch (err) { /* ignore */ }
    }, 15000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
