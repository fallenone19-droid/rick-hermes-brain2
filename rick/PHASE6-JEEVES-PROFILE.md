# Phase 6 — Hermes profile for Jeeves (local twin)

Rick stays on the **default** Hermes home (`%LOCALAPPDATA%\hermes`) + Discord.  
Jeeves gets a **dedicated profile** so sessions/memory/gateway don’t collide.

## Why not `--clone`

Do **not** clone Rick’s full profile into Jeeves.

- Would copy Discord bot token → two gateways fighting one bot  
- Casual clone is against agent-lab rules  
- We already sync the *shared brain* on purpose via `sync-jeeves.ps1`

## Step 1 — create empty profile

PowerShell:

```powershell
hermes profile create jeeves --description "Local valet twin of Rick — same mission, Jeeves personality, local Ollama"
```

If it asks about alias, allowing `jeeves chat` is fine.

Verify:

```powershell
hermes profile list
dir "$env:LOCALAPPDATA\hermes\profiles\jeeves"
```

## Step 2 — overlay shared brain + Jeeves SOUL

```powershell
powershell -ExecutionPolicy Bypass -File "\\wsl$\Ubuntu\home\omni\rick-hermes-brain2\scripts\pull-sync.ps1"
```

(`pull-sync` already runs `sync-jeeves.ps1`.)

Confirm:

```powershell
Get-Content "$env:LOCALAPPDATA\hermes\profiles\jeeves\SOUL.md" -TotalCount 5
Test-Path "$env:LOCALAPPDATA\hermes\profiles\jeeves\CHARTER.md"
```

## Step 3 — Phase 7 preview: local brain

Jeeves should use **local Ollama**, not Rick’s cloud slot.

1. Install/run Ollama locally if needed: https://ollama.com/download  
2. Pull a tool-capable local model (example — pick what your machine can run):

```powershell
ollama pull qwen2.5:14b
```

3. Point the profile at local:

```powershell
hermes -p jeeves model
```

Choose **local Ollama** / `http://127.0.0.1:11434/v1` and your model.

Or in profile `.env` (Jeeves home only — do not paste keys into chat):

```text
OLLAMA_BASE_URL=http://127.0.0.1:11434/v1
```

(No cloud key required for pure local.)

## Step 4 — chat as Jeeves

```powershell
hermes -p jeeves chat
```

Ask: `Who are you?` → should be **Jeeves** (valet), same mission as Rick.  
Ask: `Do you share a vault with Rick?` → `Desktop\RickVault`, read-only.

## Discord

Keep **only Rick** on Discord for now. Jeeves = local CLI (and later his own bot if you want).

## Done when

- [ ] `hermes profile list` shows `jeeves`  
- [ ] SOUL starts with `# Jeeves`  
- [ ] Local model selected  
- [ ] `Who are you?` answers as Jeeves  
