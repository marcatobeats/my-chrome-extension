/**
 * Element Pointer — whiteboard laser for MCP debugging
 *
 * OFF by default.
 * Toggle:  Shift + A  (ignored while typing in inputs)
 * Pin:     Ctrl + Click  (blocks the real click)
 * Clear:   Escape (clears pins; second Esc turns pointer off)
 *
 * Pins stay on the page so the Cursor agent can see them in the DOM.
 * Temporary debug aid only — not part of listing automation.
 */
(function () {
  if (window.__mcpElementPointer) return;
  window.__mcpElementPointer = true;

  const BADGE_ID = '__mcp_pointer_badge';
  const TOAST_ID = '__mcp_pointer_toast';
  const STYLE_ID = '__mcp_pointer_style';
  const PIN_ATTR = 'data-mcp-user-pin';

  let on = false;
  let pinCount = 0;
  let hoverEl = null;
  let toastTimer = null;
  const pins = []; // { el, box, n }

  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const s = document.createElement('style');
    s.id = STYLE_ID;
    s.textContent = `
      #${BADGE_ID}{
        position:fixed; z-index:2147483646; left:16px; bottom:72px;
        background:#111; color:#fff; font:12px/1.3 system-ui,Segoe UI,sans-serif;
        font-weight:700; padding:8px 10px; border-radius:10px;
        box-shadow:0 8px 24px rgba(0,0,0,.35); pointer-events:none;
        border:2px solid #ff2d55;
      }
      #${BADGE_ID}[data-on="0"]{ display:none; }
      #${TOAST_ID}{
        position:fixed; z-index:2147483647; left:16px; bottom:16px;
        transform:none;
        font:14px/1.3 system-ui,Segoe UI,sans-serif; font-weight:800;
        padding:12px 18px; border-radius:12px; pointer-events:none;
        box-shadow:0 12px 32px rgba(0,0,0,.4);
        opacity:0; transition:opacity .15s ease;
        letter-spacing:.02em;
        max-width:min(360px, calc(100vw - 32px));
      }
      #${TOAST_ID}[data-show="1"]{ opacity:1; }
      #${TOAST_ID}[data-state="on"]{
        background:#ff2d55; color:#fff; border:2px solid #fff;
      }
      #${TOAST_ID}[data-state="off"]{
        background:#111; color:#fff; border:2px solid #888;
      }
      .__mcp_ptr_hover{
        outline:2px dashed #ff2d55 !important;
        outline-offset:2px !important;
      }
      .__mcp_ptr_box{
        position:fixed; pointer-events:none; z-index:2147483645;
        border:3px solid #ff2d55; border-radius:10px;
        box-shadow:0 0 0 3px rgba(255,45,85,.22), 0 8px 20px rgba(0,0,0,.28);
        box-sizing:border-box;
      }
      .__mcp_ptr_tag{
        position:absolute; left:0; top:-26px; background:#ff2d55; color:#fff;
        font:11px/1.2 system-ui,Segoe UI,sans-serif; font-weight:700;
        padding:4px 7px; border-radius:6px; white-space:nowrap;
      }
    `;
    (document.head || document.documentElement).appendChild(s);
  }

  function badge() {
    let b = document.getElementById(BADGE_ID);
    if (!b) {
      b = document.createElement('div');
      b.id = BADGE_ID;
      (document.documentElement || document.body).appendChild(b);
    }
    b.dataset.on = on ? '1' : '0';
    b.textContent = on
      ? 'POINTER ON · Ctrl+Click to pin · Esc clears'
      : '';
    return b;
  }

  function showToast(isOn) {
    ensureStyle();
    let t = document.getElementById(TOAST_ID);
    if (!t) {
      t = document.createElement('div');
      t.id = TOAST_ID;
      (document.documentElement || document.body).appendChild(t);
    }
    t.dataset.state = isOn ? 'on' : 'off';
    t.textContent = isOn
      ? 'POINTER ON — Ctrl+Click to pin'
      : 'POINTER OFF';
    t.dataset.show = '1';
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      t.dataset.show = '0';
    }, 1600);
  }

  function typingInField() {
    const el = document.activeElement;
    if (!el) return false;
    const tag = (el.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
    if (el.isContentEditable) return true;
    return false;
  }

  function cssPath(el) {
    if (!el || el.nodeType !== 1) return '';
    if (el.id) return '#' + CSS.escape(el.id);
    const parts = [];
    let cur = el;
    for (let i = 0; cur && cur.nodeType === 1 && i < 5; i++) {
      let part = cur.tagName.toLowerCase();
      if (cur.classList && cur.classList.length) {
        part += '.' + [...cur.classList].slice(0, 2).map((c) => CSS.escape(c)).join('.');
      }
      parts.unshift(part);
      if (cur.id) {
        parts[0] = '#' + CSS.escape(cur.id);
        break;
      }
      cur = cur.parentElement;
    }
    return parts.join(' > ');
  }

  function describe(el) {
    const text = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    return {
      tag: el.tagName.toLowerCase(),
      id: el.id || null,
      className: typeof el.className === 'string' ? el.className : '',
      ariaLabel: el.getAttribute('aria-label'),
      track: el.getAttribute('_track'),
      name: el.getAttribute('name'),
      type: el.getAttribute('type'),
      text,
      selector: cssPath(el),
    };
  }

  function clearHover() {
    if (hoverEl) {
      hoverEl.classList.remove('__mcp_ptr_hover');
      hoverEl = null;
    }
  }

  function syncBox(box, el) {
    const r = el.getBoundingClientRect();
    const pad = 4;
    box.style.left = Math.max(0, r.left - pad) + 'px';
    box.style.top = Math.max(0, r.top - pad) + 'px';
    box.style.width = Math.max(0, r.width + pad * 2) + 'px';
    box.style.height = Math.max(0, r.height + pad * 2) + 'px';
  }

  function clearPins() {
    for (const p of pins) {
      try {
        p.el.removeAttribute(PIN_ATTR);
        p.el.removeAttribute('data-mcp-pin-n');
      } catch (_) {}
      try {
        p.box.remove();
      } catch (_) {}
    }
    pins.length = 0;
    pinCount = 0;
    window.__MCP_LAST_PIN__ = null;
    window.__MCP_PINS__ = [];
  }

  function pin(el) {
    if (!el || el.nodeType !== 1) return;
    if (el.id === BADGE_ID || el.closest && el.closest('#' + BADGE_ID)) return;
    if (el.classList && el.classList.contains('__mcp_ptr_box')) return;

    pinCount += 1;
    const n = pinCount;
    el.setAttribute(PIN_ATTR, '1');
    el.setAttribute('data-mcp-pin-n', String(n));

    const box = document.createElement('div');
    box.className = '__mcp_ptr_box';
    box.setAttribute('data-mcp-pin-box', String(n));
    const tag = document.createElement('div');
    tag.className = '__mcp_ptr_tag';
    tag.textContent = 'PIN #' + n;
    box.appendChild(tag);
    document.documentElement.appendChild(box);
    syncBox(box, el);

    const info = describe(el);
    info.pin = n;
    pins.push({ el, box, n, info });
    window.__MCP_LAST_PIN__ = info;
    window.__MCP_PINS__ = pins.map((p) => p.info);

    console.log('%c[Element Pointer] PIN #' + n, 'color:#ff2d55;font-weight:bold', info);
  }

  function onMove(ev) {
    if (!on) return;
    const el = ev.target;
    if (!el || el === hoverEl) return;
    if (el.id === BADGE_ID || (el.closest && el.closest('#' + BADGE_ID))) return;
    clearHover();
    if (el.nodeType === 1) {
      hoverEl = el;
      hoverEl.classList.add('__mcp_ptr_hover');
    }
  }

  function onClick(ev) {
    if (!on) return;
    if (!ev.ctrlKey) return; // only Ctrl+Click pins; normal clicks stay normal
    ev.preventDefault();
    ev.stopPropagation();
    ev.stopImmediatePropagation();
    const el = ev.target;
    if (el && el.nodeType === 1) pin(el);
  }

  function onKey(ev) {
    // Toggle: Shift+A (skip when typing in a field)
    if (
      ev.shiftKey &&
      !ev.ctrlKey &&
      !ev.altKey &&
      !ev.metaKey &&
      (ev.key === 'A' || ev.key === 'a') &&
      !typingInField()
    ) {
      ev.preventDefault();
      setOn(!on);
      return;
    }
    if (ev.key === 'Escape') {
      if (pins.length) {
        clearPins();
        showToast(on);
        console.log('[Element Pointer] pins cleared');
      } else if (on) {
        setOn(false);
      }
    }
  }

  function onScrollOrResize() {
    for (const p of pins) syncBox(p.box, p.el);
  }

  function setOn(next) {
    ensureStyle();
    on = !!next;
    clearHover();
    badge();
    showToast(on);
    document.documentElement.style.cursor = on ? 'crosshair' : '';
    console.log('[Element Pointer]', on ? 'ON — Ctrl+Click to pin' : 'OFF');
  }

  document.addEventListener('mousemove', onMove, true);
  document.addEventListener('click', onClick, true);
  document.addEventListener('keydown', onKey, true);
  window.addEventListener('scroll', onScrollOrResize, true);
  window.addEventListener('resize', onScrollOrResize);

  // Expose tiny API for MCP / console
  window.mcpPointer = {
    on: () => setOn(true),
    off: () => setOn(false),
    toggle: () => setOn(!on),
    clear: clearPins,
    pins: () => (window.__MCP_PINS__ || []).slice(),
    last: () => window.__MCP_LAST_PIN__ || null,
  };

  ensureStyle();
  badge();
  console.log('[Element Pointer] ready — Shift+A to toggle');
})();
