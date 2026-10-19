#Requires -Version 5.1
<#
.SYNOPSIS
  Poll refs/rick-gates/* every 1 minute (schtasks MINUTE/MO 1), materialize
  verified gates into Hermes, then optionally auto-dispatch to Discord.

.DESCRIPTION
  Notification / dispatch only. Never merges. Never approves.
  HOURLY_UNATTENDED_POLLING=OFF (this is a 1-minute gate-ref poll, not hourly
  unattended coding autonomy).

  WSL invoke: write bash to a .sh file (LF, UTF-8 no BOM) and run
  `wsl.exe -d <Distro> -e bash <file>` — never pass a multi-line here-string to
  `bash -lc` (PS 5.1 strips embedded double quotes → false PASS).

  Scheduled launcher writes stdout/stderr to
  %LOCALAPPDATA%\hermes\rick-gates-ref-poll-logs\ (rolling + LATEST.log).

  Auto-dispatch tool lookup prefers Hermes scripts (sync installs deps there),
  then Desktop Windows runtime scripts.

.PARAMETER InstallSchedule
  Create/update Windows schtasks: /SC MINUTE /MO 1 for this script (hidden).
  Also copies poll + auto-dispatch + live-dispatch + planner-wsl into
  HermesHome\scripts so the scheduled launcher is self-contained.

.PARAMETER SkipAutoDispatch
  Run poll only; do not invoke rick-discord-auto-dispatch-gates.ps1 even when
  AUTO_DISPATCH_NEEDED=YES (wake-once uses this before its own dispatch).

.PARAMETER WindowsRuntime
  Desktop sync folder (scripts\). Default: RICK_WINDOWS_RUNTIME or
  C:\Users\falle\OneDrive\Desktop\rick-hermes-brain.
#>
param(
  [string]$HermesHome = $(Join-Path $env:LOCALAPPDATA "hermes"),
  [string]$CanonicalLinuxRepo = "/home/omni/rick-hermes-brain2",
  [string]$WakeWorktree = "",
  [string]$Distro = "Ubuntu",
  [string]$WindowsRuntime = "",
  [switch]$InstallSchedule,
  [switch]$SkipAutoDispatch
)

$ErrorActionPreference = "Stop"
Write-Output "RICK_GATES_REF_POLL_V1=YES"
Write-Output "NOTIFICATION_ONLY=YES"
Write-Output "HOURLY_UNATTENDED_POLLING=OFF"
Write-Output "MERGE_AUTHORIZED=NO"
Write-Output "APPROVE_AUTHORIZED=NO"
Write-Output "DISPATCH_ONLY=YES"

$taskName = "RickGatesRefPoll"
$scriptSelf = $MyInvocation.MyCommand.Path
if (-not $scriptSelf) {
  $scriptSelf = Join-Path $PSScriptRoot "rick-gates-ref-poll.ps1"
}

if (-not $WindowsRuntime) {
  if ($env:RICK_WINDOWS_RUNTIME) {
    $WindowsRuntime = $env:RICK_WINDOWS_RUNTIME
  } else {
    $WindowsRuntime = "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
  }
}
$desktopScripts = Join-Path $WindowsRuntime "scripts"
Write-Output ("WINDOWS_RUNTIME=" + $WindowsRuntime)

function Write-Utf8NoBomLfFile {
  param([string]$Path, [string]$Content)
  $normalized = ($Content -replace "`r`n", "`n") -replace "`r", "`n"
  if (-not $normalized.EndsWith("`n")) { $normalized = $normalized + "`n" }
  $utf8 = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($Path, $normalized, $utf8)
}

function Test-SchtasksExists {
  param([string]$Name)
  # PS 5.1 + ErrorActionPreference=Stop: native stderr (missing task) throws.
  $prev = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    & schtasks.exe /Query /TN $Name 2>&1 | Out-Null
    return ($LASTEXITCODE -eq 0)
  } finally {
    $ErrorActionPreference = $prev
  }
}

function Remove-SchtasksIfExists {
  param([string]$Name)
  if (-not (Test-SchtasksExists -Name $Name)) {
    Write-Output ("SCHTASKS_DELETE=SKIP_MISSING task=" + $Name)
    return
  }
  $prev = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    & schtasks.exe /Delete /TN $Name /F 2>&1 | Out-Null
    Write-Output ("SCHTASKS_DELETE=OK task=" + $Name + " exit=" + $LASTEXITCODE)
  } finally {
    $ErrorActionPreference = $prev
  }
}

function Convert-WinPathToWsl {
  param([string]$WinPath, [string]$DistroName)
  $prev = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    $out = & wsl.exe -d $DistroName -e wslpath -a $WinPath 2>$null
    if ($LASTEXITCODE -eq 0 -and "$out".Trim()) { return "$out".Trim() }
  } finally {
    $ErrorActionPreference = $prev
  }
  # Fallback when wslpath unavailable (tests / odd hosts).
  $p = $WinPath -replace '\\', '/'
  if ($p -match '^([A-Za-z]):/(.*)$') {
    return ("/mnt/" + $Matches[1].ToLowerInvariant() + "/" + $Matches[2])
  }
  return $p
}

function Invoke-WslBashFile {
  param(
    [string]$DistroName,
    [string]$BashFileWsl,
    [string]$Label
  )
  # ExitCode authority — do not treat stderr alone as failure.
  $prev = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    $out = & wsl.exe -d $DistroName -e bash $BashFileWsl 2>&1
    $ec = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $prev
  }
  $text = ($out | ForEach-Object { "$_" }) -join "`n"
  return @{ ExitCode = [int]$ec; Text = $text; Label = $Label }
}

function Install-RickGatesPollHermesScripts {
  param(
    [string]$HermesScriptsDir,
    [string]$DesktopScriptsDir,
    [string]$SelfPath
  )
  # Scheduled launcher runs from HermesHome\scripts — sync + InstallSchedule must
  # place every tool the poll invokes there (not only rick-gates-ref-poll.ps1).
  $needed = @(
    "rick-gates-ref-poll.ps1",
    "rick-hidden-launcher.ps1",
    "rick-discord-auto-dispatch-gates.ps1",
    "rick-discord-auto-dispatch-planner-wsl.sh",
    "rick-discord-human-gate-live-dispatch.ps1",
    "rick-discord-self-heal.ps1",
    "rick-discord-daily-summary.ps1",
    "rick-discord-status-report.ps1",
    "rick-vault-journal.ps1",
    "rick-discord-live-activate.ps1",
    "rick-discord-version-verify.ps1",
    "rick-controller-wake-once.ps1"
  )
  $installed = @()
  $missing = @()
  foreach ($name in $needed) {
    $dest = Join-Path $HermesScriptsDir $name
    $srcCandidates = @(
      (Join-Path $DesktopScriptsDir $name),
      (Join-Path $PSScriptRoot $name),
      (Join-Path (Split-Path -Parent $PSScriptRoot) ("scripts\" + $name))
    )
    if ($name -eq "rick-gates-ref-poll.ps1" -and $SelfPath) {
      $srcCandidates = @($SelfPath) + $srcCandidates
    }
    $src = $null
    foreach ($c in $srcCandidates) {
      if ($c -and (Test-Path -LiteralPath $c)) { $src = $c; break }
    }
    if (-not $src) {
      $missing += $name
      Write-Output ("HERMES_SCRIPTS_INSTALL_MISSING=" + $name)
      continue
    }
    if ($src -ne $dest) {
      Copy-Item -LiteralPath $src -Destination $dest -Force
    }
    $installed += $name
    Write-Output ("HERMES_SCRIPTS_INSTALLED=" + $name + " src=" + $src)
  }
  return @{ Installed = $installed; Missing = $missing }
}

if ($InstallSchedule) {
  # schtasks /TR max 261 chars — never put the full powershell -File line in /TR.
  # Tiny launcher in HermesHome; TR points at the hidden launcher (RickHidden.exe) running cmd.
  New-Item -ItemType Directory -Force -Path $HermesHome | Out-Null
  $scriptsDir = Join-Path $HermesHome "scripts"
  New-Item -ItemType Directory -Force -Path $scriptsDir | Out-Null
  $logDir = Join-Path $HermesHome "rick-gates-ref-poll-logs"
  New-Item -ItemType Directory -Force -Path $logDir | Out-Null
  Write-Output ("RICK_GATES_REF_POLL_LOG_DIR=" + $logDir)

  $pack = Install-RickGatesPollHermesScripts `
    -HermesScriptsDir $scriptsDir `
    -DesktopScriptsDir $desktopScripts `
    -SelfPath $scriptSelf
  if ($pack.Missing.Count -gt 0) {
    Write-Output "HERMES_SCRIPTS_STARTUP_CHECK=FAIL"
    Write-Output ("HERMES_SCRIPTS_MISSING=" + ($pack.Missing -join ","))
    Write-Output "RICK_GATES_REF_POLL_SCHEDULE_INSTALLED=NO"
    Write-Output "BLOCKER=HERMES_SCRIPTS_MISSING"
    exit 2
  }
  Write-Output "HERMES_SCRIPTS_STARTUP_CHECK=PASS"
  Write-Output "HERMES_SCRIPTS_PACKAGING=COMPLETE"

  $cmdPath = Join-Path $HermesHome "rick-gates-ref-poll-launch.cmd"
  # Rolling log: each scheduled run → poll-<stamp>.log + LATEST.log under hermes\rick-gates-ref-poll-logs.
  $cmdBody = @"
@echo off
set "HERMES=%~dp0"
set "HERMES=%HERMES:~0,-1%"
set "LOGDIR=%HERMES%\rick-gates-ref-poll-logs"
if not exist "%LOGDIR%" mkdir "%LOGDIR%"
rem RICK_STAMP comes from the hidden launcher (RickHidden.exe); a run by hand has none, so it gets a cmd-native one. No second process is started.
if not defined RICK_STAMP set "RICK_STAMP=manual-%RANDOM%%RANDOM%"
set "LOG=%LOGDIR%\poll-%RICK_STAMP%.log"
powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "%HERMES%\scripts\rick-gates-ref-poll.ps1" -HermesHome "%HERMES%" -WindowsRuntime "$WindowsRuntime" -CanonicalLinuxRepo "$CanonicalLinuxRepo" -Distro "$Distro" > "%LOG%" 2>&1
set "EC=%ERRORLEVEL%"
copy /Y "%LOG%" "%LOGDIR%\LATEST.log" >nul 2>&1
exit /b %EC%
"@
  Write-Utf8NoBomLfFile -Path $cmdPath -Content $cmdBody
  # Every task starts through the hidden launcher (RickHidden.exe): no console window, no flicker, no focus steal.
  $hiddenHelper = Join-Path $PSScriptRoot "rick-hidden-launcher.ps1"
  if (-not (Test-Path -LiteralPath $hiddenHelper)) { Write-Output "BLOCKER=HIDDEN_LAUNCHER_HELPER_MISSING"; exit 2 }
  . $hiddenHelper
  $hiddenInstalled = Join-Path (Join-Path $HermesHome "scripts") "rick-hidden-launcher.ps1"
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $hiddenInstalled) | Out-Null
  if (-not [string]::Equals($hiddenHelper, $hiddenInstalled, [System.StringComparison]::OrdinalIgnoreCase)) { Copy-Item -LiteralPath $hiddenHelper -Destination $hiddenInstalled -Force }
  $tr = New-RickHiddenTr -HermesHome $HermesHome -Program "cmd.exe" -Arguments @("/c", $cmdPath) -Detach
  Write-Output ("SCHTASKS_TR_LEN=" + $tr.Length)
  Write-Output ("SCHTASKS_TR=" + $tr)
  Write-Output ("SCHTASKS_LAUNCHER_CMD=" + $cmdPath)
  Write-Output "SCHTASKS_LOG_REDIRECT=YES"
  Write-Output "RICK_GATES_REF_POLL_LOGS=rick-gates-ref-poll-logs"
  if ($tr.Length -gt 261) {
    Write-Output "RICK_GATES_REF_POLL_SCHEDULE_INSTALLED=NO"
    Write-Output "BLOCKER=SCHTASKS_TR_TOO_LONG"
    exit 2
  }
  Remove-SchtasksIfExists -Name $taskName
  $prev = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    $create = & schtasks.exe /Create /TN $taskName /TR (ConvertTo-RickSchtasksArg $tr) /SC MINUTE /MO 1 /F /RL LIMITED 2>&1
    $createEc = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $prev
  }
  Write-Output ("SCHTASKS_CREATE=" + ($create | Out-String).Trim())
  Write-Output ("SCHTASKS_CREATE_EXIT=" + $createEc)
  Write-Output "SCHTASKS_SCHEDULE=MINUTE"
  Write-Output "SCHTASKS_MO=1"
  Write-Output "SCHTASKS_WINDOWSTYLE=Hidden"
  Write-Output "SCHTASKS_RL=LIMITED"
  Write-Output "SCHTASKS_TR_VIA=HIDDEN_LAUNCHER"
  if ($createEc -ne 0) {
    Write-Output "RICK_GATES_REF_POLL_SCHEDULE_INSTALLED=NO"
    Write-Output "BLOCKER=SCHTASKS_CREATE_FAILED"
    exit 2
  }
  Write-Output "RICK_GATES_REF_POLL_SCHEDULE_INSTALLED=YES"
  exit 0
}

# Best-effort: keep Hermes scripts pack current when Desktop has newer tools.
try {
  $hs = Join-Path $HermesHome "scripts"
  New-Item -ItemType Directory -Force -Path $hs | Out-Null
  $pack = Install-RickGatesPollHermesScripts -HermesScriptsDir $hs -DesktopScriptsDir $desktopScripts -SelfPath $scriptSelf
  if ($pack.Missing.Count -gt 0) {
    Write-Output "HERMES_SCRIPTS_STARTUP_CHECK=FAIL"
    Write-Output ("HERMES_SCRIPTS_MISSING=" + ($pack.Missing -join ","))
    Write-Output "RICK_GATES_REF_POLL=FAIL"
    Write-Output "BLOCKER=HERMES_SCRIPTS_MISSING"
    exit 2
  }
  Write-Output "HERMES_SCRIPTS_STARTUP_CHECK=PASS"
} catch {
  Write-Output ("HERMES_SCRIPTS_STARTUP_CHECK=FAIL")
  Write-Output ("BLOCKER=" + $_.Exception.Message)
  Write-Output "RICK_GATES_REF_POLL=FAIL"
  exit 2
}

$wslHermes = Convert-WinPathToWsl -WinPath $HermesHome -DistroName $Distro
if (-not $wslHermes) {
  Write-Output "RICK_GATES_REF_POLL=FAIL"
  Write-Output "BLOCKER=HERMES_WSLPATH_FAILED"
  exit 2
}

$wtCandidates = @()
if ($WakeWorktree) { $wtCandidates += $WakeWorktree.Trim() }
$wtCandidates += ($CanonicalLinuxRepo.TrimEnd('/') + "/.rick-controller-wake-run")
$wtCandidates += $CanonicalLinuxRepo.TrimEnd('/')

$plannerRepo = $null
foreach ($c in $wtCandidates) {
  # Avoid bash -lc quote mangling: use wsl -e test directly.
  $prev = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    & wsl.exe -d $Distro -e test -d $c 2>$null | Out-Null
    $dirOk = ($LASTEXITCODE -eq 0)
    if ($dirOk) {
      & wsl.exe -d $Distro -e test -f ($c.TrimEnd('/') + "/scripts/rick-gates-ref-poll.ts") 2>$null | Out-Null
      $fileOk = ($LASTEXITCODE -eq 0)
    } else {
      $fileOk = $false
    }
  } finally {
    $ErrorActionPreference = $prev
  }
  if ($dirOk -and $fileOk) { $plannerRepo = $c; break }
}
if (-not $plannerRepo) {
  Write-Output "RICK_GATES_REF_POLL=FAIL"
  Write-Output "BLOCKER=POLL_SCRIPT_MISSING"
  Write-Output ("HINT=expected scripts/rick-gates-ref-poll.ts under " + ($CanonicalLinuxRepo.TrimEnd('/') + "/.rick-controller-wake-run"))
  exit 2
}
Write-Output ("POLL_WORKTREE=" + $plannerRepo)

# Write poll runner .sh (LF, UTF-8 no BOM) — same pattern as wake-once runner.
$runnerWin = Join-Path $HermesHome "rick-gates-ref-poll-runner.sh"
$runnerBody = @"
#!/usr/bin/env bash
set -euo pipefail
WT='$plannerRepo'
HERMES='$wslHermes'
export HERMES_HOME="`$HERMES"
export LOCALAPPDATA="`$(dirname "`$HERMES")"
cd "`$WT"
NODE_BIN=`$(command -v node || true)
if [ -z "`$NODE_BIN" ]; then
  for c in /usr/bin/node /usr/local/bin/node; do
    if [ -x "`$c" ]; then NODE_BIN="`$c"; break; fi
  done
fi
if [ -z "`$NODE_BIN" ]; then
  echo "RICK_GATES_REF_POLL=FAIL"
  echo "BLOCKER=NODE_NOT_IN_PATH"
  exit 2
fi
TSX="`$WT/node_modules/tsx/dist/cli.mjs"
if [ ! -f "`$TSX" ]; then
  echo "RICK_GATES_REF_POLL=FAIL"
  echo "BLOCKER=TSX_MISSING"
  exit 2
fi
# The poll runs every minute: a hung git or network call must end itself, not stall the schedule.
export GIT_HTTP_LOW_SPEED_LIMIT=1000 GIT_HTTP_LOW_SPEED_TIME=45
timeout --kill-after=5s 90s "`$NODE_BIN" "`$TSX" scripts/rick-gates-ref-poll.ts "`$WT"
"@
Write-Utf8NoBomLfFile -Path $runnerWin -Content $runnerBody
Write-Output ("POLL_RUNNER_WRITTEN=" + $runnerWin + " LF_NO_BOM=YES")

$runnerWsl = Convert-WinPathToWsl -WinPath $runnerWin -DistroName $Distro
if (-not $runnerWsl) {
  Write-Output "RICK_GATES_REF_POLL=FAIL"
  Write-Output "BLOCKER=RUNNER_WSLPATH_FAILED"
  exit 2
}

$chmodPrev = $ErrorActionPreference
$ErrorActionPreference = "Continue"
try {
  & wsl.exe -d $Distro -e chmod +x $runnerWsl 2>$null | Out-Null
} finally {
  $ErrorActionPreference = $chmodPrev
}

$poll = Invoke-WslBashFile -DistroName $Distro -BashFileWsl $runnerWsl -Label "GATES_REF_POLL"
$pollText = [string]$poll.Text
$pollEc = [int]$poll.ExitCode
Write-Output $pollText
Write-Output ("POLL_WSL_EXIT=" + $pollEc)

# Fail closed: non-zero WSL exit must NOT print PASS / SKIP_NOTHING_NEW.
if ($pollEc -ne 0) {
  Write-Output "RICK_GATES_REF_POLL=FAIL"
  Write-Output "BLOCKER=POLL_WSL_NONZERO"
  Write-Output ("POLL_WSL_EXIT=" + $pollEc)
  exit 2
}

$needDispatch = $pollText -match 'AUTO_DISPATCH_NEEDED=YES'
if ($needDispatch) {
  Write-Output "AUTO_DISPATCH_NEEDED=YES"
} else {
  Write-Output "AUTO_DISPATCH_NEEDED=NO"
}

function Write-RickPollHeartbeat {
  $dir = Join-Path $HermesHome "rick-gates-ref-poll"
  if (-not (Test-Path -LiteralPath $dir)) {
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
  }
  $json = '{"ok":true,"at":"' + ([DateTime]::UtcNow.ToString("o")) + '"}'
  $path = Join-Path $dir "HEARTBEAT.json"
  $utf8 = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($path, $json, $utf8)
  Write-Output "POLL_HEARTBEAT=YES"
}

function Invoke-RickPhoneAlertWatch {
  try {
    $tool = $null
    foreach ($c in @(
      (Join-Path $HermesHome "scripts\rick-phone-alert-watch.mjs"),
      (Join-Path $desktopScripts "rick-phone-alert-watch.mjs"),
      (Join-Path $PSScriptRoot "rick-phone-alert-watch.mjs")
    )) {
      if (Test-Path -LiteralPath $c) { $tool = $c; break }
    }
    if (-not $tool) {
      Write-Output "PHONE_ALERT_WATCH=NO_TOOL"
      return
    }
    $wsl = Convert-WinPathToWsl -WinPath $tool -DistroName $Distro
    if (-not $wsl) {
      Write-Output "PHONE_ALERT_WATCH=NO_PATH"
      return
    }
    $prev = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
      $out = & wsl.exe -d $Distro -e timeout --kill-after=5s 60s node $wsl 2>&1
      $watchEc = $LASTEXITCODE
      foreach ($line in @($out)) { Write-Output $line }
      if ($watchEc -ne 0) { Write-Output ("PHONE_ALERT_WATCH=FAIL exit=" + $watchEc) }
    } finally {
      $ErrorActionPreference = $prev
    }
  } catch {
    Write-Output "PHONE_ALERT_WATCH=ERROR"
  }
}

function Invoke-RickNtfyWatch {
  try {
    $tool = $null
    foreach ($c in @(
      (Join-Path $HermesHome "scripts\rick-ntfy-watch.mjs"),
      (Join-Path $desktopScripts "rick-ntfy-watch.mjs"),
      (Join-Path $PSScriptRoot "rick-ntfy-watch.mjs")
    )) {
      if (Test-Path -LiteralPath $c) { $tool = $c; break }
    }
    if (-not $tool) {
      Write-Output "NTFY_WATCH=FAIL_TOOL_MISSING"
      return
    }
    $wsl = Convert-WinPathToWsl -WinPath $tool -DistroName $Distro
    if (-not $wsl) {
      Write-Output "NTFY_WATCH=SKIP_PATH"
      return
    }
    $prev = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
      $out = & wsl.exe -d $Distro -e timeout --kill-after=5s 60s node $wsl 2>&1
      $watchEc = $LASTEXITCODE
      foreach ($line in @($out)) { Write-Output $line }
      if ($watchEc -ne 0) { Write-Output ("NTFY_WATCH=FAIL exit=" + $watchEc) }
    } finally {
      $ErrorActionPreference = $prev
    }
  } catch {
    Write-Output "NTFY_WATCH=SKIP_ERROR"
  }
}

function Complete-RickPollAlerts {
  Write-RickPollHeartbeat
  Invoke-RickNtfyWatch
  Invoke-RickPhoneAlertWatch
}

if ($SkipAutoDispatch) {
  Complete-RickPollAlerts
  Write-Output "AUTO_DISPATCH_SKIPPED=YES"
  Write-Output "RICK_GATES_REF_POLL=PASS"
  exit 0
}

function Invoke-RickDiscordMaintenance {
  $jobs = @(
    @{ Name = "rick-discord-self-heal.ps1"; Label = "DISCORD_SELF_HEAL" },
    @{ Name = "rick-discord-daily-summary.ps1"; Label = "DISCORD_DAILY_SUMMARY" }
  )
  foreach ($item in $jobs) {
    $tool = $null
    foreach ($c in @(
      (Join-Path $HermesHome ("scripts\" + $item.Name)),
      (Join-Path $desktopScripts $item.Name),
      (Join-Path $PSScriptRoot $item.Name)
    )) {
      if (Test-Path -LiteralPath $c) { $tool = $c; break }
    }
    if (-not $tool) {
      Write-Output "DISCORD_MIRROR=OPTIONAL"
      Write-Output ($item.Label + "=SKIP_MISSING")
      continue
    }
    Write-Output ($item.Label + "_TOOL=" + $tool)
    $mPrev = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
      & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $tool -HermesHome $HermesHome
      $mEc = $LASTEXITCODE
    } finally {
      $ErrorActionPreference = $mPrev
    }
    Write-Output ($item.Label + "_EXIT=" + $mEc)
  }
}
Invoke-RickDiscordMaintenance

if (-not $needDispatch) {
  Complete-RickPollAlerts
  Write-Output "RICK_GATES_REF_POLL=PASS"
  Write-Output "AUTO_DISPATCH=SKIP_NOTHING_NEW"
  exit 0
}

# Prefer Hermes scripts (scheduled path), then Desktop runtime, then PSScriptRoot.
$adToolCandidates = @(
  (Join-Path $HermesHome "scripts\rick-discord-auto-dispatch-gates.ps1"),
  (Join-Path $desktopScripts "rick-discord-auto-dispatch-gates.ps1"),
  (Join-Path $PSScriptRoot "rick-discord-auto-dispatch-gates.ps1"),
  (Join-Path (Split-Path -Parent $PSScriptRoot) "scripts\rick-discord-auto-dispatch-gates.ps1")
)
$adTool = $null
foreach ($c in $adToolCandidates) {
  if (Test-Path -LiteralPath $c) { $adTool = $c; break }
}
if (-not $adTool) {
  Write-Output "AUTO_DISPATCH=FAIL"
  Write-Output "BLOCKER=AUTO_DISPATCH_TOOL_MISSING"
  Write-Output ("HINT=expected rick-discord-auto-dispatch-gates.ps1 under HermesHome\scripts or " + $desktopScripts)
  Write-Output "RICK_GATES_REF_POLL=FAIL"
  exit 2
}

$adWt = ($CanonicalLinuxRepo.TrimEnd('/') + "/.rick-controller-wake-run")
Write-Output ("GATE_AUTO_DISPATCH_TOOL=" + $adTool)
$adPrev = $ErrorActionPreference
$ErrorActionPreference = "Continue"
try {
  & powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File $adTool `
    -HermesHome $HermesHome `
    -CanonicalLinuxRepo $CanonicalLinuxRepo `
    -WakeWorktree $adWt `
    -Distro $Distro
  $adEc = $LASTEXITCODE
} finally {
  $ErrorActionPreference = $adPrev
}
Write-Output ("GATE_AUTO_DISPATCH_EXIT=" + $adEc)
if ($adEc -ne 0) {
  Write-Output "DISCORD_MIRROR=OPTIONAL"
  Write-Output "AUTO_DISPATCH_NONZERO_IGNORED=YES"
}
Complete-RickPollAlerts
Write-Output "RICK_GATES_REF_POLL=PASS"
exit 0
