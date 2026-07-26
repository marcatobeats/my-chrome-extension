# Listing Preflight

Intelligent readiness gate before **List it**. Reads the live eBay draft DOM — no “wait and hope.”

## What you see

Bottom-left toast stack while it runs:

1. Checking Title… → **Found · Title**
2. Photos, Price, Description, SKU, Condition, UPC, Page health, List it button  
3. Banner: **All checks passed** → then glow + click List it  

If anything fails → **Blocked · …** and it **will not** click List it.

## Files

| File | Role |
|------|------|
| `listing_preflight.js` | Checks + toasts |
| `draft_worker.js` | Calls preflight, then submit |
| `manifest.json` | Loads preflight before draft_worker |

## If broken

1. Reload extension + refresh the draft tab  
2. Console: look for `[Preflight]` / `[ClonePipeline] preflight`  
3. Fix lives in `listing_preflight.js` first  
