#Requires -Version 5.1
<#
.SYNOPSIS
  Encrypted off-site backup from the latest nightly Rick stamp.

.DESCRIPTION
  Source: Michael-approved Roadmap 1 · roadmap_item=michael-rick-offsite-backup-4fb022
  - Builds a passphrase-encrypted .rickoffsite archive from %LOCALAPPDATA%\Rick\backups\nightly\
  - Default output: %LOCALAPPDATA%\Rick\backups\offsite-encrypted\ (NOT OneDrive sync)
  - Ships switched OFF until RICK_OFFSITE_BACKUP_ENABLED=1
  - Passphrase via RICK_OFFSITE_BACKUP_PASSPHRASE or RICK_OFFSITE_BACKUP_PASSPHRASE_FILE (never logged)
  - Restore drill runs in an isolated sandbox; never restores over live Hermes
  - Copy the .rickoffsite file to USB / cloud storage you control (upload is manual)

.PARAMETER Once
  Run one off-site backup now (default).

.PARAMETER DryRun
  Check WSL, repo, and paths only.
#>
param(
  [string]$HermesHome = $(Join-Path $env:LOCALAPPDATA "hermes"),
  [string]$CanonicalLinuxRepo = "/home/omni/rick-hermes-brain2",
  [string]$Distro = "Ubuntu",
  [string]$Primary = "",
  [string]$Offsite = "",
  [switch]$Once,
  [switch]$DryRun
)

$ErrorActionPreference = "Stop"
Write-Output "RICK_OFFSITE_BACKUP_V1=YES"
Write-Output "SHIPS_SWITCHED_OFF=YES unless RICK_OFFSITE_BACKUP_ENABLED=1"
Write-Output "ONEDRIVE_SYNC_AS_OFFSITE=FORBIDDEN"
Write-Output "SECRETS_IN_LOGS=FORBIDDEN"

function Write-Utf8NoBomLfFile {
  param([string]$Path, [string]$Content)
  $normalized = ($Content -replace "`r`n", "`n") -replace "`r", "`n"
  if (-not $normalized.EndsWith("`n")) { $normalized = $normalized + "`n" }
  $utf8 = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($Path, $normalized, $utf8)
}

function ConvertTo-RickWslPath {
  param([string]$Path)
  if ($Path -match '^([A-Za-z]):[\\/](.*)$') {
    return ("/mnt/" + $Matches[1].ToLowerInvariant() + "/" + ($Matches[2] -replace '\\', '/')).TrimEnd('/')
  }
  return ($Path -replace '\\', '/')
}

if (-not $Primary) { $Primary = Join-Path $env:LOCALAPPDATA "Rick\backups\nightly" }
if (-not $Offsite) {
  if ($env:RICK_OFFSITE_BACKUP_ROOT) { $Offsite = $env:RICK_OFFSITE_BACKUP_ROOT }
  else { $Offsite = Join-Path $env:LOCALAPPDATA "Rick\backups\offsite-encrypted" }
}

$wslHermes = ConvertTo-RickWslPath $HermesHome
$wslPrimary = ConvertTo-RickWslPath $Primary
$wslOffsite = ConvertTo-RickWslPath $Offsite
$hermesArg = " --hermes `"$wslHermes`""
$primaryArg = " --primary `"$wslPrimary`""
$offsiteArg = " --offsite `"$wslOffsite`""
$dryRunValue = if ($DryRun) { "1" } else { "0" }

$runner = Join-Path $HermesHome "rick-offsite-backup-runner.sh"
$bash = @"
set -euo pipefail
REPO="$CanonicalLinuxRepo"
if [ -d "`$REPO/.rick-controller-wake-run" ]; then
  WT="`$REPO/.rick-controller-wake-run"
else
  WT="`$REPO"
fi
cd "`$WT"
export HERMES_HOME="$wslHermes"
export LOCALAPPDATA="`${LOCALAPPDATA:-/mnt/c/Users/falle/AppData/Local}"
export RICK_OFFSITE_BACKUP_ENABLED="`${RICK_OFFSITE_BACKUP_ENABLED:-}"
export RICK_OFFSITE_BACKUP_PASSPHRASE="`${RICK_OFFSITE_BACKUP_PASSPHRASE:-}"
export RICK_OFFSITE_BACKUP_PASSPHRASE_FILE="`${RICK_OFFSITE_BACKUP_PASSPHRASE_FILE:-}"
export RICK_OFFSITE_BACKUP_ROOT="`${RICK_OFFSITE_BACKUP_ROOT:-}"
NODE_BIN=`$(command -v node || true)
TSX="`$WT/node_modules/.bin/tsx"
if [ -z "`$NODE_BIN" ] || [ ! -x "`$TSX" ]; then
  echo "OFFSITE_BACKUP=FAIL detail=NODE_OR_TSX_MISSING"
  exit 2
fi
if [ "$dryRunValue" = "1" ]; then
  test -d "$wslHermes" || { echo "OFFSITE_BACKUP=FAIL detail=HERMES_HOME_MISSING path=$wslHermes"; exit 2; }
  test -f scripts/rick-offsite-backup.ts || { echo "OFFSITE_BACKUP=FAIL detail=OFFSITE_SCRIPT_MISSING"; exit 2; }
  echo "OFFSITE_BACKUP_DRY_RUN=YES tree=`$WT primary=$wslPrimary offsite=$wslOffsite enabled=`${RICK_OFFSITE_BACKUP_ENABLED:-0}"
  exit 0
fi
"`$NODE_BIN" "`$TSX" scripts/rick-offsite-backup.ts$hermesArg$primaryArg$offsiteArg
"@
Write-Utf8NoBomLfFile -Path $runner -Content $bash

$prev = $ErrorActionPreference
$ErrorActionPreference = "Continue"
$wslRunner = ConvertTo-RickWslPath $runner
Write-Output ("OFFSITE_BACKUP_RUNNER=" + $wslRunner)
& wsl.exe -d $Distro -e bash $wslRunner 2>&1 | ForEach-Object { Write-Output $_ }
$code = $LASTEXITCODE
$ErrorActionPreference = $prev
if ($code -ne 0) {
  Write-Output ("OFFSITE_BACKUP_WSL=FAIL exit=" + $code)
  exit $code
}
Write-Output "OFFSITE_BACKUP_WSL=PASS"
exit 0
