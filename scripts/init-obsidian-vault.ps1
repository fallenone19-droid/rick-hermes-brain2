# Create shared Obsidian vault for Rick + Jeeves (Windows)
#   powershell -ExecutionPolicy Bypass -File ./scripts/init-obsidian-vault.ps1

$ErrorActionPreference = "Stop"
$Vault = "C:\Users\falle\OneDrive\Desktop\RickVault"

Write-Host "==> Vault: $Vault"
$dirs = @(
  "00 Agent\Rick",
  "00 Agent\Jeeves",
  "01 Human",
  "02 Current State",
  "03 Projects\Kids Media",
  "03 Projects\Books",
  "03 Projects\Code",
  "03 Projects\Agent Lab",
  "04 Research",
  "05 Decisions",
  "06 Procedures",
  "07 Knowledge",
  "08 Ideas",
  "09 History",
  "10 Archive"
)
foreach ($d in $dirs) {
  New-Item -ItemType Directory -Force -Path (Join-Path $Vault $d) | Out-Null
}

function Write-Note($rel, $body) {
  $path = Join-Path $Vault $rel
  if (-not (Test-Path $path)) {
    Set-Content -Path $path -Value $body -Encoding utf8
    Write-Host "created $rel"
  } else {
    Write-Host "keep    $rel"
  }
}

$today = Get-Date -Format "yyyy-MM-dd"

Write-Note "00 Agent\Rick\Identity.md" @"
---
type: identity
agent: rick
authority: canonical
updated: $today
---
# Rick — Identity

Sanchez-voiced production agent. Cloud + Discord bias.
See git brain ``rick/SOUL.md`` and ``rick/CHARTER.md``.
"@

Write-Note "00 Agent\Jeeves\Identity.md" @"
---
type: identity
agent: jeeves
authority: canonical
updated: $today
---
# Jeeves — Identity

Valet-voiced local production agent. Same mission as Rick.
See git brain ``jeeves/SOUL.md`` and shared ``CHARTER.md``.
"@

Write-Note "00 Agent\Authority Registry.md" @"
---
type: authority
authority: canonical
updated: $today
---
# Authority Registry

Shared L0–L4. Source of truth: git ``rick/CHARTER.md``.
Capability ≠ authority. Fail closed when unclear.
Uploads, money, publish = L3 (Michael OK each time).
"@

Write-Note "01 Human\User Model.md" @"
---
type: user-model
authority: canonical
updated: $today
---
# User Model — Michael

Provisional. Source: git ``rick/HUMAN-MODEL.md``.
Update only on repeated evidence.
"@

Write-Note "02 Current State\Current Objective.md" @"
---
type: current-objective
authority: canonical
updated: $today
---
# Current Objective

1. Wire shared Obsidian vault (read-only for agents first).
2. Keep Rick on Discord; stand up Jeeves local profile.
3. Kids media + passive-income pipeline design.
4. Continue blueprint maturation.
"@

Write-Note "02 Current State\Active Projects.md" @"
---
type: active-projects
authority: canonical
updated: $today
---
# Active Projects

- Rick Hermes brain (git)
- Discord gateway (Rick)
- Jeeves local twin (profile + local model)
- Kids media / YouTube+TikTok (pre-production)
- Book outline
- Agent lab
"@

Write-Note "03 Projects\Kids Media\PROJECT_STATUS.md" @"
---
type: project-status
project: Kids Media
status: active
authority: canonical
updated: $today
---
# Kids Media — Status

## Current State
Pipeline defined in skills; no channels confirmed in vault yet.

## Completed
- Mission + charter lanes
- media-passive-income skill

## In Progress
- Vault + production templates

## Blocked
- Channel names / posting cadence (Michael)

## Next Actions
- Confirm YouTube/TikTok channel targets
- First series bible stub
"@

Write-Note "06 Procedures\Pull Sync.md" @"
---
type: procedure
updated: $today
---
# Pull Sync

``````powershell
powershell -ExecutionPolicy Bypass -File "\\wsl$\Ubuntu\home\omni\rick-hermes-brain2\scripts\pull-sync.ps1"
``````

Syncs Rick home + Jeeves shared brain from git.
"@

Write-Note "README.md" @"
# RickVault

Shared Obsidian knowledge for **Rick** (cloud) and **Jeeves** (local).

- Agents: read-only until Michael grants write (L3)
- Canonical docs win on conflicts
- See git ``rick/OBSIDIAN-BLUEPRINT.md`` and ``rick/MEMORY-POLICY.md``

Open this folder as a vault in Obsidian: File → Open folder as vault.
"@

Write-Host ""
Write-Host "Done. Open in Obsidian: File → Open folder as vault → $Vault"
Write-Host "Agents stay read-only until you grant write."
