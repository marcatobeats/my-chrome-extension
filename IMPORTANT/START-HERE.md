# START HERE

**Open this folder any time you come back to the project.**

Everything *we* own for this extension lives under:

```
IMPORTANT/
```

Vendor / original extension files stay outside this folder. **Do not edit them.**

## What's in here

| Path | What it is |
|------|------------|
| `AGENTS.md` | Full rules for humans + AI |
| `vendor-black-box.mdc` | Copy of the never-touch-vendor rule (Cursor also loads a stub from `.cursor/rules/`) |
| `overlays/` | **All our code** (bg, content, popup, shared) |
| `overlays/HOW-TO-ADD-A-CHANGE.md` | Beginner checklist for new changes |
| `prompts/` | Opti-List prompts + local OpenAI wiring notes |

## The one rule

Only edit files inside `IMPORTANT/` (especially `IMPORTANT/overlays/`).

## Tiny stubs outside (required — don't delete)

Cursor/tools require these at fixed places. They just point here:

- `/AGENTS.md` → points to this folder
- `/.cursor/rules/vendor-black-box.mdc` → always-on rule pointing here

## Reload after code changes

`chrome://extensions` → Reload on EcomSniper → refresh Amazon/eBay tabs

**Agents:** verify changes with live Chrome DevTools MCP testing — see `.cursor/rules/live-pipeline-testing.mdc`. Do not guess scan / toast / Filter Titles pipelines.

## New EcomSniper version (44.5, etc.) — one click

1. Unzip their new build into its **own** folder (e.g. Desktop `\44.5`)
2. Double-click or drag that folder onto:
   `IMPORTANT/UPDATE-FROM-VENDOR.bat`
3. Load / reload that folder in Chrome

Keeps all overlays, rewires manifest + HTML hooks automatically.
