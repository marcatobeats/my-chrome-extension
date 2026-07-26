const fs = require('fs');
const path = require('path');
const cssPath = path.join(__dirname, 'scanner-results.css');
const css = fs.readFileSync(cssPath, 'utf8');
const start = css.indexOf('/* —— Result cards —— */');
const end = css.indexOf('/* —— Pinable scanner sidebar —— */');
if (start < 0 || end < 0) {
  console.error('markers missing', start, end);
  process.exit(1);
}

const mid = `/* —— Result cards (vertical scroll, reference layout) —— */

body.overlay-scanner-results #items-list-container {
  padding: 0;
  background: transparent !important;
}

body.overlay-scanner-results #items-list {
  max-width: 460px;
  margin: 0 auto;
  border: 0;
  border-radius: 0;
  background: transparent;
  overflow: visible;
  display: flex;
  flex-direction: column;
  gap: 0;
}

body.overlay-scanner-results .overlay-sr-batch {
  margin: 0;
  padding: 14px 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  opacity: 1;
  transform: none;
  display: flex;
  flex-direction: column;
  gap: 18px;
}

body.overlay-theme-dark.overlay-scanner-results .overlay-sr-batch {
  background: transparent;
  border-color: transparent;
}

body.overlay-scanner-results .overlay-sr-batch-break {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 40px 0 32px;
  margin: 4px 0;
}

body.overlay-scanner-results .overlay-sr-batch-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: #c4c4c8;
}

body.overlay-theme-dark.overlay-scanner-results .overlay-sr-batch-dot {
  background: #555;
}

body.overlay-scanner-results .overlay-sr-batch .overlay-sr-card {
  margin-bottom: 0 !important;
}

body.overlay-scanner-results .overlay-sr-card {
  position: relative;
  display: flex !important;
  flex-direction: column !important;
  align-items: stretch !important;
  gap: 0;
  width: 100%;
  max-width: 460px;
  margin: 0 auto 18px !important;
  padding: 0 !important;
  border: 1px solid #d8d8de !important;
  border-radius: 18px !important;
  background: #fff !important;
  box-shadow: none !important;
  overflow: hidden;
  cursor: pointer;
  user-select: none;
  -webkit-user-select: none;
  min-height: 0;
  opacity: 1 !important;
  animation: none !important;
  transition: border-color 0.12s ease, background-color 0.12s ease;
}

body.overlay-theme-dark.overlay-scanner-results .overlay-sr-card {
  background: #12151c !important;
  border-color: #2a3140 !important;
}

body.overlay-scanner-results .item:not(.overlay-sr-card) {
  opacity: 0.35;
  pointer-events: none;
}

body.overlay-scanner-results .overlay-sr-card:hover {
  border-color: #0e7cf2 !important;
  background: #fafbfd !important;
}

body.overlay-theme-dark.overlay-scanner-results .overlay-sr-card:hover {
  background: #161b24 !important;
  border-color: #3b82f6 !important;
}

body.overlay-scanner-results .overlay-sr-card:active {
  background: #f3f6fa !important;
}

body.overlay-scanner-results .overlay-sr-card.overlay-sr-card-collapsed {
  display: none !important;
}

body.overlay-scanner-results .overlay-sr-card-media {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 240px;
  min-height: 240px;
  padding: 14px 14px 8px;
  box-sizing: border-box;
  background: #f4f5f7;
  overflow: hidden;
  border-radius: 18px 18px 0 0;
}

body.overlay-theme-dark.overlay-scanner-results .overlay-sr-card-media {
  background: #1a2030 !important;
}

body.overlay-scanner-results .overlay-sr-card-media img {
  width: 100% !important;
  max-width: 100% !important;
  height: 100% !important;
  min-height: 0 !important;
  object-fit: contain;
  border: 0 !important;
  border-radius: 16px !important;
  display: block;
  pointer-events: none;
  background: #fff;
}

body.overlay-theme-dark.overlay-scanner-results .overlay-sr-card-media img {
  background: #0e1218;
}

body.overlay-scanner-results .overlay-sr-card-media-ph {
  width: 72px;
  height: 56px;
  border-radius: 10px;
  background: #e8eaef;
  opacity: 0.7;
}

body.overlay-scanner-results .overlay-sr-sold-badge {
  position: absolute;
  top: 22px;
  right: 22px;
  z-index: 2;
  padding: 5px 10px;
  border-radius: 999px;
  background: #6d28d9;
  color: #fff;
  font-family: var(--ds-font-sans);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.02em;
  line-height: 1;
  pointer-events: none;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.18);
}

body.overlay-scanner-results .overlay-sr-card-body {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px 16px 18px !important;
  min-width: 0;
}

body.overlay-scanner-results .displayed-titles {
  font-family: var(--ds-font-sans);
  font-size: 15px;
  font-weight: 600;
  color: #111;
  margin: 0;
  line-height: 1.35;
  display: -webkit-box !important;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
  visibility: visible !important;
  opacity: 1 !important;
}

body.overlay-scanner-results .displayed-titles,
body.overlay-scanner-results .displayed-titles * {
  color: inherit;
  pointer-events: none;
}

body.overlay-theme-dark.overlay-scanner-results .displayed-titles {
  color: #f3f4f6 !important;
}

body.overlay-scanner-results .overlay-sr-price {
  margin: 2px 0 0 !important;
  font-family: var(--ds-font-sans) !important;
  font-size: 22px !important;
  font-weight: 700 !important;
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.02em;
  color: #16a34a !important;
  line-height: 1.15;
  display: block !important;
}

body.overlay-theme-dark.overlay-scanner-results .overlay-sr-price {
  color: #4ade80 !important;
}

body.overlay-scanner-results .overlay-sr-seller,
body.overlay-scanner-results .overlay-sr-item-id {
  margin: 0;
  font-family: var(--ds-font-sans);
  font-size: 12px;
  font-weight: 500;
  color: #6b7280;
  line-height: 1.3;
}

body.overlay-theme-dark.overlay-scanner-results .overlay-sr-seller,
body.overlay-theme-dark.overlay-scanner-results .overlay-sr-item-id {
  color: #9ca3af !important;
}

body.overlay-scanner-results .overlay-sr-face-sold-history {
  margin-top: 8px;
  padding-top: 10px;
  border-top: 1px solid #e5e7eb;
}

body.overlay-theme-dark.overlay-scanner-results .overlay-sr-face-sold-history {
  border-top-color: #2a3140;
}

body.overlay-scanner-results .overlay-sr-face-sold-label {
  margin-bottom: 8px;
  font-family: var(--ds-font-sans);
  font-size: 12px;
  font-weight: 600;
  color: #6b7280;
}

body.overlay-theme-dark.overlay-scanner-results .overlay-sr-face-sold-label {
  color: #9ca3af !important;
}

body.overlay-scanner-results .overlay-sr-face-sold-history .total-sold-table,
body.overlay-scanner-results .overlay-sr-face-sold-table {
  display: table !important;
  width: 100% !important;
  max-width: none !important;
  margin: 0 !important;
  font-size: 12.5px !important;
  border-collapse: collapse;
  user-select: text;
  -webkit-user-select: text;
}

body.overlay-scanner-results .overlay-sr-face-sold-history .total-sold-table th,
body.overlay-scanner-results .overlay-sr-face-sold-history .total-sold-table td,
body.overlay-scanner-results .overlay-sr-face-sold-table th,
body.overlay-scanner-results .overlay-sr-face-sold-table td {
  border: 1px solid #d1d5db !important;
  padding: 8px 10px !important;
  text-align: center;
  font-size: 12.5px !important;
}

body.overlay-scanner-results .overlay-sr-face-sold-history .total-sold-table th,
body.overlay-scanner-results .overlay-sr-face-sold-table th {
  background: #eff6ff !important;
  color: #2563eb !important;
  font-weight: 700;
}

body.overlay-theme-dark.overlay-scanner-results .overlay-sr-face-sold-history .total-sold-table th,
body.overlay-theme-dark.overlay-scanner-results .overlay-sr-face-sold-table th {
  background: #1e293b !important;
  color: #93c5fd !important;
}

body.overlay-theme-dark.overlay-scanner-results .overlay-sr-face-sold-history .total-sold-table,
body.overlay-theme-dark.overlay-scanner-results .overlay-sr-face-sold-history .total-sold-table th,
body.overlay-theme-dark.overlay-scanner-results .overlay-sr-face-sold-history .total-sold-table td {
  border-color: #334155 !important;
}

body.overlay-scanner-results .overlay-sr-face-sold-history .total-sold-table td:last-child {
  font-weight: 700;
  color: #dc2626;
}

body.overlay-theme-dark.overlay-scanner-results .overlay-sr-face-sold-history .total-sold-table td:last-child {
  color: #a78bfa !important;
}

body.overlay-scanner-results .overlay-sr-vendor-dump {
  display: none !important;
  visibility: hidden !important;
  position: absolute !important;
  width: 0 !important;
  height: 0 !important;
  overflow: hidden !important;
  pointer-events: none !important;
  left: -99999px !important;
}

body.overlay-scanner-results .overlay-sr-card > .overlay-sr-meta-secondary {
  display: none !important;
}

body.overlay-scanner-results .overlay-sr-tray-meta .overlay-sr-meta-secondary {
  display: block !important;
}

body.overlay-scanner-results .overlay-sr-deep-tools,
body.overlay-scanner-results .overlay-sr-tray-actions,
body.overlay-scanner-results .overlay-sr-tray-search {
  display: none !important;
}

body.overlay-scanner-results .overlay-sr-copy-toast {
  position: absolute;
  left: 50%;
  bottom: 16px;
  transform: translateX(-50%);
  z-index: 8;
  padding: 8px 12px;
  border-radius: 999px;
  font-family: var(--ds-font-sans);
  font-size: 12px;
  font-weight: 600;
  pointer-events: none;
  white-space: nowrap;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.18);
}

body.overlay-scanner-results .overlay-sr-copy-toast.is-ok {
  background: #111827;
  color: #fff;
}

body.overlay-scanner-results .overlay-sr-copy-toast.is-fail {
  background: #991b1b;
  color: #fff;
}

body.overlay-scanner-results .item p {
  font-size: 12px;
  color: var(--ds-muted-fg);
  margin: 0 0 3px;
}

body.overlay-scanner-results .item a {
  color: var(--ds-primary);
  cursor: pointer;
}

body.overlay-scanner-results .overlay-sr-tray-sold-history {
  margin-bottom: 10px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--ds-border);
}

body.overlay-scanner-results .overlay-sr-tray-sold-label {
  margin-bottom: 6px;
  font-size: 11px;
  font-weight: 700;
  color: var(--ds-muted-fg);
}

body.overlay-scanner-results .total-sold-table {
  width: 100%;
  max-width: none !important;
  margin: 0 !important;
  font-size: 10.5px;
  border-collapse: collapse;
  user-select: text;
  -webkit-user-select: text;
}

body.overlay-scanner-results .total-sold-table,
body.overlay-scanner-results .total-sold-table th,
body.overlay-scanner-results .total-sold-table td {
  border: 1px solid var(--ds-border) !important;
  padding: 3px 6px !important;
  text-align: center;
}

body.overlay-scanner-results .total-sold-table th {
  background: var(--ds-primary-10) !important;
  color: var(--ds-primary) !important;
  font-weight: 700;
}

body.overlay-scanner-results .total-sold-table tr:nth-child(odd),
body.overlay-scanner-results .total-sold-table tr:nth-child(even) {
  background: var(--ds-card) !important;
  color: var(--ds-fg);
}

/* Details tray — corner control on vertical cards */
body.overlay-scanner-results .overlay-sr-card-tray {
  position: absolute;
  top: 12px;
  left: 12px;
  z-index: 4;
  width: 32px;
  height: 32px;
  border: 0;
  background: transparent;
  cursor: default;
}

body.overlay-scanner-results .overlay-sr-tray-tab {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px !important;
  min-height: 32px;
  margin: 0;
  padding: 0 !important;
  border: 1px solid rgba(0, 0, 0, 0.12) !important;
  border-radius: 999px !important;
  background: rgba(255, 255, 255, 0.92);
  color: #555;
  cursor: pointer;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.12) !important;
}

body.overlay-theme-dark.overlay-scanner-results .overlay-sr-tray-tab {
  background: rgba(18, 21, 28, 0.92);
  border-color: #334155 !important;
  color: #cbd5e1;
}

body.overlay-scanner-results .overlay-sr-tray-tab:hover,
body.overlay-scanner-results .overlay-sr-tray-open .overlay-sr-tray-tab {
  color: var(--ds-primary);
  background: #fff;
}

body.overlay-scanner-results .overlay-sr-card > .overlay-sr-tray-panel {
  position: absolute;
  top: 52px;
  left: 12px;
  right: 12px;
  bottom: auto;
  z-index: 5;
  width: auto;
  max-height: 55%;
  height: auto;
  overflow: auto;
  padding: 12px 14px;
  border: 1px solid var(--ds-border);
  border-radius: 12px;
  background: var(--ds-card);
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.18);
  opacity: 0;
  pointer-events: none;
  transform: translateY(-6px);
  transition: opacity 0.16s ease, transform 0.16s ease;
  cursor: default;
  user-select: text;
  -webkit-user-select: text;
}

body.overlay-scanner-results .overlay-sr-tray-open {
  overflow: hidden !important;
  z-index: 6;
}

body.overlay-scanner-results .overlay-sr-tray-open .overlay-sr-tray-panel {
  opacity: 1;
  pointer-events: auto;
  transform: none;
}

body.overlay-scanner-results .overlay-sr-tray-head {
  margin: -4px 0 10px;
  padding: 0 0 8px;
  border-bottom: 1px solid var(--ds-border);
  font-size: 11px;
  font-weight: 700;
  color: var(--ds-muted-fg);
}

body.overlay-scanner-results .overlay-sr-tray-meta {
  margin-bottom: 10px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--ds-border);
}

body.overlay-scanner-results .overlay-sr-tray-meta p,
body.overlay-scanner-results .overlay-sr-tray-meta div,
body.overlay-scanner-results .overlay-sr-tray-meta span {
  margin: 0 0 4px;
  font-size: 11px;
  color: var(--ds-muted-fg);
}

body.overlay-scanner-results .overlay-sr-list-chrome {
  display: flex;
  justify-content: center;
  align-items: center;
  padding: 14px 0 6px;
}

body.overlay-scanner-results .overlay-sr-list-status {
  display: none !important;
}

body.overlay-scanner-results .overlay-sr-list-more {
  height: 32px !important;
  min-width: 120px;
  padding: 0 14px !important;
  border: 1px solid #d0d0d4 !important;
  border-radius: 4px !important;
  background: #fff !important;
  color: #222 !important;
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
  cursor: pointer;
  box-shadow: none;
}

body.overlay-scanner-results .overlay-sr-results-panel.overlay-sr-panel {
  max-width: 520px;
}

@media (max-width: 900px) {
  body.overlay-scanner-results #items-list,
  body.overlay-scanner-results .overlay-sr-card {
    max-width: 100%;
  }

  body.overlay-scanner-results .overlay-sr-card-media {
    height: 200px;
    min-height: 200px;
  }
}

`;

fs.writeFileSync(cssPath, css.slice(0, start) + mid + css.slice(end));
console.log('patched ok');
