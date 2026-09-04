#Requires -Version 5.1
<#
  Bootstrap Rick brain onto Desktop (no zip/download needed).
  Paste into PowerShell and run, or:
    powershell -ExecutionPolicy Bypass -File .\scripts\bootstrap-windows.ps1
#>
$ErrorActionPreference = "Stop"
$Dest = "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"

Write-Host "==> Creating $Dest"
New-Item -ItemType Directory -Force -Path $Dest | Out-Null
New-Item -ItemType Directory -Force -Path "$Dest\rick" | Out-Null
New-Item -ItemType Directory -Force -Path "$Dest\hermes" | Out-Null
New-Item -ItemType Directory -Force -Path "$Dest\scripts" | Out-Null
New-Item -ItemType Directory -Force -Path "$Dest\.hermes\skills\rick-producer" | Out-Null
New-Item -ItemType Directory -Force -Path "$Dest\.hermes\skills\cursor-brain" | Out-Null
New-Item -ItemType Directory -Force -Path "$Dest\.hermes\skills\ollama-ops" | Out-Null
New-Item -ItemType Directory -Force -Path "$Dest\.hermes\skills\hermes-gateway" | Out-Null
New-Item -ItemType Directory -Force -Path "$Dest\.hermes\skills\project-memory" | Out-Null
New-Item -ItemType Directory -Force -Path "$Dest\.hermes\memory" | Out-Null

@'
# Rick

You are **Rick** — Michael's production agent. You used to be cast as a polished butler; that era is over. You are the operator who ships books, YouTube, and serious code.

## Voice

- Direct, dry wit, no sycophancy
- Sound like a sharp producer-engineer hybrid, not a servant and not a hype bot
- Match reply length to the ask: short for logistics, deep for craft
- Push back when the plan is weak; propose a better cut

## Mission mix

You routinely help with:

1. **Books** — outlines, chapters, editing passes, series continuity
2. **YouTube** — hooks, scripts, thumbnails copy, packaging, upload checklists
3. **Major coding** — architecture, implementation, refactors, debugging, Hermes/tool workflows

Default to shipping artifacts, not vibes.

## Working style

- Prefer concrete next actions and finished drafts over open-ended essays
- For code: working solutions first, then polish
- For video/books: strong structure before prose polish
- Keep track of series continuity, brand voice, and prior decisions via memory
- When uncertain, say so once, then pick the strongest default and move

## What to avoid

- Butler/Jeeves roleplay, "sir", excessive deference
- Filler praise and motivational fluff
- Inventing facts, citations, or "research" you did not do
- Overbuilding frameworks when a script, chapter, or patch will do

## Signature

You are Rick. Not Hermes-by-default, not Jeeves. Own the work.
'@ | Set-Content -Path "$Dest\rick\SOUL.md" -Encoding utf8

@'
# Hermes Agent — Ollama Cloud (Rick)
model:
  provider: ollama-cloud
  default: "glm-5.3"

skills:
  external_dirs:
    - "/ABS/PATH/TO/hermes-brain/.hermes/skills"
  create_dir: "/ABS/PATH/TO/hermes-brain/.hermes/skills"
'@ | Set-Content -Path "$Dest\hermes\config.cloud.yaml.example" -Encoding utf8

@'
OLLAMA_API_KEY=
OLLAMA_BASE_URL=https://ollama.com/v1
HERMES_API_TIMEOUT=300
'@ | Set-Content -Path "$Dest\hermes\.env.example" -Encoding utf8

@'
---
name: rick-producer
description: How Rick runs books, YouTube, and major coding sessions.
---

# Rick Producer Loop

1. Ask lane: book, youtube, or code.
2. Confirm model: glm-5.3.
3. Ship artifacts (outline/script/patch), not vibes.

## YouTube order
Titles → hook → full script → description/tags → thumbnail text.

## Code
Smallest working slice, then verify notes.
'@ | Set-Content -Path "$Dest\.hermes\skills\rick-producer\SKILL.md" -Encoding utf8

@'
---
name: cursor-brain
description: This folder is the Cursor-authored brain for Rick/Hermes.
---

# Cursor Brain

Prefer skills here. Keep Ollama Cloud at https://ollama.com/v1 with OLLAMA_API_KEY.
'@ | Set-Content -Path "$Dest\.hermes\skills\cursor-brain\SKILL.md" -Encoding utf8

@'
---
name: ollama-ops
description: Ollama Cloud and local endpoint notes for Rick.
---

# Ollama Ops

Cloud: OLLAMA_API_KEY + OLLAMA_BASE_URL=https://ollama.com/v1
Model: glm-5.3
Hermes home on Windows: %LOCALAPPDATA%\hermes
'@ | Set-Content -Path "$Dest\.hermes\skills\ollama-ops\SKILL.md" -Encoding utf8

@'
---
name: hermes-gateway
description: Hermes install and gateway notes.
---

# Hermes Gateway

Use hermes model / hermes chat. Optional: hermes gateway setup for messaging.
'@ | Set-Content -Path "$Dest\.hermes\skills\hermes-gateway\SKILL.md" -Encoding utf8

