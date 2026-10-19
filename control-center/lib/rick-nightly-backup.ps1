#Requires -Version 5.1
<#
.SYNOPSIS
  Nightly backup of non-git Rick state (Hermes, CC app.db, training dataset).

.DESCRIPTION
  Source: 01 Human/Goals.md · roadmap_item=rick-backups
  - Primary copy under %LOCALAPPDATA%\Rick\backups\nightly\
  - Second copy under OneDrive\Desktop\RickBackups\nightly\ (or RICK_BACKUP_SECONDARY)
  - Keep 14 days
  - .env excluded; key names listed only
  - Restore verified once into isolated sandbox
  - Never prints secret values
  - Writes %LOCALAPPDATA%\hermes\rick-nightly-backup\LAST_STATUS.json for Health

.PARAMETER InstallSchedule
  Create/update schtasks RickNightlyBackup /SC DAILY /ST 02:30 (hidden).

.PARAMETER Once
  Run one backup now (default when not installing).

.PARAMETER DryRun
  Write the runner and run it in WSL up to the backup itself: checks paths, node and tsx.
#>
param(
  [string]$HermesHome = $(Join-Path $env:LOCALAPPDATA "hermes"),
  [string]$CanonicalLinuxRepo = "/home/omni/rick-hermes-brain2",
  [string]$Distro = "Ubuntu",
  [string]$Primary = "",
  [string]$Secondary = "",
  [switch]$InstallSchedule,
  [switch]$Once,
  [switch]$DryRun
)

$ErrorActionPreference = "Stop"
Write-Output "RICK_NIGHTLY_BACKUP_V1=YES"
Write-Output "SECRETS_IN_LOGS=FORBIDDEN"
Write-Output "RESTORE_OVER_LIVE=FORBIDDEN"
Write-Output "RETENTION_DAYS=14"

$taskName = "RickNightlyBackup"
$scriptSelf = $MyInvocation.MyCommand.Path
if (-not $scriptSelf) {
  $scriptSelf = Join-Path $PSScriptRoot "rick-nightly-backup.ps1"
}

function Write-Utf8NoBomLfFile {
  param([string]$Path, [string]$Content)
  $normalized = ($Content -replace "`r`n", "`n") -replace "`r", "`n"
  if (-not $normalized.EndsWith("`n")) { $normalized = $normalized + "`n" }
  $utf8 = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($Path, $normalized, $utf8)
}

function Test-SchtasksExists {
  param([string]$Name)
  $prev = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    & schtasks.exe /Query /TN $Name 2>&1 | Out-Null
    return ($LASTEXITCODE -eq 0)
  } finally {
    $ErrorActionPreference = $prev
  }
}

# True when the task already exists and runs this launcher through the hidden launcher (RickHidden.exe) daily at 02:30.
function Test-RickNightlyTaskCurrent {
  param([string]$Name, [string]$CmdPath)
  $prev = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    $xmlText = (& schtasks.exe /Query /TN $Name /XML 2>$null) -join "`n"
    if ($LASTEXITCODE -ne 0 -or -not $xmlText) { return $false }
    [xml]$taskXml = $xmlText
  } catch {
    return $false
  } finally {
    $ErrorActionPreference = $prev
  }
  if ($taskXml.Task.Settings.Enabled -eq "false") { return $false }
  $daily = $false
  foreach ($trigger in @($taskXml.Task.Triggers.CalendarTrigger)) {
    if (-not $trigger) { continue }
    if ($trigger.Enabled -eq "false") { continue }
    if ($trigger.ScheduleByDay -and ([string]$trigger.ScheduleByDay.DaysInterval) -eq "1" -and ([string]$trigger.StartBoundary) -match 'T02:30:00') {
      $daily = $true
    }
  }
  if (-not $daily) { return $false }
  foreach ($exec in @($taskXml.Task.Actions.Exec)) {
    if (-not $exec) { continue }
    if (Test-RickHiddenExec -Command ([string]$exec.Command) -Arguments ([string]$exec.Arguments) -Target $CmdPath) { return $true }
  }
  return $false
}

