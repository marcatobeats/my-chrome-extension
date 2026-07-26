# How to add a change (beginner checklist)

**Front door:** `IMPORTANT/START-HERE.md`

## Before you start

- [ ] Zip the whole project folder (your undo button)
- [ ] One sentence: what am I changing?

## Where does it go?

| Change type | Put file in | Example name |
|---|---|---|
| Popup look / colors / hide login | `IMPORTANT/overlays/popup/` | `popup-tweaks.css` |
| Buttons on Amazon/eBay pages | `IMPORTANT/overlays/content/` | `bigger-import-button.css` |
| Background / membership logic | `IMPORTANT/overlays/bg/` | `ungate.js` |
| Shared settings | `IMPORTANT/overlays/shared/` | `constants.js` |

## Steps

1. Create a **new** clearly named file under `IMPORTANT/overlays/`
2. Wire it only if needed:
   - Content/CSS → `manifest.json` content_scripts
   - Background → `IMPORTANT/overlays/bg/bootstrap.js` + manifest service_worker
   - Popup → `<script>` / `<link>` pointing at `../IMPORTANT/overlays/...`
3. Reload extension / refresh page
4. Test one thing
5. If broken → restore zip (don’t “fix” vendor files)

## Never

- Edit hashed files like `a1b2c3d4.js`
- Delete vendor folders that “look unused”
- Put project files outside `IMPORTANT/`
