/**
 * Clone drafts — block stock EcomSniper + eBay SellLikeItem photo uploads.
 * Must load BEFORE stock lstng bundles (3c3dd135.js uses DataTransfer).
 */
(function () {
  if (globalThis.__ecomClonePhotoBlocker) return;
  globalThis.__ecomClonePhotoBlocker = true;

  let active = false;
  let stripping = false;
  let cloneUploadAllowed = false;

  globalThis.__ecomAllowClonePhotoUpload = (allow) => {
    cloneUploadAllowed = !!allow;
  };

  function ownPhotosFlag() {
    try {
      return sessionStorage.getItem('ecom_clone_own_photos') === '1';
    } catch (_) {
      return false;
    }
  }

  function injectedFlag() {
    try {
      return sessionStorage.getItem('ecom_clone_photos_injected') === '1';
    } catch (_) {
      return false;
    }
  }

  function photoTarget() {
    try {
      return Number(sessionStorage.getItem('ecom_clone_photo_target') || 0);
    } catch (_) {
      return 0;
    }
  }

  function isImageFileInput(el) {
    if (!el || el.type !== 'file') return false;
    if (el.id === 'fehelix-uploader') return true;
    const accept = String(el.accept || '').toLowerCase();
    if (accept.includes('image')) return true;
    const cls = String(el.className || '').toLowerCase();
    if (/uploader|photo|image/.test(cls)) return true;
    return !!el.closest?.('[class*="uploader"], [class*="photo"], .summary__photos');
  }

  function installUploadGate() {
    if (HTMLInputElement.prototype.__ecomCloneUploadGated) return;
    HTMLInputElement.prototype.__ecomCloneUploadGated = true;

    const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'files');
    if (!desc?.get || !desc?.set) return;

    Object.defineProperty(HTMLInputElement.prototype, 'files', {
      configurable: true,
      enumerable: true,
      get() {
        return desc.get.call(this);
      },
      set(next) {
        if (active && !cloneUploadAllowed && isImageFileInput(this) && next?.length > 0) {
          return;
        }
        desc.set.call(this, next);
      },
    });
  }

  function patchCloneStorage() {
    if (!chrome?.storage?.local || chrome.storage.local.__ecomClonePhotoStoragePatched) return;
    chrome.storage.local.__ecomClonePhotoStoragePatched = true;

    const emptyImages = {
      images: [],
      main_hd_images: [],
      main_sd_images: [],
      processedImages: [],
      imageUrls: [],
      selected_image: '',
    };

    const patchPayload = (data) => {
      if (!data || typeof data !== 'object') return data;
      const out = { ...data };
      for (const key of ['last_listing_product_data', 'listedProductData']) {
        if (!out[key] || typeof out[key] !== 'object') continue;
        out[key] = { ...out[key], ...emptyImages };
      }
      return out;
    };

    const origGet = chrome.storage.local.get.bind(chrome.storage.local);
    chrome.storage.local.get = function (keys, cb) {
      if (typeof keys === 'function') {
        return origGet((data) => keys(patchPayload(data)));
      }
      const finish = (data) => patchPayload(data);
      if (typeof cb === 'function') {
        return origGet(keys, (data) => cb(finish(data)));
      }
      const maybePromise = origGet(keys);
      if (maybePromise && typeof maybePromise.then === 'function') {
        return maybePromise.then(finish);
      }
      return maybePromise;
    };
  }

  function countDraftImages() {
    return document.querySelectorAll(
      '.uploader-thumbnails img[src*="ebayimg"], .summary__photos img[src*="ebayimg"], [class*="photo"] img[src*="ebayimg"], .drag-drop-zone img[src*="ebayimg"]'
    ).length;
  }

  function photoTiles() {
    return document.querySelectorAll(
      '.uploader-thumbnails li, .uploader-thumbnails__thumbnail, [class*="uploader-thumbnails"] [class*="thumbnail"], .uploader-thumbnails-ux__thumbnail'
    );
  }

  function removeTile(tile) {
    if (!tile) return false;
    const btn =
      tile.querySelector(
        'button[aria-label*="Remove"], button[aria-label*="Delete"], button[aria-label*="remove"], [class*="delete"], [class*="remove"]'
      ) || tile.querySelector('button');
    if (!btn) return false;
    btn.click();
    return true;
  }

  function stripSellLikePhotos() {
    if (!active || stripping) return;
    try {
      if (sessionStorage.getItem('ecom_clone_pause_photo_block') === '1') return;
    } catch (_) {}
    if (globalThis.__ecomPausePhotoBlocker) return;

    const injected = injectedFlag();
    const target = photoTarget();
    const count = countDraftImages();

    if (!injected) {
      if (count === 0) return;
      stripping = true;
      for (const tile of photoTiles()) removeTile(tile);
      stripping = false;
      return;
    }

    if (!target || count <= target) return;

    stripping = true;
    const tiles = [...photoTiles()];
    while (countDraftImages() > target && tiles.length) {
      if (!removeTile(tiles.pop())) break;
    }
    stripping = false;
  }

  function startObserver() {
    stripSellLikePhotos();
    const obs = new MutationObserver(() => {
      if (!active) return;
      stripSellLikePhotos();
    });
    obs.observe(document.documentElement, { childList: true, subtree: true });
    setInterval(stripSellLikePhotos, 150);
  }

  function activate() {
    if (active) return;
    active = true;
    try {
      sessionStorage.setItem('ecom_clone_own_photos', '1');
    } catch (_) {}
    patchCloneStorage();
    startObserver();
  }

  installUploadGate();
  patchCloneStorage();

  if (ownPhotosFlag()) {
    activate();
  } else if (chrome?.storage?.local?.get) {
    chrome.storage.local.get('ecom_clone_own_photos', (data) => {
      if (data?.ecom_clone_own_photos) activate();
    });
  }
})();
