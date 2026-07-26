/**
 * Registry status line — competitor auto-sync disabled (use EcomSniper Tracker + SKU).
 */
(function () {
  const DEFAULT_SCAN_URL =
    'https://www.ebay.com/sch/i.html?_dkr=1&iconV2Request=true&_blrs=recall_filtering&_ssn=evercart-deals&store_name=evercartdeals&_oac=1&_nkw=&LH_Sold=1';

  function $(id) {
    return document.getElementById(id);
  }

  async function refreshSyncLine() {
    const el = $('syncLine');
    if (!el) return;

    const registry = await CloneSuite.loadRegistry();
    const live = Object.values(registry).filter((e) => e.ourItemNumber).length;
    const draft = Object.values(registry).filter((e) => !e.ourItemNumber).length;

    el.textContent =
      `Tracker sync — ${live} published` + (draft ? `, ${draft} drafts pending` : '');
  }

  async function init() {
    const data = await chrome.storage.local.get([
      'competitor_repricer_settings',
      'seller_cloner_search_url',
      'competitor_repricer_seller_url',
      'competitor_store_display_url',
    ]);

    if (data.competitor_repricer_settings?.undercut != null) {
      $('undercutInput').value = String(data.competitor_repricer_settings.undercut);
    }
    const url = data.competitor_repricer_seller_url || data.seller_cloner_search_url;
    const displayUrl = data.competitor_store_display_url;
    if ($('searchUrlInput') && !$('searchUrlInput').value.trim()) {
      $('searchUrlInput').value = displayUrl || url || DEFAULT_SCAN_URL;
    }

    await chrome.storage.local.set({
      clone_suite_settings: {
        backgroundMonitor: false,
        monitorIntervalMinutes: 60,
      },
    });
    try {
      await chrome.runtime.sendMessage({
        type: 'clone_suite_set_monitor',
        enabled: false,
      });
    } catch (_) {}

    await refreshSyncLine();

    $('undercutInput')?.addEventListener('change', async () => {
      await chrome.storage.local.set({
        competitor_repricer_settings: {
          undercut: Math.max(0.01, Number($('undercutInput')?.value) || 0.05),
        },
      });
    });

    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      if (changes.seller_cloner_registry) {
        refreshSyncLine();
        window.CloneUI?.renderLiveTable?.();
      }
    });
  }

  window.CloneSync = { refreshSyncLine, init, DEFAULT_SCAN_URL };
  init().catch(console.error);
})();
