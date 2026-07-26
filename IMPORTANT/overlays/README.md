# Overlays

Your long-term project code lives here (under `IMPORTANT/`).

**Start:** `../START-HERE.md` · **Agents:** `../AGENTS.md`

## Layout

```
IMPORTANT/overlays/
  bg/        # background overlays + bootstrap
  content/   # page scripts / styles
  popup/     # popup / UI add-ons
  shared/    # constants
```

## Rules

1. New features → new files under `IMPORTANT/overlays/`
2. Wire through `manifest.json` or `IMPORTANT/overlays/bg/bootstrap.js`
3. Never edit hashed vendor JS outside `IMPORTANT/`
4. On vendor update: run `IMPORTANT/UPDATE-FROM-VENDOR.bat` on the new unpack (keeps overlays, re-wires hooks)

## Current overlays

| File | Role |
|------|------|
| `bg/ungate.js` | membership / credits unlock |
| `bg/openai-title.js` | Opti titles via user's OpenAI key (o3-mini) |
| `content/ungate.js` | UI unlock on pages + popup |
| `content/opti-title.js` | intercepts their title Cloud Run → local OpenAI |
| `popup/openai-key.js` + `.css` | paste OpenAI key + toast in popup |
| `popup/paste-toast.js` + `.css` | Ctrl+V / paste → read clipboard → confirm toast on Bulk List + Competitor Research |
| `popup/competitor-dashboard.js` + `.css` | Competitor Research “More Options” seller dashboard (filter/sort/star/export/grid) |
| `popup/popup-simplify.js` + `.css` | Popup slim front: Bulk Lister + OpenAI key + Price Tracker; rest under Options |
| `content/bulk-poster.js` + `.css` | DropSync styling on Bulk Poster Settings (`49181d16/bulk_post_settings.html`) |
| `content/product-hunter.js` + `.css` | DropSync styling on Product Hunter (`cd534a47/product_finder.html`) — nest/compartment only |
| `content/chatgpt-autofill.js` | ChatGPT `?dsq=` auto-type + submit (Product Hunter pro tip) |
| `content/price-tracker.js` + `.css` | DropSync styling on Price Tracker (`ec43f041/index.html`) — visual shell only |
| `competitor-cloner/` | Competitor Cloner app, background logic, and eBay scan/draft helpers |

**Minimal vendor hooks (documented):** `8ec266af/popup.html` and `ca7b33e7/index.html` link paste-toast (+ openai-key / popup-simplify on popup; + competitor-dashboard on Competitor Research); `49181d16/bulk_post_settings.html` links bulk-poster + paste-toast; `cd534a47/product_finder.html` links product-hunter; `ec43f041/index.html` links price-tracker; `manifest.json` lists content overlays (ungate, opti-title, chatgpt-autofill, Competitor Cloner eBay helpers). `popup-simplify.js` injects the Competitor Cloner card, and `bg/bootstrap.js` loads its background module. Run `IMPORTANT/wire-competitor-cloner.ps1` to restore current-manifest wiring if needed.

**Local previews:** `IMPORTANT/overlays/content/bulk-poster-preview.html` · `price-tracker-preview.html`

## Reload

`chrome://extensions` → Reload → refresh related tabs
