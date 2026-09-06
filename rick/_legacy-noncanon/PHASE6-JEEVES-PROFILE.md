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

## Local model (paused 2026-09-04)

**Skip for now.** Michael parks Hermes `jeeves` chat until a stronger local box.

- Current PC: `qwen2.5-coder:7b` is too slow + reports 32K (Hermes wants ≥64K)  
- Catch-up later on the new computer with a better/faster Qwen (native ≥64K context)  
- Shared brain sync (`pull-sync` / `sync-jeeves`) can keep running — SOUL/charter/skills stay warm  
- Do **not** nag to finish `hermes -p jeeves model` until Michael says the new machine is ready  

### When unpausing (new PC)

1. Install Ollama + pull a ≥64K local Qwen (or build `jeeves-coder-64k` Modelfile if needed)  
2. `hermes -p jeeves model` → custom `http://127.0.0.1:11434/v1` → that model  
3. `hermes -p jeeves chat` → `Who are you?` / vault read-only check  

Desktop “Jeeves” apps that are **not** `hermes -p jeeves` will not see the synced SOUL until pointed at `%LOCALAPPDATA%\hermes\profiles\jeeves`.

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