if ($InstallSchedule) {
  New-Item -ItemType Directory -Force -Path (Join-Path $HermesHome "scripts") | Out-Null
  New-Item -ItemType Directory -Force -Path (Join-Path $HermesHome "rick-nightly-backup-logs") | Out-Null
  $hermesScript = Join-Path (Join-Path $HermesHome "scripts") "rick-nightly-backup.ps1"
  if (-not [string]::Equals($scriptSelf, $hermesScript, [System.StringComparison]::OrdinalIgnoreCase)) {
    Copy-Item -LiteralPath $scriptSelf -Destination $hermesScript -Force
  }

  $cmdPath = Join-Path $HermesHome "rick-nightly-backup-launch.cmd"
  $cmd = @"
@echo off
set "HERMES=%LOCALAPPDATA%\hermes"
set "LOGDIR=%HERMES%\rick-nightly-backup-logs"
if not exist "%LOGDIR%" mkdir "%LOGDIR%"
for /f %%I in ('powershell -NoProfile -Command "Get-Date -Format yyyyMMdd-HHmmss"') do set STAMP=%%I
set "LOG=%LOGDIR%\backup-%STAMP%.log"
powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "%HERMES%\scripts\rick-nightly-backup.ps1" -HermesHome "%HERMES%" -Once > "%LOG%" 2>&1
copy /Y "%LOG%" "%LOGDIR%\LATEST.log" >nul
"@
  Write-Utf8NoBomLfFile -Path $cmdPath -Content $cmd

  # Every task starts through the hidden launcher (RickHidden.exe): no console window, no flicker, no focus steal.
  $hiddenHelper = Join-Path $PSScriptRoot "rick-hidden-launcher.ps1"
  if (-not (Test-Path -LiteralPath $hiddenHelper)) { Write-Output "BLOCKER=HIDDEN_LAUNCHER_HELPER_MISSING"; exit 2 }
  . $hiddenHelper
  $hiddenInstalled = Join-Path (Join-Path $HermesHome "scripts") "rick-hidden-launcher.ps1"
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $hiddenInstalled) | Out-Null
  if (-not [string]::Equals($hiddenHelper, $hiddenInstalled, [System.StringComparison]::OrdinalIgnoreCase)) { Copy-Item -LiteralPath $hiddenHelper -Destination $hiddenInstalled -Force }
  if (Test-RickNightlyTaskCurrent -Name $taskName -CmdPath $cmdPath) {
    # A task made by an elevated sync can only be deleted or replaced by an admin. It already runs
    # this launcher daily at 02:30: keep it, so a normal (non-admin) sync does not fail here.
    Write-Output "SCHTASKS_CREATE_SKIPPED=TASK_ALREADY_CURRENT"
    $createExit = 0
  } else {
    if (Test-SchtasksExists -Name $taskName) {
      $prev = $ErrorActionPreference
      $ErrorActionPreference = "Continue"
      & schtasks.exe /Delete /TN $taskName /F 2>&1 | Out-Null
      $ErrorActionPreference = $prev
    }
    # /TR must stay short: the hidden launcher runs the .cmd
    $tr = New-RickHiddenTr -HermesHome $HermesHome -Program "cmd.exe" -Arguments @("/c", $cmdPath) -Detach
    $prev = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    & schtasks.exe /Create /TN $taskName /TR (ConvertTo-RickSchtasksArg $tr) /SC DAILY /ST 02:30 /F /RL LIMITED 2>&1 | Out-Null
    $createExit = $LASTEXITCODE
    $ErrorActionPreference = $prev
  }
  if ($createExit -ne 0) {
    Write-Output ("SCHTASKS_CREATE=FAIL exit=" + $createExit)
    exit 1
  }
  $scheduleDir = Join-Path $HermesHome "rick-nightly-backup"
  New-Item -ItemType Directory -Force -Path $scheduleDir | Out-Null
  $scheduleJson = '{"schedule":"DAILY 02:30","installed":true}' + "`n"
  Write-Utf8NoBomLfFile -Path (Join-Path $scheduleDir "SCHEDULE.json") -Content $scheduleJson
  Write-Output ("SCHTASKS_CREATE=OK task=" + $taskName + " schedule=DAILY@02:30")
  Write-Output "RICK_NIGHTLY_BACKUP_LOGS=rick-nightly-backup-logs"
  if (-not $Once) { exit 0 }
}

