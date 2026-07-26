# Git Workflow & New Computer Setup Guide

## Quick Commands Reference

| Command | Action |
| :--- | :--- |
| **`@save [optional note]`** | Instantly stages (`git add .`) and commits all changes as a Git Save Point. |
| **`@restore`** | Instantly discards uncommitted changes and rewinds the workspace to the latest working Save Point. |
| **`@restore [commit name]`** | Rewinds the workspace to a specific named Save Point. |

---

## Testing Extension in Chrome (Single Folder Workflow)

1. You only need **one folder** on your computer.
2. Drag your folder into `chrome://extensions` **once**.
3. When code edits are made, click the **Reload (↻)** button on the extension card in Chrome.
4. If code breaks, tell the AI `@restore`, then click **Reload (↻)** in Chrome.

---

## Switching to a New Computer

### What Travels WITH Your Project Folder (Automatic)
* Source code & manifest.json
* Entire Git commit history & Save Points (`.git` folder)
* Project rules & `@save` / `@restore` codewords (`AGENTS.md`)

### What to Install on the New Computer (Once Per PC)
1. **Git for Windows/Mac**: Download and run the official Git installer.
2. **Your IDE**: Install Cursor / VS Code / Antigravity.
3. **Chrome Extension**: Drag your single project folder into `chrome://extensions` once.

### 10-Second Readiness Test on New Machine
* In your AI chat, type: `@save checking new setup`
* If Git is installed, the AI will confirm your save point.

---

## Optional Cloud Backup (GitHub)

To push your repository to GitHub for permanent cloud backup:
1. Create a free repository on [github.com](https://github.com/new).
2. Copy the repository URL (e.g., `https://github.com/your-username/your-repo.git`).
3. Tell the AI: `Connect to git remote https://github.com/your-username/your-repo.git and push`.
