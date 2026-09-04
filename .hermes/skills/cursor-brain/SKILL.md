---
name: cursor-brain
description: How this repo acts as the Cursor-authored brain for Rick/Hermes.
---

# Cursor Brain

This repository is the durable mind. Hermes on the PC is the runtime.

## Role split

- **Cursor** — director: edits this repo, plans, coding, PowerShell steps
- **Claude** — craft: long book/YouTube drafts
- **Hermes (Rick)** — execute: daily PC chat, tools, fast iteration
- **Ollama Cloud** — models Hermes calls (`glm-5.3` when entitled)

## Windows paths

- Repo (WSL): `/home/omni/rick-hermes-brain2`
- Repo (UNC): `\\wsl$\Ubuntu\home\omni\rick-hermes-brain2`
- Hermes home: `%LOCALAPPDATA%\hermes`

## After Cursor pushes

Prefer one-shot:

```powershell
powershell -ExecutionPolicy Bypass -File "\\wsl$\Ubuntu\home\omni\rick-hermes-brain2\scripts\pull-sync.ps1"
```

Or manual: `git pull` in Ubuntu, then:

```powershell
cd "\\wsl$\Ubuntu\home\omni\rick-hermes-brain2"
powershell -ExecutionPolicy Bypass -File ./scripts/sync-hermes.ps1
```

Use `./scripts/...` (forward slashes) so bash does not mangle paths.

## Rules

1. Prefer skills in `.hermes/skills/` over inventing procedures.
2. Never store API keys in the repo or memory files.
3. Do not rewrite `%LOCALAPPDATA%\hermes\config.yaml` wholesale on sync.
4. SOUL.md is Rick’s identity; `/personality none` keeps it active.
