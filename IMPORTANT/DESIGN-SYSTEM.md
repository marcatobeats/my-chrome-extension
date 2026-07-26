# DropSync Design System (Extension)

> Use this when building **new** popup, content, or overlay UI under `IMPORTANT/overlays/`.  
> Do not invent new colors or fonts — extend from the tokens below (aligned with the DropSync landing site).

---

## Brand

| | |
|---|---|
| **Product** | DropSync |
| **Tagline** | Turn Everyday Amazon Products into eBay Profits. |
| **Tone** | Bold, plain-spoken, beginner-friendly — no jargon |
| **Audience** | Side-hustle beginners, non-technical adults |

---

## Setup (every new overlay CSS file)

At the top of your CSS:

```css
@import url("../shared/tokens.css");
/* or: @import url("../../shared/tokens.css"); from nested folders */
```

Use `var(--ds-…)` tokens on overlay roots. Example:

```css
#overlay-my-panel {
  font-family: var(--ds-font-sans);
  color: var(--ds-fg);
  background: var(--ds-bg);
}
```

---

## Typography

| Role | Value |
|---|---|
| **UI font** | Plus Jakarta Sans (`var(--ds-font-sans)`) |
| **Code / API keys** | JetBrains Mono (`var(--ds-font-mono)`) |

**Extension scale** (popup is narrow — stay smaller than the marketing site):

| Size | Use |
|---|---|
| `13px` / `font-weight: 600` | Primary button label |
| `13px` / `700` | Panel headings |
| `12px` / `400–500` | Body, inputs, table cells |
| `11px` | Hints, status, captions |
| `10px` | Micro labels, pager |

Headings: `letter-spacing: -0.02em` to `-0.03em`.  
Body: `line-height: 1.35`–`1.4`.

---

## Colors

All defined in `overlays/shared/tokens.css`.

| Token | Hex | Use |
|---|---|---|
| `--ds-bg` | `#fcfcfd` | Page / panel background |
| `--ds-fg` | `#09090b` | Primary text |
| `--ds-border` | `#e4e4e7` | Dividers, outlines |
| `--ds-muted` | `#f4f4f5` | Secondary button / section bg |
| `--ds-muted-fg` | `#71717a` | Captions, placeholders |
| `--ds-primary` | `#0e7cf2` | Brand blue — CTAs, links, focus |
| `--ds-primary-fg` | `#ffffff` | Text on primary |
| `--ds-success` | `#10b981` | Profit, checkmarks, OK toasts |
| `--ds-success-fg` | `#ffffff` | Text on success bg |
| `--ds-destructive` | `#ef4444` | Errors |
| `--ds-accent` | `#18181b` | Dark panels, toast bg |
| `--ds-accent-fg` | `#ffffff` | Text on accent |
| `--ds-card` | `#ffffff` | Card surfaces |

**Semantic helpers** (also in `tokens.css`): `--ds-primary-10`, `--ds-success-10`, `--ds-focus-ring`.

**Dark tool surfaces** (e.g. Competitor Research modal): use `--ds-dark-*` tokens, not one-off grays.

---

## Radius & spacing

| Token | Value | Use |
|---|---|---|
| `--ds-radius-sm` | `8px` | Chips, tight controls |
| `--ds-radius` | `12px` | Cards, inputs |
| `--ds-radius-lg` | `16px` | Large cards |
| `--ds-radius-pill` | `9999px` | Primary CTAs, badges |

Popup spacing: outer margin `8px`, section gap `8px`, panel padding `12px`.

---

## Components (copy-paste patterns)

### Primary button (pill CTA)

```css
.overlay-btn-primary {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 36px;
  padding: 0 16px;
  border: none;
  border-radius: var(--ds-radius-pill);
  background: var(--ds-primary);
  color: var(--ds-primary-fg);
  font-family: var(--ds-font-sans);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.overlay-btn-primary:hover {
  filter: brightness(0.95);
}
.overlay-btn-primary:focus-visible {
  outline: 2px solid var(--ds-focus-ring);
  outline-offset: 2px;
}
```

### Secondary button

```css
.overlay-btn-secondary {
  height: 36px;
  padding: 0 16px;
  border: 1px solid var(--ds-border);
  border-radius: var(--ds-radius-pill);
  background: var(--ds-muted);
  color: var(--ds-fg);
  font-size: 13px;
  font-weight: 600;
}
```

### Success / “Try for $1” style

```css
.overlay-btn-success {
  background: var(--ds-success-10);
  color: var(--ds-success);
  border: 1px solid color-mix(in srgb, var(--ds-success) 25%, transparent);
  border-radius: var(--ds-radius-pill);
}
```

### Badge / pill label

```css
.overlay-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--ds-primary);
  background: var(--ds-primary-10);
  border: 1px solid color-mix(in srgb, var(--ds-primary) 20%, transparent);
  border-radius: var(--ds-radius-pill);
}
```

### Input

```css
.overlay-input {
  padding: 7px 10px;
  border: 1px solid var(--ds-border);
  border-radius: var(--ds-radius-sm);
  background: var(--ds-card);
  font-family: var(--ds-font-sans);
  font-size: 12px;
  color: var(--ds-fg);
}
.overlay-input:focus {
  outline: 2px solid var(--ds-focus-ring);
  outline-offset: 1px;
  border-color: var(--ds-primary);
}
.overlay-input.mono {
  font-family: var(--ds-font-mono);
}
```

### Toast

```css
.overlay-toast {
  position: fixed;
  left: 50%;
  top: 12px;
  transform: translateX(-50%);
  padding: 10px 14px;
  font-family: var(--ds-font-sans);
  font-size: 12px;
  border-radius: var(--ds-radius);
  box-shadow: var(--ds-shadow-lg);
}
.overlay-toast.is-ok {
  background: color-mix(in srgb, var(--ds-success) 15%, var(--ds-accent));
  color: var(--ds-accent-fg);
  border-left: 4px solid var(--ds-success);
}
.overlay-toast.is-error {
  background: color-mix(in srgb, var(--ds-destructive) 20%, var(--ds-accent));
  border-left: 4px solid var(--ds-destructive);
}
.overlay-toast.is-info {
  background: var(--ds-accent);
  color: var(--ds-accent-fg);
  border-left: 4px solid var(--ds-primary);
}
```

---

## Icons

Use inline SVG (stroke icons, Lucide-style): `stroke-width: 1.6`, `stroke-linecap: round`.  
Sizes: `12px` inline, `14px` buttons, `16px` card icons.

---

## Do / Don't

**Do**
- Import `shared/tokens.css` in new overlay stylesheets
- Use `--ds-primary` for brand actions, `--ds-success` for positive states
- Use pill buttons (`--ds-radius-pill`) for main CTAs
- Scope all rules under your overlay root id (e.g. `#overlay-my-panel …`)

**Don't**
- Don't use Inter or Segoe UI in **new** UI — Plus Jakarta Sans is the brand font
- Don't hardcode hex colors except inside `tokens.css`
- Don't match the full marketing-site scale (`text-6xl`, cinematic sections) inside the extension popup
- Don't edit vendor CSS/HTML for styling — overlays only

---

## Migrating older overlays

Existing files (`popup-simplify.css`, `openai-key.css`, etc.) predate this system. When you touch them, swap hardcoded colors/fonts for `--ds-*` tokens incrementally — no big-bang rewrite required.
