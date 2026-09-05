# Sync shared brain into Jeeves profile (Windows)
#   powershell -ExecutionPolicy Bypass -File ./scripts/sync-jeeves.ps1
# Prefer forward slashes when called from bash-like shells.

$ErrorActionPreference = "Stop"

function Get-RepoRoot {
  if ($PSScriptRoot) {
    $candidate = Split-Path -Parent $PSScriptRoot
    if (Test-Path (Join-Path $candidate "jeeves\SOUL.md")) { return $candidate }
  }
  $here = (Get-Location).ProviderPath
  if (-not $here) { $here = (Get-Location).Path }
  if ($here -match '::(.+)$') { $here = $Matches[1] }
  if (Test-Path (Join-Path $here "jeeves\SOUL.md")) { return $here }
  throw "Could not find repo root (jeeves\SOUL.md missing)."
}

$Root = Get-RepoRoot
$JeevesHome = Join-Path $env:LOCALAPPDATA "hermes\profiles\jeeves"
$SkillsSrc = Join-Path $Root ".hermes\skills"
$SoulSrc = Join-Path $Root "jeeves\SOUL.md"

Write-Host "==> Jeeves sync"
Write-Host "    repo:   $Root"
Write-Host "    home:   $JeevesHome"

New-Item -ItemType Directory -Force -Path $JeevesHome | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $JeevesHome "skills") | Out-Null

Copy-Item $SoulSrc (Join-Path $JeevesHome "SOUL.md") -Force
Write-Host "==> Installed Jeeves SOUL.md"

$shared = @(
  @{ Src = "rick\CHARTER.md"; Dst = "CHARTER.md" },
  @{ Src = "rick\HUMAN-MODEL.md"; Dst = "HUMAN-MODEL.md" },
  @{ Src = "rick\MEMORY-POLICY.md"; Dst = "MEMORY-POLICY.md" },
  @{ Src = "rick\DUAL-AGENT.md"; Dst = "DUAL-AGENT.md" }
)
foreach ($doc in $shared) {
  $srcPath = Join-Path $Root $doc.Src
  if (Test-Path $srcPath) {
    Copy-Item $srcPath (Join-Path $JeevesHome $doc.Dst) -Force
    Write-Host "==> Installed $($doc.Dst)"
  }
}

if (Test-Path $SkillsSrc) {
  Get-ChildItem $SkillsSrc -Directory | ForEach-Object {
    $target = Join-Path $JeevesHome ("skills\" + $_.Name)
    New-Item -ItemType Directory -Force -Path $target | Out-Null
    Copy-Item -Path (Join-Path $_.FullName "*") -Destination $target -Recurse -Force
    Write-Host "==> Synced skill $($_.Name)"
  }
}

Write-Host ""
Write-Host "Done. Jeeves shares Rick's charter/skills/memory policy; SOUL stays Jeeves."
Write-Host "Note: Jeeves local model is paused until the new PC. Re-run this sync anytime; don't configure a local 'jeeves' model yet."
