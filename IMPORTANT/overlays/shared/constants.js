/**
 * Overlay defaults / shared config.
 * Keep vendor files untouched; put project settings here.
 */
var OVERLAY = {
  membership: 'ultimate',
  credits: 999999,
  email: 'ungated@local',
  storagePrefix: '_overlay_',
  openaiKeyStorage: '_overlay_openai_api_key',
  /** Shown in Bulk Poster welcome modal */
  welcomeName: 'George',
  /** Team avatar shown in Bulk Poster welcome modal (path relative to page, or absolute URL) */
  teamAvatar: '../IMPORTANT/overlays/shared/dropsync-team-avatar.png',
  /** Dashboard link used in Bulk Poster milestone tip */
  dashboardUrl: 'https://app.dropsync.io/',
  /** Product Hunter page (extension-relative) */
  productHunterPath: 'cd534a47/product_finder.html',
  /** Bulk Poster Settings page (extension-relative) */
  bulkPosterPath: '49181d16/bulk_post_settings.html',
  /** ChatGPT auto-fill query param (let-me-google-that-for-you style) */
  chatgptPromptParam: 'dsq',
  chatgptBaseUrl: 'https://chatgpt.com/',
  /** Prompt opened by Product Hunter pro tip (URL-encoded into ?dsq=) */
  productHunterKeywordPrompt:
    'Generate 100 short product search keywords for an Amazon-to-eBay product hunter tool. Mix categories that sell well — home, garden, auto parts, toys, tools, kitchen, pets, outdoors. One keyword or short phrase per line. No numbering, no explanations.',
  /** A2E Group Discord — update if the invite rotates */
  discordUrl: 'https://discord.com/invite/fDvnWtcXp',
  /** Hero banner for the help-drawer Discord interrupt */
  a2eBanner: '../IMPORTANT/overlays/shared/a2e-group-banner.png',
  /** Product Hunter → Bulk Poster handoff (chrome.storage.local) */
  phBulkTransferKey: '_overlay_ph_bulk_transfer',
  /** Message types our overlays use */
  msg: {
    optimizeTitle: '_overlay_optimize_title',
    openaiKeyStatus: '_overlay_openai_key_status',
    focusProductHunter: 'overlay-focus-product-hunter',
    openBulkPoster: 'overlay-open-bulk-poster',
  },
  /** Model from afac9a16/f837e4ce.json */
  optiModel: 'o3-mini-2025-01-31',
};
