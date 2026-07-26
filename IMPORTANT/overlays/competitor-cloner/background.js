/**
 * Competitor Cloner — background: publish linking + price sync alarms.
 */
importScripts(
  '../competitor-cloner/support/tracker_sku.js',
  '../competitor-cloner/support/price_parse.js',
  '../competitor-cloner/duplicate_guard.js',
  '../competitor-cloner/registry.js',
  '../competitor-cloner/price_engine.js',
  '../competitor-cloner/sku_registry.js',
  '../competitor-cloner/sku_tab_push.js',
  '../competitor-cloner/draft_tab_router.js',
  '../competitor-cloner/preview_cache.js',
  '../competitor-cloner/pipeline.js'
);

const MONITOR_ALARM = 'clone_suite_repricer_scan';

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message?.type?.startsWith('clone_suite_')) return false;

  (async () => {
    switch (message.type) {
      case 'clone_suite_link_publish': {
        const result = await CloneSuite.linkPublishedItem({
          tabId: message.tabId ?? sender.tab?.id,
          ourItemNumber: message.ourItemNumber,
          title: message.title,
          listPrice: message.listPrice,
        });
        sendResponse(result);
        break;
      }
      case 'clone_suite_remember_store_rows': {
        const DG = globalThis.CloneDuplicateGuard;
        if (!DG?.rememberListings) {
          sendResponse({ ok: false });
          break;
        }
        const store = await DG.rememberListings(message.listings || []);
        sendResponse({
          ok: true,
          total: store.listings?.length || 0,
          asins: Object.keys(store.asins || {}).length,
        });
        break;
      }
      case 'clone_suite_register_draft': {
        const entry = await CloneSuite.registerDraftTab(message.payload || {});
        sendResponse({ ok: true, entry });
        break;
      }
      case 'clone_suite_get_registry': {
        const registry = await CloneSuite.loadRegistry();
        sendResponse({
          registry,
          summary: CloneSuite.summarizeRegistry(registry),
        });
        break;
      }
      case 'clone_suite_run_sync': {
        const settings = await chrome.storage.local.get('competitor_repricer_settings');
        const undercut = settings.competitor_repricer_settings?.undercut || 0.05;
        const result = await ClonePriceEngine.runFullSync({ undercut });
        sendResponse(result);
        break;
      }
      case 'clone_suite_set_monitor': {
        const enabled = !!message.enabled;
        const minutes = Math.max(5, Number(message.intervalMinutes) || 60);
        await CloneSuite.saveSuiteSettings({
          backgroundMonitor: enabled,
          monitorIntervalMinutes: minutes,
        });
        if (enabled) {
          chrome.alarms.create(MONITOR_ALARM, { periodInMinutes: minutes });
        } else {
          chrome.alarms.clear(MONITOR_ALARM);
        }
        sendResponse({ ok: true, enabled });
        break;
      }
      case 'clone_suite_set_item_sku': {
        const res = await CloneSkuRegistry.setItemSku(
          message.itemNumber,
          message.sku,
          message.asin,
          message.imageUrl
        );
        sendResponse(res);
        break;
      }
      case 'clone_suite_get_item_sku': {
        const res = await CloneSkuRegistry.getItemSku(message.itemNumber);
        sendResponse(res);
        break;
      }
      case 'clone_suite_reserve_draft_sku': {
        const res = await DraftTabRouter.reserve(message.seedTabId, {
          itemNumber: message.itemNumber,
          sku: message.sku,
          asin: message.asin,
          imageUrl: message.imageUrl,
          windowId: message.windowId,
        });
        sendResponse(res);
        break;
      }
      case 'clone_suite_resolve_draft_sku': {
        const tabId = Number(message.tabId || sender.tab?.id);
        const url = message.url || sender.tab?.url || '';
        const res = await DraftTabRouter.resolveForTab(tabId, url);
        sendResponse(res);
        break;
      }
      case 'clone_suite_bind_draft_sku': {
        const res = await CloneSkuRegistry.bindDraftSku(
          message.draftTabId,
          message.itemNumber,
          message.sku,
          message.asin,
          message.imageUrl
        );
        if (res?.ok && message.draftTabId) {
          await pushDraftSkuToTab(message.draftTabId, res);
        }
        sendResponse(res);
        break;
      }
      case 'clone_suite_get_my_draft_sku': {
        const tabId = Number(message.tabId || sender.tab?.id);
        const res = await CloneSkuRegistry.getDraftSkuForTab(tabId);
        sendResponse(res);
        break;
      }
      case 'clone_suite_clear_sku_session': {
        await CloneSkuRegistry.clearSession();
        await DraftTabRouter.clearReservations();
        sendResponse({ ok: true });
        break;
      }
      case 'clone_suite_scrape_active_item': {
        const tabId = Number(sender.tab?.id || message.tabId);
        if (!tabId) {
          sendResponse({ ok: false, error: 'No item tab' });
          break;
        }
        const scrape = await new Promise((resolve) => {
          const timer = setTimeout(() => resolve({ ok: false, error: 'Scrape timed out' }), 50000);
          chrome.tabs.sendMessage(tabId, { type: 'clone_pipeline_scrape' }, (res) => {
            clearTimeout(timer);
            if (chrome.runtime.lastError) {
              resolve({ ok: false, error: chrome.runtime.lastError.message });
            } else {
              resolve(res || { ok: false, error: 'Empty scrape' });
            }
          });
        });
        sendResponse(scrape);
        break;
      }
      case 'clone_suite_manual_list': {
        const data = { ...(message.data || {}) };
        const itemNumber = String(data.itemNumber || message.itemNumber || '').trim();
        if (!itemNumber) {
          sendResponse({ ok: false, error: 'Missing item number' });
          break;
        }

        const settings = await chrome.storage.local.get('competitor_repricer_settings');
        const undercut = Math.max(0.01, Number(settings.competitor_repricer_settings?.undercut) || 0.05);
        const PP = globalThis.EcomPriceParse;
        const listPrice = PP?.undercut
          ? PP.undercut(data.price || data.listPrice, undercut)
          : (() => {
              const rawPrice = parseFloat(String(data.price || '').replace(/[^0-9.]/g, ''));
              return Number.isFinite(rawPrice) && rawPrice > 0
                ? Math.max(0.99, rawPrice - undercut).toFixed(2)
                : data.listPrice || data.price;
            })();

        data.itemNumber = itemNumber;
        data.listPrice = listPrice || data.listPrice || data.price;

        if (!globalThis.ClonePipeline?.runFromScrapedData) {
          sendResponse({ ok: false, error: 'Clone pipeline not loaded' });
          break;
        }

        const result = await globalThis.ClonePipeline.runFromScrapedData({
          data,
          itemNumber,
          listPrice,
          setStatus: (msg) => console.log('[CompetitorCloner]', msg),
        });
        sendResponse({ ok: true, ...result });
        break;
      }
      case 'clone_suite_manual_list_by_item': {
        const itemNumber = String(message.itemNumber || '').trim();
        if (!itemNumber) {
          sendResponse({ ok: false, error: 'Missing item number' });
          break;
        }
        if (!globalThis.ClonePipeline?.runOne) {
          sendResponse({ ok: false, error: 'Clone pipeline not loaded' });
          break;
        }

        const settings = await chrome.storage.local.get('competitor_repricer_settings');
        const undercut = Math.max(0.01, Number(settings.competitor_repricer_settings?.undercut) || 0.05);
        const PP = globalThis.EcomPriceParse;
        const listPrice = PP?.undercut
          ? PP.undercut(message.price, undercut)
          : (() => {
              const rawPrice = parseFloat(String(message.price || '').replace(/[^0-9.]/g, ''));
              return Number.isFinite(rawPrice) && rawPrice > 0
                ? Math.max(0.99, rawPrice - undercut).toFixed(2)
                : '';
            })();

        const item = {
          itemNumber,
          title: message.title || '',
          price: message.price || '',
          image: message.image || '',
          listPrice,
        };

        const itemUrl =
          message.itemUrl ||
          `https://www.ebay.com/itm/${itemNumber}`;

        const draftTabId = await globalThis.ClonePipeline.runOne({
          item,
          listPrice: listPrice || undefined,
          itemUrl: () => itemUrl,
          setStatus: (msg) => console.log('[CompetitorCloner]', msg),
        });
        sendResponse({ ok: true, draftTabId });
        break;
      }
      default:
        sendResponse({ ok: false, reason: 'unknown type' });
    }
  })().catch((err) => sendResponse({ ok: false, reason: err.message }));

  return true;
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== 'clone_pipeline_focus_tab') return false;
  const tabId = sender.tab?.id;
  if (!tabId) {
    sendResponse({ ok: false, reason: 'no tab' });
    return true;
  }
  chrome.tabs
    .update(tabId, { active: true })
    .then(() => sendResponse({ ok: true }))
    .catch((err) => sendResponse({ ok: false, reason: err.message }));
  return true;
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (!tab?.url) return;

  if (changeInfo.status === 'loading') {
    const isCloneDraft =
      /lstng|\/sl\/list|smart\/create/i.test(tab.url) && !/prelist\/identify|prelist\/suggest/i.test(tab.url);
    if (isCloneDraft) {
      try {
        const data = await chrome.storage.local.get('ecom_clone_own_photos');
        if (data.ecom_clone_own_photos) {
          chrome.scripting
            .executeScript({
              target: { tabId },
              injectImmediately: true,
              func: () => {
                try {
                  sessionStorage.setItem('ecom_clone_own_photos', '1');
                } catch (_) {}
              },
            })
            .catch(() => {});
        }
      } catch (_) {}
    }
  }

  const isDraft =
    /lstng|\/sl\/list|smart\/create|SellLikeItem/i.test(tab.url) &&
    !/prelist\/identify|prelist\/suggest/i.test(tab.url);

  if (isDraft && (changeInfo.status === 'complete' || changeInfo.url)) {
    try {
      await DraftTabRouter.resolveForTab(tabId, tab.url);
    } catch (_) {}
  }

  if (changeInfo.status !== 'complete' || !/\/sl\/success/i.test(tab.url)) return;

  try {
    const response = await chrome.tabs.sendMessage(tabId, {
      type: 'clone_suite_check_publish_page',
    });
    if (response?.itemNumber) {
      await CloneSuite.linkPublishedItem({
        tabId,
        ourItemNumber: response.itemNumber,
        title: '',
      });
    }
  } catch (_) {
    const id = (tab.url.match(/[?&](?:itemId|item)=(\d{6,})/i) ||
      tab.url.match(/\/itm\/(?:[^/?#]+\/)?(\d{6,})/i))?.[1];
    if (id) {
      await CloneSuite.linkPublishedItem({ tabId, ourItemNumber: id });
    }
  }
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== MONITOR_ALARM) return;
  (async () => {
    const settings = await chrome.storage.local.get('competitor_repricer_settings');
    const undercut = settings.competitor_repricer_settings?.undercut || 0.05;
    try {
      await ClonePriceEngine.runFullSync({ undercut });
    } catch (err) {
      console.error('[CompetitorCloner] alarm sync failed', err);
    }
  })();
});

(async () => {
  try {
    chrome.alarms.clear(MONITOR_ALARM);
    await CloneSuite.saveSuiteSettings({
      backgroundMonitor: false,
      monitorIntervalMinutes: 60,
    });
  } catch (err) {
    console.warn('[CompetitorCloner] alarm restore failed', err);
  }
})();

console.log('[CompetitorCloner] background loaded');
