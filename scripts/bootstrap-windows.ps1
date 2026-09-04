#Requires -Version 5.1
<#
  Bootstrap Rick brain onto Desktop (no zip/download needed).
  Save this file OR paste into PowerShell, then run.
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
  default: "qwen3.8-max"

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
2. Confirm model: qwen3.8 max.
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
Model: qwen3.8 max (subscription)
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
{"owner":"michael hall","preferred_model":{"value":"qwen3.8 max","updatedAt":"2026-09-04"}}
'@ | Set-Content -Path "$Dest\.hermes\memory\brain.json" -Encoding utf8

# sync script
@'
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path (Join-Path $Root "rick\SOUL.md"))) { $Root = Get-Location }
$HermesHome = Join-Path $env:USERPROFILE ".hermes"
$SkillsSrc = Join-Path $Root ".hermes\skills"
$SoulSrc = Join-Path $Root "rick\SOUL.md"
$ConfigExample = Join-Path $Root "hermes\config.cloud.yaml.example"
$EnvExample = Join-Path $Root "hermes\.env.example"
Write-Host "==> Rick sync from $Root"
New-Item -ItemType Directory -Force -Path $HermesHome | Out-Null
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
Write-Host "Done. Run: hermes model  (qwen3.8 max) then hermes chat"
'@ | Set-Content -Path "$Dest\scripts\sync-hermes.ps1" -Encoding utf8

@'
# Rick Hermes Brain (bootstrapped)
Run: .\scripts\sync-hermes.ps1
Then: hermes model → Ollama Cloud → qwen3.8 max → hermes chat
'@ | Set-Content -Path "$Dest\README.md" -Encoding utf8

Write-Host ""
Write-Host "Created files. Next:"
Write-Host "  cd `"$Dest`""
Write-Host "  .\scripts\sync-hermes.ps1"
Write-Host "  hermes chat"
Get-ChildItem $Dest | Format-Table Name
