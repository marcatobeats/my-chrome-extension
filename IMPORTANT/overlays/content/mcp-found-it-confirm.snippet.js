/**
 * MCP "Found it" confirm — injected by the agent (or paste in Console).
 * Looks for your Shift+A Ctrl+Click pins and draws a FOUND IT outline.
 * Safe: does not click.
 */
(() => {
  const OLD = document.getElementById('__mcp_found_it');
  if (OLD) OLD.remove();

  const pinned = [...document.querySelectorAll('[data-mcp-user-pin]')];
  if (!pinned.length) {
    console.warn('[Found it] No pins — Shift+A, then Ctrl+Click something first');
    return { ok: false, reason: 'no pins' };
  }

  const el = pinned[pinned.length - 1];
  const n = el.getAttribute('data-mcp-pin-n') || '?';
  el.scrollIntoView({ block: 'center', inline: 'nearest' });

  const r = el.getBoundingClientRect();
  const pad = 6;
  const box = document.createElement('div');
  box.id = '__mcp_found_it';
  Object.assign(box.style, {
    position: 'fixed',
    left: Math.max(0, r.left - pad) + 'px',
    top: Math.max(0, r.top - pad) + 'px',
    width: r.width + pad * 2 + 'px',
    height: r.height + pad * 2 + 'px',
    border: '3px solid #00c853',
    borderRadius: '12px',
    boxShadow: '0 0 0 4px rgba(0,200,83,0.25), 0 8px 24px rgba(0,0,0,0.35)',
    pointerEvents: 'none',
    zIndex: '2147483647',
    boxSizing: 'border-box',
  });

  const tag = document.createElement('div');
  Object.assign(tag.style, {
    position: 'absolute',
    left: '0',
    top: '-30px',
    background: '#00c853',
    color: '#fff',
    font: '13px/1.2 system-ui,Segoe UI,sans-serif',
    fontWeight: '800',
    padding: '6px 10px',
    borderRadius: '8px',
    whiteSpace: 'nowrap',
    boxShadow: '0 2px 8px rgba(0,0,0,0.25)',
  });
  tag.textContent = 'FOUND IT · PIN #' + n;
  box.appendChild(tag);
  document.documentElement.appendChild(box);

  const sync = () => {
    const rr = el.getBoundingClientRect();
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
  }, 25000);

  const text = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  console.log('[Found it] PIN #' + n, text);
  return {
    ok: true,
    pin: n,
    tag: el.tagName.toLowerCase(),
    text,
    aria: el.getAttribute('aria-label'),
  };
})();
