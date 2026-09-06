# Init Obsidian vault from locked Rick plan (Phase 1 layout)
#   powershell -ExecutionPolicy Bypass -File ./scripts/init-obsidian-vault.ps1
#
# Default vault path — change if your Desktop path differs.

$ErrorActionPreference = "Stop"
$Vault = "C:\Users\falle\OneDrive\Desktop\RickVault"

Write-Host "==> Vault: $Vault"

$dirs = @(
  "RICK\Core",
  "RICK\Memory",
  "RICK\User",
  "RICK\Projects",
  "RICK\Skills",
  "RICK\Research",
  "RICK\Decisions",
  "RICK\Tasks",
  "RICK\Experiments",
  "RICK\Market Intelligence",
  "RICK\Models",
  "RICK\Agents",
  "RICK\Logs",
  "BOOKS\Ideas",
  "BOOKS\Research",
  "BOOKS\Story Bibles",
  "BOOKS\Manuscripts",
  "BOOKS\Publishing",
  "VIDEOS\Channels",
  "VIDEOS\Research",
  "VIDEOS\Scripts",
  "VIDEOS\Characters",
  "VIDEOS\Scenes",
  "VIDEOS\Assets",
  "VIDEOS\Projects",
  "VIDEOS\Published",
  "CODING\Projects",
  "CODING\Specifications",
  "CODING\Architecture",
  "CODING\Tests",
  "CODING\Releases",
  "ETSY\Stores",
  "ETSY\Products",
  "ETSY\Research",
  "ETSY\Listings",
  "ETSY\Marketing",
  "ETSY\Analytics",
  "BUSINESS\Opportunities",
  "BUSINESS\Experiments",
  "BUSINESS\Revenue",
  "BUSINESS\Research",
  "AI_LAB\Models",
  "AI_LAB\Datasets",
  "AI_LAB\Training",
  "AI_LAB\Evaluations",
  "AI_LAB\Experiments",
  "AI_LAB\Deployments"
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

Write-Note "RICK\Core\ACTIVE-PHASE.md" @"
---
title: Active phase
updated: $today
---

# Active phase

**PHASE 0 — Rick Core**

Do not skip ahead. Factories (Books / Videos / Coding / Etsy) stay off until Core is complete.
"@

Write-Note "RICK\Core\README.md" @"
---
title: Rick Core
updated: $today
---

# Rick Core

Shared state for Cloud Rick and Local Rick. Phase 0 owns this tree.
"@

Write-Note "RICK\User\Preferences.md" @"
---
title: User preferences
updated: $today
---

# User preferences

Fill as Rick learns Michael's defaults (tone, lanes, hard rules).
"@

Write-Host "==> Done. Open this folder as an Obsidian vault."
Write-Host "    Repo mirror stubs also live under .\vault\"
