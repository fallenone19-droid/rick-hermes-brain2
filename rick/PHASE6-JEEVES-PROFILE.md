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

## Local model (Professor Jeeves / Hermes `jeeves` profile)

Hermes Agent requires **≥ 64,000** context. Stock `qwen2.5-coder:7b` often reports **32,768** and will fail init.

### Fix — Ollama Modelfile with 64K ctx (keep the 7b weights)

PowerShell:

```powershell
@"
FROM qwen2.5-coder:7b
PARAMETER num_ctx 65536
"@ | Set-Content -Encoding ascii "$env:TEMP\Modelfile.jeeves64k"

ollama create jeeves-coder-64k -f "$env:TEMP\Modelfile.jeeves64k"
ollama list
```

Point Hermes at the new tag (custom endpoint still `http://127.0.0.1:11434/v1`):

```powershell
hermes -p jeeves model
# custom endpoint → model name: jeeves-coder-64k
```

If Hermes still asks / config needs an explicit override, edit:

```powershell
notepad "$env:LOCALAPPDATA\hermes\profiles\jeeves\config.yaml"
```

Ensure something like:

```yaml
model:
  default: jeeves-coder-64k
  context_length: 65536
  base_url: http://127.0.0.1:11434/v1
```

Then:

```powershell
hermes -p jeeves chat
```

**Note:** Stretching a 32K-trained model to 64K can be a bit softer on long threads — fine for local valet use. Alternate: pull a native long-context local model (≥64K) later if quality dips.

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
