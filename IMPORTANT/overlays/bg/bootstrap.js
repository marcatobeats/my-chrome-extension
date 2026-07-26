// Overlay service-worker bootstrap.
// Loads our overlays first, then the vendor background script untouched.
importScripts('ungate.js');
importScripts('openai-title.js');
importScripts('amazon-frame-dnr.js');
importScripts('amazon-tabs.js');
importScripts('product-hunter-return.js');
importScripts('side-panel.js');
importScripts('snipe-panel.js');
importScripts('discord-reminder.js');
importScripts('hunt-chrome.js');
importScripts('extract-scan-notify.js');
importScripts('scanner-results-open.js');
importScripts('scan-tab-group.js');
importScripts('../competitor-cloner/background.js');
importScripts('../../../bg_0ea80ac9.js');