# Linux bash cannot open C:\ paths (exit 127 at 02:30 on 2026-10-12). Hand it /mnt/c/... paths.
function ConvertTo-RickWslPath {
  param([string]$Path)
  if ($Path -match '^([A-Za-z]):[\\/](.*)$') {
    return ("/mnt/" + $Matches[1].ToLowerInvariant() + "/" + ($Matches[2] -replace '\\', '/')).TrimEnd('/')
  }
  return ($Path -replace '\\', '/')
}

# The backup runs under Linux node, which has no LOCALAPPDATA or USERPROFILE.
# Pass both copies explicitly so they land in the Windows folders.
if (-not $Primary) { $Primary = Join-Path $env:LOCALAPPDATA "Rick\backups\nightly" }
if (-not $Secondary) {
  if ($env:RICK_BACKUP_SECONDARY) { $Secondary = $env:RICK_BACKUP_SECONDARY }
  else { $Secondary = Join-Path $env:USERPROFILE "OneDrive\Desktop\RickBackups\nightly" }
}
$wslHermes = ConvertTo-RickWslPath $HermesHome
$wslPrimary = ConvertTo-RickWslPath $Primary
$wslSecondary = if ($Secondary -eq "none") { "none" } else { ConvertTo-RickWslPath $Secondary }
$hermesArg = " --hermes `"$wslHermes`""
$primaryArg = " --primary `"$wslPrimary`""
$secondaryArg = " --secondary `"$wslSecondary`""
$dryRunValue = if ($DryRun) { "1" } else { "0" }

$runner = Join-Path $HermesHome "rick-nightly-backup-runner.sh"
# Prefer wake-run worktree scripts if present under canonical repo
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
NODE_BIN=`$(command -v node || true)
TSX="`$WT/node_modules/.bin/tsx"
if [ -z "`$NODE_BIN" ] || [ ! -x "`$TSX" ]; then
  echo "NIGHTLY_BACKUP=FAIL detail=NODE_OR_TSX_MISSING"
  exit 2
fi
if [ "$dryRunValue" = "1" ]; then
  test -d "$wslHermes" || { echo "NIGHTLY_BACKUP=FAIL detail=HERMES_HOME_MISSING path=$wslHermes"; exit 2; }
  test -f scripts/rick-nightly-backup.ts || { echo "NIGHTLY_BACKUP=FAIL detail=BACKUP_SCRIPT_MISSING"; exit 2; }
  echo "NIGHTLY_BACKUP_DRY_RUN=YES tree=`$WT hermes=$wslHermes primary=$wslPrimary secondary=$wslSecondary"
  exit 0
fi
"`$NODE_BIN" "`$TSX" scripts/rick-nightly-backup.ts$hermesArg$primaryArg$secondaryArg
"@
Write-Utf8NoBomLfFile -Path $runner -Content $bash

$prev = $ErrorActionPreference
$ErrorActionPreference = "Continue"
$wslRunner = ConvertTo-RickWslPath $runner
Write-Output ("NIGHTLY_BACKUP_RUNNER=" + $wslRunner)
& wsl.exe -d $Distro -e bash $wslRunner 2>&1 | ForEach-Object { Write-Output $_ }
$code = $LASTEXITCODE
$ErrorActionPreference = $prev
if ($code -ne 0) {
  Write-Output ("NIGHTLY_BACKUP_WSL=FAIL exit=" + $code)
  exit $code
}
Write-Output "NIGHTLY_BACKUP_WSL=PASS"
exit 0
