---
name: windows-ops
description: Pull the Rick brain from git and sync into Hermes on Michael's Windows PC.
---

# Windows ops

## Paths

- Repo WSL: `/home/omni/rick-hermes-brain2`
- Repo UNC: `\\wsl$\Ubuntu\home\omni\rick-hermes-brain2`
- Hermes home: `%LOCALAPPDATA%\hermes` (not `~\.hermes`)
- Kids media files: `rick/kids-media/` inside that repo
- Ignore stale `Desktop\rick-hermes-brain` bootstrap folder

## After Cursor updates the brain

Run in PowerShell (preferred one-shot):

```powershell
powershell -ExecutionPolicy Bypass -File "\\wsl$\Ubuntu\home\omni\rick-hermes-brain2\scripts\pull-sync.ps1"
```

That does: `git pull` in WSL → sync SOUL/skills → `rick-status`.

## Manual

```powershell
cd "\\wsl$\Ubuntu\home\omni\rick-hermes-brain2"
powershell -ExecutionPolicy Bypass -File ./scripts/sync-hermes.ps1
powershell -ExecutionPolicy Bypass -File ./scripts/rick-status.ps1
```

Use `./scripts/...` (forward slashes) in bash-like shells.

## If git pull complains about local changes

```bash
cd ~/rick-hermes-brain2
git checkout -- scripts/sync-hermes.ps1
git pull --ff-only
```

## Never

- Paste API keys into chat
- Rewrite the whole Hermes `config.yaml` on sync
- Point Hermes at `C:\Users\falle\.hermes`
