/**
 * Live listings table — reads registry, no manual linking UI.
 */
(function () {
  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  async function renderLiveTable() {
    const el = document.getElementById('liveTable');
    if (!el || !window.CloneSuite) return;

    const registry = await CloneSuite.loadRegistry();
    const { domain } = await chrome.storage.local.get('domain');
    const d = domain || 'com';
    const rows = Object.entries(registry).sort((a, b) => {
      const ta = Date.parse(a[1].publishedAt || a[1].listedAt || 0);
      const tb = Date.parse(b[1].publishedAt || b[1].listedAt || 0);
      return tb - ta;
    });

    if (!rows.length) {
      el.className = 'live-table empty';
      el.textContent = 'Nothing cloned yet.';
      return;
    }

    let html =
      '<table><thead><tr><th>Theirs</th><th>Yours</th><th>Status</th><th>Price</th></tr></thead><tbody>';
    for (const [sourceId, entry] of rows) {
      let status = 'draft';
      if (entry.status === 'competitor_gone') status = 'gone';
      else if (entry.ourItemNumber) status = 'live';

      const yours = entry.ourItemNumber
        ? `<a href="https://www.ebay.${d}/itm/${entry.ourItemNumber}" target="_blank">${entry.ourItemNumber}</a>`
        : '—';

      html +=
        `<tr class="row-${status}">` +
        `<td><a href="https://www.ebay.${d}/itm/${sourceId}" target="_blank">${sourceId}</a></td>` +
        `<td>${yours}</td>` +
        `<td>${status}</td>` +
        `<td>$${escapeHtml(entry.listPrice || '?')} <span class="muted">(they $${escapeHtml(entry.sourcePrice || '?')})</span></td>` +
        `</tr>`;
    }
    html += '</tbody></table>';
    el.className = 'live-table';
    el.innerHTML = html;
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.seller_cloner_registry) {
      renderLiveTable();
    }
  });

  window.CloneUI = { renderLiveTable };
  document.addEventListener('DOMContentLoaded', () => {
    renderLiveTable().catch(console.error);
  });
  if (document.readyState !== 'loading') {
    renderLiveTable().catch(console.error);
  }
})();
