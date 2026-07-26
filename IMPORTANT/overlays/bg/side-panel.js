/**
 * Overlay: open the extension in Chrome's side panel (right side)
 * when the toolbar icon is clicked, instead of the small popup window.
 * The manifest's side_panel.default_path points at the same popup page.
 *
 * Also closes the panel when the user opens a full tool page from it,
 * so the sidebar gets out of the way.
 */
try {
  if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
    chrome.sidePanel
      .setPanelBehavior({ openPanelOnActionClick: true })
      .catch(function (err) {
        console.error('[overlay side-panel] setPanelBehavior failed', err);
      });
  }
} catch (err) {
  console.error('[overlay side-panel]', err);
}

function closeSidePanelForWindow(windowId, sendResponse) {
  if (windowId == null || !chrome.sidePanel || !chrome.sidePanel.close) {
    if (sendResponse) sendResponse({ ok: false });
    return;
  }
  try {
    var result = chrome.sidePanel.close({ windowId: windowId });
    if (result && typeof result.then === 'function') {
      result
        .then(function () {
          if (sendResponse) sendResponse({ ok: true });
        })
        .catch(function () {
          if (sendResponse) sendResponse({ ok: false });
        });
      return;
    }
  } catch (err) { /* ignore */ }
  if (sendResponse) sendResponse({ ok: false });
}

try {
  chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
    if (!msg || msg.type !== 'overlay-sidepanel-close') return false;

    var windowId =
      (sender && sender.tab && sender.tab.windowId) ||
      (msg.windowId != null ? msg.windowId : null);

    if (windowId != null) {
      closeSidePanelForWindow(windowId, sendResponse);
      return true;
    }

    try {
      chrome.tabs.query({ active: true, lastFocusedWindow: true }, function (tabs) {
        var id =
          tabs && tabs[0] && tabs[0].windowId != null ? tabs[0].windowId : null;
        closeSidePanelForWindow(id, sendResponse);
      });
      return true;
    } catch (err) {
      sendResponse({ ok: false });
      return false;
    }
  });
} catch (err) {
  console.error('[overlay side-panel] close listener', err);
}
