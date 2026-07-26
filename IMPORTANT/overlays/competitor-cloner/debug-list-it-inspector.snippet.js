/**
 * Chrome Snippet: MCP / debug highlight for eBay "List it"
 *
 * How to use (once):
 * 1. Open the eBay draft listing page (Complete your listing)
 * 2. DevTools (F12) → Sources → Snippets → New snippet
 * 3. Paste this file → Run (Ctrl+Enter)
 *
 * Or paste the whole IIFE into the Console and press Enter.
 *
 * Shows a pink outline + "MCP FOUND · List it" tag for ~20 seconds.
 * Does not click. Safe. Temporary DOM only.
 */
(() => {
  const OLD = document.getElementById('__mcp_list_it_inspector');
  if (OLD) OLD.remove();

  const btn =
    document.querySelector('button[_track*="listItCallToAction"]') ||
    [...document.querySelectorAll('button')].find(
      (b) => (b.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase() === 'list it'
    );

  if (!btn) {
    console.warn('[List it inspector] Button not found');
    return { ok: false, reason: 'List it button not found' };
  }

  btn.scrollIntoView({ block: 'center', inline: 'nearest' });

  const r = btn.getBoundingClientRect();
  const pad = 6;

  const box = document.createElement('div');
  box.id = '__mcp_list_it_inspector';
  box.setAttribute('data-mcp-only', '1');
  Object.assign(box.style, {
    position: 'fixed',
    left: Math.max(0, r.left - pad) + 'px',
    top: Math.max(0, r.top - pad) + 'px',
    width: r.width + pad * 2 + 'px',
    height: r.height + pad * 2 + 'px',
    border: '3px solid #ff2d55',
    borderRadius: '14px',
    boxShadow: '0 0 0 3px rgba(255,45,85,0.25), 0 8px 24px rgba(0,0,0,0.35)',
    pointerEvents: 'none',
    zIndex: '2147483647',
    boxSizing: 'border-box',
  });

  const tag = document.createElement('div');
  Object.assign(tag.style, {
    position: 'absolute',
    left: '0',
    top: '-28px',
    background: '#ff2d55',
    color: '#fff',
    font: '12px/1.2 system-ui,Segoe UI,sans-serif',
    fontWeight: '700',
    padding: '5px 8px',
    borderRadius: '6px',
    whiteSpace: 'nowrap',
    boxShadow: '0 2px 8px rgba(0,0,0,0.25)',
  });
  tag.textContent = 'MCP FOUND · List it';
  box.appendChild(tag);
  document.documentElement.appendChild(box);

  const sync = () => {
    const rr = btn.getBoundingClientRect();
    box.style.left = Math.max(0, rr.left - pad) + 'px';
    box.style.top = Math.max(0, rr.top - pad) + 'px';
    box.style.width = rr.width + pad * 2 + 'px';
    box.style.height = rr.height + pad * 2 + 'px';
  };
  window.addEventListener('scroll', sync, true);
  window.addEventListener('resize', sync);

  setTimeout(() => {
    box.remove();
    window.removeEventListener('scroll', sync, true);
    window.removeEventListener('resize', sync);
  }, 20000);

  console.log('[List it inspector] Found', {
    track: btn.getAttribute('_track'),
    ariaLabel: btn.getAttribute('aria-label'),
    className: btn.className,
  });

  return { ok: true };
})();
