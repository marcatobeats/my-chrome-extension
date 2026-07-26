/**
 * Popup overlay: slim front (Competitor Research + Price Tracker).
 * Product Hunter + Bulk Lister nest under Options (hidden, not deleted).
 */
(function () {
  var done = false;

  function stylePrimary(btn) {
    if (!btn) return;
    btn.classList.add('overlay-popup-primary-btn');
  }

  function ensureCompetitorCloner(features) {
    var existing = document.getElementById('open_competitor_cloner');
    if (existing) return existing;

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'open_competitor_cloner';
    btn.textContent = 'Competitor Cloner';
    btn.addEventListener('click', function () {
      chrome.tabs.create({
        url: chrome.runtime.getURL(
          'IMPORTANT/overlays/competitor-cloner/index.html'
        ),
      });
    });
    features.appendChild(btn);
    return btn;
  }

  function simplify() {
    if (done) return;
    var features = document.getElementById('user_features_containers');
    if (!features) return;

    // Wait until ungate/vendor actually shows the feature shell
    var shown =
      features.style.display === 'block' ||
      (features.offsetParent !== null && getComputedStyle(features).display !== 'none');
    if (!shown) return;

    var bulk = document.getElementById('open_bulk_lister');
    var stock = document.getElementById('open_stock_monitor');
    var tracker = document.getElementById('open_tracker');
    var hunter = document.getElementById('open_product_finder_button');
    var research = document.getElementById('open_competitor_research');
    var cloner = ensureCompetitorCloner(features);
    if (!bulk && !stock && !tracker && !hunter && !research && !cloner) return;

    done = true;
    document.body.classList.add('overlay-popup-simplified');

    var primary = document.createElement('div');
    primary.id = 'overlay-popup-primary';

    var options = document.createElement('details');
    options.id = 'overlay-popup-options';
    options.innerHTML =
      '<summary>Options</summary><div id="overlay-popup-options-body"></div>';
    var optBody = options.querySelector('#overlay-popup-options-body');

    // Prefer open stock monitor as Price Tracker; fall back to tracker
    var priceBtn = stock || tracker;

    if (research) {
      research.textContent = 'Competitor Research';
      research.style.display = '';
      stylePrimary(research);
      research.classList.add('is-research');
      if (research.dataset.overlaySplashBound !== '1') {
        research.dataset.overlaySplashBound = '1';
        research.addEventListener(
          'click',
          function () {
            try {
              if (window.__overlayPageSplash) {
                window.__overlayPageSplash.show(
                  'Opening Competitor Research…',
                  'Loading into your scanner.'
                );
              }
            } catch (err) { /* ignore */ }
          },
          true
        );
      }
      primary.appendChild(research);
    }

    if (priceBtn) {
      priceBtn.textContent = 'Price Tracker';
      priceBtn.style.display = '';
      stylePrimary(priceBtn);
      priceBtn.classList.add('is-secondary');
      primary.appendChild(priceBtn);
    }

    // Mount chrome at top of features (OpenAI key panel sits above features already)
    features.insertBefore(options, features.firstChild);
    features.insertBefore(primary, options);

    // Product Hunter + Bulk Lister → Options (not primary daily tools)
    if (hunter) {
      hunter.textContent = 'Product Hunter';
      hunter.style.display = '';
      stylePrimary(hunter);
      hunter.classList.add('is-hunter', 'overlay-popup-options-tool');
      optBody.appendChild(hunter);
    }

    if (bulk) {
      bulk.textContent = 'Bulk Lister';
      bulk.style.display = '';
      stylePrimary(bulk);
      bulk.classList.add('overlay-popup-options-tool');
      optBody.appendChild(bulk);
    }

    // Competitor Cloner → Options
    if (cloner) {
      cloner.textContent = 'Competitor Cloner';
      cloner.style.display = '';
      stylePrimary(cloner);
      cloner.classList.add('is-cloner', 'overlay-popup-options-tool');
      optBody.appendChild(cloner);
    }

    // Status / credits / logout chrome → Options (hidden, not deleted)
    var status = document.getElementById('status_container');
    if (status) optBody.appendChild(status);

    // Nest everything else under Options (do not delete)
    Array.prototype.slice.call(features.children).forEach(function (child) {
      if (child === primary || child === options) return;
      if (child.id === 'overlay-openai-key-panel') return;
      if (child.id === 'overlay-popup-primary') return;
      if (child.id === 'overlay-popup-options') return;
      optBody.appendChild(child);
    });
  }

  function boot() {
    simplify();
    var obs = new MutationObserver(function () {
      simplify();
    });
    obs.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['style', 'class'],
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
