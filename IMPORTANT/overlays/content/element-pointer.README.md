# Element Pointer (MCP whiteboard stick)

Toggleable highlight tool so you can point at UI for the Cursor agent **without** accidentally clicking buttons.

## The handshake (use this)

**You**
1. Reload extension + refresh the page (once after code changes)
2. **Shift + A** → toast: POINTER ON
3. **Ctrl + Click** the thing you mean (pink PIN #1)
4. In chat say: **`confirm pin`** (or `guess my pin` / `found it`)

**Agent**
1. Finds your real focused tab (not a stale MCP tab)
2. **Brings that tab forward**
3. Draws a green **FOUND IT · PIN #N** outline on your pin
4. Replies in chat: **Found it — …** (what you pointed at)

Then you can see both sides: your pink pin + my green confirm.

## Controls

| Key | Action |
|-----|--------|
| **Shift + A** | Toggle pointer on/off (toast bottom-left) |
| **Ctrl + Click** | Pin (blocks real click) |
| **Esc** | Clear pins; again turns pointer off |

(Shift+A is ignored while typing in a text box.)

The green **SKU Found** bar is a different widget — not the pointer.

## If broken

- `IMPORTANT/overlays/content/element-pointer.js` — your laser
- `IMPORTANT/overlays/content/mcp-found-it-confirm.snippet.js` — agent confirm outline
- Wired in `manifest.json` as an `<all_urls>` content script
