#Requires -Version 5.1
<#
.SYNOPSIS
  Seed ROADMAP selectOnly tasks on the canonical Linux git repo only.

.DESCRIPTION
  Windows Desktop path is DESTINATION_ONLY (no .git). This helper always runs
  npm run seed:roadmap-selection inside WSL at CanonicalLinuxRepo
  (/home/omni/rick-hermes-brain2 by default). Passing Desktop /mnt/c Desktop
  as -CanonicalLinuxRepo fails closed.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\scripts\rick-seed-roadmap-selection.ps1
#>
param(
  [string]$Distro = "Ubuntu",
  [string]$CanonicalLinuxRepo = "",
  [string]$DesktopRoot = "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
)

$ErrorActionPreference = "Stop"

$assert = Join-Path $PSScriptRoot "rick-assert-not-desktop-git-repo.ps1"
if (-not (Test-Path -LiteralPath $assert)) {
  throw "ASSERT_HELPER_MISSING path=$assert"
}
. $assert

# Desktop is only used to locate synced scripts - never as git REPO.
Write-Output "WINDOWS_RUNTIME_ROLE=DESTINATION_ONLY"
Write-Output ("DESKTOP_ROOT=" + $DesktopRoot)
Write-Output "DESKTOP_GIT_OPS=FORBIDDEN"

$repo = Get-RickCanonicalLinuxRepoOrFail -Proposed $CanonicalLinuxRepo
Write-Output ("CANONICAL_LINUX_REPO=" + $repo)
Write-Output "SEED_TARGET=CANONICAL_LINUX_REPO"
Write-Output "CURSOR_LAUNCH=DISABLED"

$bash = @"
set -euo pipefail
REPO='$repo'
if [ ! -d "`$REPO/.git" ]; then
  echo "CANONICAL_REPO_NOT_GIT path=`$REPO" >&2
  exit 2
fi
cd "`$REPO"
export RICK_CURSOR_CLOUD_WORKER_LAUNCH_ENABLED=
npm run seed:roadmap-selection
"@

Write-Output ("WSL_DISTRO=" + $Distro)
Write-Output "SEED_CMD=npm run seed:roadmap-selection"
& wsl.exe -d $Distro -- bash -lc $bash
$code = $LASTEXITCODE
if ($code -ne 0) {
  Write-Output ("SEED_ROADMAP_SELECTION=FAIL exit=" + $code)
  exit $code
}
Write-Output "SEED_ROADMAP_SELECTION=PASS"
exit 0
