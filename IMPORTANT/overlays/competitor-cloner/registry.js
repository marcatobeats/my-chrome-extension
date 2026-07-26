/**
 * Product B — shared registry (extension pages + service worker via importScripts).
 */
(function (global) {
  const REGISTRY_KEY = 'seller_cloner_registry';
  const PENDING_TABS_KEY = 'clone_suite_pending_tabs';
  const SUITE_SETTINGS_KEY = 'clone_suite_settings';
  const SELLER_URL_KEY = 'competitor_repricer_seller_url';

  function normalizeTitle(title) {
    return String(title || '')
      .toLowerCase()
      .replace(/[^\w\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  async function loadRegistry() {
    const data = await chrome.storage.local.get(REGISTRY_KEY);
    return data[REGISTRY_KEY] && typeof data[REGISTRY_KEY] === 'object'
      ? data[REGISTRY_KEY]
      : {};
  }

  async function saveRegistry(registry) {
    await chrome.storage.local.set({ [REGISTRY_KEY]: registry });
    return registry;
  }

  async function getSellerUrl() {
    const data = await chrome.storage.local.get([SELLER_URL_KEY, 'seller_cloner_search_url']);
    return data[SELLER_URL_KEY] || data.seller_cloner_search_url || '';
  }

  async function loadPendingTabs() {
    const data = await chrome.storage.local.get(PENDING_TABS_KEY);
    return data[PENDING_TABS_KEY] && typeof data[PENDING_TABS_KEY] === 'object'
      ? data[PENDING_TABS_KEY]
      : {};
  }

  async function savePendingTabs(pending) {
    await chrome.storage.local.set({ [PENDING_TABS_KEY]: pending });
  }

  async function registerDraftTab(payload) {
    const sourceId = String(payload.sourceItemNumber || '').trim();
    if (!sourceId) return null;

    const registry = await loadRegistry();
    const sellerUrl = payload.sellerUrl || (await getSellerUrl());

    registry[sourceId] = {
      ...(registry[sourceId] || {}),
      sourceItemNumber: sourceId,
      title: payload.title || registry[sourceId]?.title || '',
      normTitle: normalizeTitle(payload.title || registry[sourceId]?.title),
      status: 'draft',
      listPrice: payload.listPrice ?? registry[sourceId]?.listPrice ?? '',
      sourcePrice: payload.sourcePrice ?? registry[sourceId]?.sourcePrice ?? '',
      amazonAsin: payload.amazonAsin || registry[sourceId]?.amazonAsin || '',
      competitorSku: payload.competitorSku || registry[sourceId]?.competitorSku || '',
      ourItemNumber: registry[sourceId]?.ourItemNumber || null,
      draftTabId: payload.draftTabId ?? null,
      sellerUrl: sellerUrl || registry[sourceId]?.sellerUrl || '',
      draftReadyAt: new Date().toISOString(),
      listedAt: registry[sourceId]?.listedAt || new Date().toISOString(),
    };
    await saveRegistry(registry);

    try {
      const DG = global.CloneDuplicateGuard;
      if (DG?.rememberClonedCompetitor) {
        await DG.rememberClonedCompetitor({
          sourceItemNumber: sourceId,
          title: registry[sourceId].title,
          amazonAsin: registry[sourceId].amazonAsin,
          competitorSku: registry[sourceId].competitorSku,
        });
      } else if (DG?.rememberSourceItemIds) {
        await DG.rememberSourceItemIds([sourceId]);
      }
    } catch (_) {}

    if (payload.draftTabId != null) {
      const pending = await loadPendingTabs();
      pending[String(payload.draftTabId)] = {
        sourceItemNumber: sourceId,
        title: registry[sourceId].title,
        draftTabId: payload.draftTabId,
        registeredAt: new Date().toISOString(),
      };
      await savePendingTabs(pending);
    }

    return registry[sourceId];
  }

  async function linkPublishedItem({ tabId, ourItemNumber, title, listPrice }) {
    const itemId = String(ourItemNumber || '').replace(/\D/g, '');
    if (!itemId) return { ok: false, reason: 'no item number' };

    const pending = await loadPendingTabs();
    const registry = await loadRegistry();
    let sourceId = null;

    if (tabId != null && pending[String(tabId)]) {
      sourceId = pending[String(tabId)].sourceItemNumber;
      delete pending[String(tabId)];
      await savePendingTabs(pending);
    }

    if (!sourceId && title) {
      const norm = normalizeTitle(title);
      for (const [id, entry] of Object.entries(registry)) {
        if (!entry.ourItemNumber && entry.normTitle === norm) {
          sourceId = id;
          break;
        }
      }
    }

    if (!sourceId) {
      const drafts = Object.entries(registry).filter(
        ([, e]) => e.status === 'draft' && !e.ourItemNumber
      );
      drafts.sort((a, b) => {
        const ta = Date.parse(a[1].draftReadyAt || a[1].listedAt || 0);
        const tb = Date.parse(b[1].draftReadyAt || b[1].listedAt || 0);
        return tb - ta;
      });
      if (drafts.length) sourceId = drafts[0][0];
    }

    if (!sourceId) return { ok: false, reason: 'no matching draft in registry' };

    registry[sourceId] = {
      ...registry[sourceId],
      sourceItemNumber: sourceId,
      status: 'live',
      ourItemNumber: itemId,
      listPrice: listPrice || registry[sourceId].listPrice,
      publishedAt: new Date().toISOString(),
      linkedAt: new Date().toISOString(),
      competitorGoneAt: null,
    };
    if (title) {
      registry[sourceId].title = title;
      registry[sourceId].normTitle = normalizeTitle(title);
    }
    await saveRegistry(registry);

    // Auto-remember ASIN + competitor source ID like EcomSniper — never re-queue
    try {
      const DG = global.CloneDuplicateGuard;
      if (DG?.rememberClonedCompetitor) {
        await DG.rememberClonedCompetitor({
          sourceItemNumber: sourceId,
          ourItemNumber: itemId,
          title: registry[sourceId].title || title || '',
          amazonAsin: registry[sourceId].amazonAsin || '',
          competitorSku: registry[sourceId].competitorSku || '',
        });
      } else if (DG?.rememberListings) {
        await DG.rememberListings([
          {
            sourceItemNumber: sourceId,
            itemNumber: itemId,
            title: registry[sourceId].title || title || '',
            amazonAsin: registry[sourceId].amazonAsin || '',
            competitorSku: registry[sourceId].competitorSku || '',
          },
        ]);
      }
    } catch (_) {}

    return { ok: true, sourceItemNumber: sourceId, ourItemNumber: itemId };
  }

  async function markCompetitorGone(sourceId) {
    const registry = await loadRegistry();
    if (!registry[sourceId]) return null;
    registry[sourceId] = {
      ...registry[sourceId],
      status: 'competitor_gone',
      competitorGoneAt: new Date().toISOString(),
    };
    await saveRegistry(registry);
    return registry[sourceId];
  }

  async function getSuiteSettings() {
    const data = await chrome.storage.local.get(SUITE_SETTINGS_KEY);
    return {
      endWhenCompetitorGone: false,
      backgroundMonitor: false,
      ...(data[SUITE_SETTINGS_KEY] || {}),
    };
  }

  async function saveSuiteSettings(settings) {
    const current = await getSuiteSettings();
    await chrome.storage.local.set({
      [SUITE_SETTINGS_KEY]: { ...current, ...settings },
    });
  }

  function summarizeRegistry(registry) {
    const entries = Object.values(registry || {});
    return {
      total: entries.length,
      draft: entries.filter((e) => e.status === 'draft' && !e.ourItemNumber).length,
      live: entries.filter((e) => e.ourItemNumber && e.status !== 'ended').length,
      unlinked: entries.filter((e) => !e.ourItemNumber).length,
      competitorGone: entries.filter((e) => e.status === 'competitor_gone').length,
      ended: entries.filter((e) => e.status === 'ended').length,
    };
  }

  const api = {
    REGISTRY_KEY,
    PENDING_TABS_KEY,
    SUITE_SETTINGS_KEY,
    SELLER_URL_KEY,
    normalizeTitle,
    loadRegistry,
    saveRegistry,
    getSellerUrl,
    loadPendingTabs,
    savePendingTabs,
    registerDraftTab,
    linkPublishedItem,
    markCompetitorGone,
    getSuiteSettings,
    saveSuiteSettings,
    summarizeRegistry,
  };

  global.CloneSuite = api;
})(typeof globalThis !== 'undefined' ? globalThis : self);
