# AGENTS.md — read this first (full copy lives in IMPORTANT/)

**Priority: CRITICAL.**

## Black box vs our code

| Layer | Path | Rule |
|-------|------|------|
| **BLACK BOX (vendor)** | Everything **outside** `IMPORTANT/` (except tiny stubs `.cursor/` + root `AGENTS.md`) | **NEVER EDIT** |
| **OUR CODE** | `IMPORTANT/` only — especially `IMPORTANT/overlays/` | **All changes go here** |

Vendor files use hashed names (`7f20dda2.js`, `bg_0ea80ac9.js`, folders like `8ec266af/`). Opaque. Do not refactor, reformat, deobfuscate, or patch them for features.

## Where to work

```
IMPORTANT/
  START-HERE.md          ← human front door
  overlays/
    bg/                  background overlays + bootstrap
    content/             page scripts / styles
    popup/               popup add-ons
    shared/              constants
```

Wired today:

- Service worker: `IMPORTANT/overlays/bg/bootstrap.js` (`ungate.js`, `openai-title.js`)
- Content: `ungate.js`, `opti-title.js` (Amazon DP)
- Popup: `ungate.js`, `openai-key.js` / `openai-key.css`

## Visual / HTML changes

Prefer CSS/JS under `IMPORTANT/overlays/popup/` or `IMPORTANT/overlays/content/`.
Avoid rewriting vendor HTML unless the user explicitly asks for a **minimal** hook — document it in `IMPORTANT/overlays/README.md`.

## Before any edit

**Is this path inside `IMPORTANT/`?**

- Yes → proceed
- No → stop. Put it under `IMPORTANT/overlays/` instead.

## Do not

- Edit `bg_0ea80ac9.js` or other hashed vendor JS
- Delete “unused looking” vendor folders
- Scatter project logic outside `IMPORTANT/`

## Codewords / Quick Commands

- `@save` or `@save <message>`: When the user includes `@save` in their prompt, the AI agent MUST immediately stage all current changes (`git add .`) and create a Git save point commit describing the changes made or using the user's optional message.

