# Opti-List title AI — exact stack (decoded from extension)

## Short answer

| Piece | Value |
|--------|--------|
| **Primary title model** | `o3-mini-2025-01-31` |
| **Prompt config** | `afac9a16/f837e4ce.json` → function `construct_optimized_product_title` |
| **Input** | Amazon **title** (+ description when available) as `Unfiltered Title` |
| **Their backend (credit-gated)** | `https://suggestoptimizedtitles-djybcnnsgq-uc.a.run.app` |
| **Alt AI proxy also in tree** | `https://openai-function-call-djybcnnsgq-uc.a.run.app` |
| **Firebase structured helper** | `https://us-central1-ecomsniper-cb046.cloudfunctions.net/structured_output` |

That is why Opti-List “does nothing” or just ships the **raw Amazon title**: your local credit/membership ungate unlocks UI checks, but **title generation still calls their Cloud Run**. Fake UID / zero server credits → AI fails → falls back to Amazon title.

## Prompt file they load for Opti titles

Copied here:

- `opti-list-system-schema.json` ← `afac9a16/f837e4ce.json`
  - `"model": "o3-mini-2025-01-31"`
  - system message + function schema
  - `user_input`: `Unfiltered Title: {{Unfiltered Title}}` + `Description: {{Description}}`

Also present (few-shot tutorial, related):

- `opti-list-fewshot-tutorial.txt` ← `3f30f3a7/024619da.txt`

## Related models in the same extension (not the Opti construct schema)

| Model | Where |
|--------|--------|
| `o3-mini-2025-01-31` | Opti optimized title (`f837e4ce.json`) |
| `gpt-4o-mini` | other helpers (keywords, specifics, description JSONs in `afac9a16/`) |
| `gpt-4.1-nano` | referenced in Amazon DP Opti UI script (`7f20dda2.js`) — secondary/title variant path |
| `text-davinci-003` | **legacy** `getAiGeneratedTitle` → `api.openai.com/v1/completions` (old) |
| `gemini-2.5-flash` | image / Gemini helpers (options page / bg), not the Opti title schema |

## Why click feels dead / “just uses Amazon title”

1. Bulk / Opti button checks **real credits** on `expressapp-…/single-ooo-user/{uid}`.
2. Title AI hits **`suggestoptimizedtitles-…`** (needs their backend + credits).
3. On failure you get messages like `ERROR! No free credits left!` / `Title generation error` (often easy to miss), and listing continues with stock Amazon title — which matches what you’re seeing.

## Local replication (built)

Overlays now do this for you:

1. Paste OpenAI key in the **extension popup** → Save / Enter → toast
2. Key stored as `_overlay_openai_api_key` in `chrome.storage.local`
3. On Amazon DP, `opti-title.js` intercepts their title Cloud Run calls
4. `openai-title.js` runs `o3-mini` + `f837e4ce` schema with your key

See `IMPORTANT/overlays/popup/openai-key.js` and `IMPORTANT/overlays/bg/openai-title.js`.

## Source files (vendor — do not edit)

- Amazon DP Opti UI + title logic: `7f20dda2.js`
- Prompt: `afac9a16/f837e4ce.json`
- Bulk poster button: `49181d16/bulk_post_settings.html` (`#list-btn` = Opti-List)
