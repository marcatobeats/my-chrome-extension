# AGENTS.md — READ IMPORTANT/ FIRST

**→ Open [`IMPORTANT/START-HERE.md`](IMPORTANT/START-HERE.md)**

That folder holds **all** project docs and **all** our code (`IMPORTANT/overlays/`).

| Layer | Rule |
|-------|------|
| Outside `IMPORTANT/` (vendor / hashed files) | **NEVER EDIT** |
| Inside `IMPORTANT/` | **Only place for our changes** |

Full rules: [`IMPORTANT/AGENTS.md`](IMPORTANT/AGENTS.md)

Cursor also loads [`.cursor/rules/vendor-black-box.mdc`](.cursor/rules/vendor-black-box.mdc) on every chat (required location — do not move that file; it points here).

## Quick Commands
- `@save [message]`: Instantly stages, commits all working changes as a Git save point, and pushes to GitHub.
- `@restore [target]`: Instantly discards uncommitted changes and resets the workspace to the latest Git save point (or specified commit).