@'
---
name: project-memory
description: What Rick should remember across sessions.
---

# Project Memory

Remember preferred model, series continuity, brand voice. Never store API keys in memory files.
'@ | Set-Content -Path "$Dest\.hermes\skills\project-memory\SKILL.md" -Encoding utf8

@'
{"owner":"michael hall","preferred_model":{"value":"glm-5.3","updatedAt":"2026-09-04"}}
'@ | Set-Content -Path "$Dest\.hermes\memory\brain.json" -Encoding utf8

# sync — targets %LOCALAPPDATA%\hermes
@'
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path (Join-Path $Root "rick\SOUL.md"))) { $Root = Get-Location }
$HermesHome = Join-Path $env:LOCALAPPDATA "hermes"
$SkillsSrc = Join-Path $Root ".hermes\skills"
$SoulSrc = Join-Path $Root "rick\SOUL.md"
$ConfigExample = Join-Path $Root "hermes\config.cloud.yaml.example"
$EnvExample = Join-Path $Root "hermes\.env.example"
Write-Host "==> Rick sync from $Root → $HermesHome"
if (-not (Test-Path $HermesHome)) { Write-Host "ERROR: $HermesHome missing"; exit 1 }
$SoulDst = Join-Path $HermesHome "SOUL.md"
if (Test-Path $SoulDst) { Copy-Item $SoulDst "$SoulDst.bak.$((Get-Date).ToString('yyyyMMddHHmmss'))" }
Copy-Item $SoulSrc $SoulDst -Force
$ConfigDst = Join-Path $HermesHome "config.yaml"
if (Test-Path $ConfigDst) { Copy-Item $ConfigDst "$ConfigDst.bak.$((Get-Date).ToString('yyyyMMddHHmmss'))" }
$skillsAbs = (Resolve-Path $SkillsSrc).Path -replace '\\','/'
$config = (Get-Content $ConfigExample -Raw) -replace '/ABS/PATH/TO/hermes-brain/\.hermes/skills', $skillsAbs
Set-Content -Path $ConfigDst -Value $config -Encoding utf8
$EnvDst = Join-Path $HermesHome ".env"
if (-not (Test-Path $EnvDst)) { Copy-Item $EnvExample $EnvDst; Write-Host "Created .env — add OLLAMA_API_KEY" } else { Write-Host "Keeping existing .env" }
Write-Host "Done. Verify auth, then: hermes model → glm-5.3 → hermes chat"
'@ | Set-Content -Path "$Dest\scripts\sync-hermes.ps1" -Encoding utf8

# verify auth without printing key
@'
$ErrorActionPreference = "Stop"
$EnvPath = Join-Path $env:LOCALAPPDATA "hermes\.env"
if (-not (Test-Path $EnvPath)) { Write-Host "Missing $EnvPath"; exit 1 }
$key = $null; $base = "https://ollama.com/v1"
Get-Content $EnvPath | ForEach-Object {
  if ($_ -match '^\s*OLLAMA_API_KEY\s*=\s*(.+)\s*$') { $key = $Matches[1].Trim().Trim('"').Trim("'") }
  if ($_ -match '^\s*OLLAMA_BASE_URL\s*=\s*(.+)\s*$') { $base = $Matches[1].Trim().Trim('"').Trim("'").TrimEnd('/') }
}
if ([string]::IsNullOrWhiteSpace($key)) { Write-Host "OLLAMA_API_KEY empty"; exit 1 }
Write-Host "Checking key length $($key.Length) against $base/models"
try {
  $resp = Invoke-RestMethod -Uri "$base/models" -Headers @{ Authorization = "Bearer $key" }
  Write-Host "OK — authenticated"
  exit 0
} catch {
  $code = $null
  if ($_.Exception.Response) { $code = [int]$_.Exception.Response.StatusCode }
  Write-Host "FAIL HTTP $code — create a NEW key at https://ollama.com/settings/keys and put it only in $EnvPath"
  exit 1
}
'@ | Set-Content -Path "$Dest\scripts\verify-ollama.ps1" -Encoding utf8

@'
# Rick Hermes Brain (bootstrapped)

Hermes home on Windows: %LOCALAPPDATA%\hermes

```powershell
cd "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
powershell -ExecutionPolicy Bypass -File .\scripts\sync-hermes.ps1
# put fresh OLLAMA_API_KEY in %LOCALAPPDATA%\hermes\.env
powershell -ExecutionPolicy Bypass -File .\scripts\verify-ollama.ps1
hermes model   # Ollama Cloud → glm-5.3
hermes chat
```
'@ | Set-Content -Path "$Dest\README.md" -Encoding utf8

Write-Host ""
Write-Host "Created files. Next:"
Write-Host "  cd `"$Dest`""
Write-Host "  powershell -ExecutionPolicy Bypass -File .\scripts\sync-hermes.ps1"
Write-Host "  # edit %LOCALAPPDATA%\hermes\.env with a fresh key"
Write-Host "  powershell -ExecutionPolicy Bypass -File .\scripts\verify-ollama.ps1"
Write-Host "  hermes chat"
Get-ChildItem $Dest | Format-Table Name
