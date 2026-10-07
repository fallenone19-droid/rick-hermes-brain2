#Requires -Version 5.1
<#
.SYNOPSIS
  Event-driven Rick controller wake consumer (ONE-SHOT).

.DESCRIPTION
  Invoked after Discord APPROVED_NOT_EXECUTED or at a durable 10-minute
  foreground-wait deadline (schtasks ONCE), or on activate/startup reconcile.

  CONTROLLER_WAKE_CONSUMER = YES
  CONTROLLER_WAKE_CONSUMER_MODEL = EVENT_DRIVEN_FILE_WAKE_PLUS_ONESHOT_DEADLINE
  HOURLY_UNATTENDED_POLLING = OFF
  WAKE_TRIGGER_IS_NOT_AUTHORITY = YES
  AUTHORITY = DURABLE_APPROVED_GATE
  SLEEP_600_FORBIDDEN = YES
  REQUIRES_TOKEN = NO
  AUTHORIZES_ACTIONS = NO
  MERGE_AUTHORIZED = NO

  Does NOT create a second roadmap controller. Runs the authoritative
  park-continue / reconcile tick once against the WSL canonical repo.
#>
param(
  [ValidateSet("park-continue", "reconcile", "arm-deadline", "cancel-deadline")]
  [string]$Mode = "park-continue",

  [string]$Reason = "CONTROLLER_WAKE_REQUESTED",

  [string]$GateId = "",

  [string]$TaskId = "",

  [string]$DeadlineAt = "",

  [string]$DispatchedAt = "",

  [string]$Distro = "Ubuntu",

  [string]$CanonicalRepo = ""
)

$ErrorActionPreference = "Continue"
$HermesHome = Join-Path $env:LOCALAPPDATA "hermes"
$LockDir = Join-Path $HermesHome "rick-controller-wake-locks"
$LogDir = Join-Path $HermesHome "rick-controller-wake-logs"
New-Item -ItemType Directory -Force -Path $LockDir | Out-Null
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null

function Write-WakeLine {
  param([string]$Line)
  $stamp = Get-Date -Format "yyyy-MM-ddTHH:mm:ss.fffZ"
  $text = "[$stamp] $Line"
  Write-Host $text
  try {
    Add-Content -LiteralPath (Join-Path $LogDir "wake-once.log") -Value $text -Encoding UTF8
  } catch { }
}

if (-not $CanonicalRepo) {
  if ($env:RICK_CANONICAL_LINUX_REPO) { $CanonicalRepo = $env:RICK_CANONICAL_LINUX_REPO }
  else { $CanonicalRepo = "/home/omni/rick-hermes-brain2" }
}

Write-WakeLine "CONTROLLER_WAKE_CONSUMER=YES mode=$Mode reason=$Reason gate=$GateId"
Write-WakeLine "HOURLY_UNATTENDED_POLLING=OFF WAKE_TRIGGER_IS_NOT_AUTHORITY=YES"

# ---- arm / cancel deadline (Windows Task Scheduler one-shot) ----
function Get-RickSchtaskName {
  param([string]$Id)
  if (-not $Id) { return "RickControllerWake_unknown" }
  $safe = ($Id -replace '[^a-zA-Z0-9_]', '_')
  return "RickControllerWake_$safe"
}

function Arm-RickSchtaskOnce {
  param(
    [string]$Id,
    [string]$WhenIso
  )
  if (-not $Id -or -not $WhenIso) {
    Write-WakeLine "ARM_DEADLINE=SKIP missing gate/deadline"
    return $false
  }
  $dt = [datetime]::Parse([string]$WhenIso, $null, [System.Globalization.DateTimeStyles]::RoundtripKind)
  # schtasks uses local time
  $local = $dt.ToLocalTime()
  # If already past, invoke park-continue immediately instead of scheduling.
  if ($local -le (Get-Date).AddSeconds(15)) {
    Write-WakeLine "ARM_DEADLINE=OVERDUE_IMMEDIATE gate=$Id"
    return $false
  }
  $tn = Get-RickSchtaskName -Id $Id
  $self = $PSCommandPath
  if (-not $self) { $self = $MyInvocation.MyCommand.Path }
  $tr = "powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$self`" -Mode park-continue -Reason HUMAN_GATE_FOREGROUND_WAIT_EXPIRED -GateId $Id"
  $st = $local.ToString("HH:mm")
  $sd = $local.ToString("MM/dd/yyyy")
  # Remove prior task (idempotent)
  & schtasks.exe /Delete /TN $tn /F 2>$null | Out-Null
  $create = & schtasks.exe /Create /TN $tn /TR $tr /SC ONCE /ST $st /SD $sd /F 2>&1
  $code = $LASTEXITCODE
  Write-WakeLine "ARM_DEADLINE_SCHTASKS exit=$code tn=$tn st=$st sd=$sd detail=$create"
  return ($code -eq 0)
}

function Cancel-RickSchtaskOnce {
  param([string]$Id)
  if (-not $Id) { return }
  $tn = Get-RickSchtaskName -Id $Id
  & schtasks.exe /Delete /TN $tn /F 2>$null | Out-Null
  Write-WakeLine "CANCEL_DEADLINE_SCHTASKS tn=$tn"
}

if ($Mode -eq "arm-deadline") {
  $armed = Arm-RickSchtaskOnce -Id $GateId -WhenIso $DeadlineAt
  # Also persist durable arm JSON under Hermes for restart reconciliation.
  $armsDir = Join-Path $HermesHome "rick-controller-deadline-arms"
  New-Item -ItemType Directory -Force -Path $armsDir | Out-Null
  $sha = [System.Security.Cryptography.SHA256]::Create()
  $bytes = [System.Text.Encoding]::UTF8.GetBytes("deadline|$GateId")
  $hex = ($sha.ComputeHash($bytes) | ForEach-Object { $_.ToString("x2") }) -join ""
  $armId = "cda_" + $hex.Substring(0, 16)
  $armObj = [ordered]@{
    schemaVersion = 1
    kind = "controller_deadline_arm_v1"
    arm_id = $armId
    gate_id = $GateId
    task_id = $(if ($TaskId) { $TaskId } else { $null })
    dispatched_at = $(if ($DispatchedAt) { $DispatchedAt } else { (Get-Date).ToUniversalTime().ToString("o") })
    foreground_wait_deadline_at = $DeadlineAt
    status = "ARMED"
    created_at = (Get-Date).ToUniversalTime().ToString("o")
    fired_at = $null
    acked_at = $null
    cancelled_at = $null
    cancel_reason = $null
    wake_event_id = $null
    authority = "NOTIFICATION_ONLY_NOT_AUTHORITY"
    walls = @{
      businessOperationsGate = "CLOSED"
      liveAuthorityDecisionD = "NOT_AUTHORIZED"
      authorityExpansion = "NO"
      hourlyUnattendedPolling = "OFF"
      sleep600Forbidden = "YES"
    }
    windows_schtasks_armed = $armed
  }
  $armPath = Join-Path $armsDir ($armId + ".json")
  ($armObj | ConvertTo-Json -Depth 6) + "`n" | Set-Content -LiteralPath $armPath -Encoding UTF8
  Write-WakeLine "DURABLE_DEADLINE_ARM=$armPath schtasks=$armed"
  if (-not $armed) {
    # Overdue: fall through to park-continue immediately
    $Mode = "park-continue"
    $Reason = "HUMAN_GATE_FOREGROUND_WAIT_EXPIRED"
  } else {
    Write-Output "CONTROLLER_WAKE_CONSUMER=YES"
    Write-Output "ARM_DEADLINE=PASS"
    exit 0
  }
}

if ($Mode -eq "cancel-deadline") {
  Cancel-RickSchtaskOnce -Id $GateId
  Write-Output "CONTROLLER_WAKE_CONSUMER=YES"
  Write-Output "CANCEL_DEADLINE=PASS"
  exit 0
}

# ---- single-flight lock (duplicate wake safe) ----
$lockName = "rick-controller-wake-once"
$lockPath = Join-Path $LockDir ($lockName + ".lock")
$lockTaken = $false
try {
  $fs = [System.IO.File]::Open($lockPath, [System.IO.FileMode]::OpenOrCreate, [System.IO.FileAccess]::ReadWrite, [System.IO.FileShare]::None)
  $lockTaken = $true
} catch {
  Write-WakeLine "WAKE_ALREADY_RUNNING=YES (lock busy) — idempotent skip"
  Write-Output "CONTROLLER_WAKE_CONSUMER=YES"
  Write-Output "WAKE_ALREADY_RUNNING=YES"
  Write-Output "DUPLICATE_WAKE_IGNORED=YES"
  exit 0
}

try {
  # Resolve Windows Hermes paths into WSL via wslpath
  $gateWin = Join-Path $HermesHome "rick-discord-human-gates"
  $wakeWin = Join-Path $HermesHome "rick-controller-wake-inbox"
  $wakeProcWin = Join-Path $HermesHome "rick-controller-wake-processed"
  $armsWin = Join-Path $HermesHome "rick-controller-deadline-arms"
  $waitWin = Join-Path $HermesHome "rick-waiting-tasks"
  $ctrlWin = Join-Path $HermesHome "AUTONOMOUS_CONTROLLER.json"
  New-Item -ItemType Directory -Force -Path $gateWin, $wakeWin, $wakeProcWin, $armsWin, $waitWin | Out-Null

  function Convert-ToWslPath {
    param([string]$WinPath)
    $prev = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
      $out = & wsl.exe -d $Distro -e wslpath -a $WinPath 2>$null
      $code = $LASTEXITCODE
      if ($null -eq $code) { $code = -1 } else { $code = [int]$code }
      if ($code -ne 0 -or -not $out) { return $null }
      return ([string]$out).Trim()
    } finally {
      $ErrorActionPreference = $prev
    }
  }

  $gateWsl = Convert-ToWslPath -WinPath $gateWin
  $wakeWsl = Convert-ToWslPath -WinPath $wakeWin
  $wakeProcWsl = Convert-ToWslPath -WinPath $wakeProcWin
  $armsWsl = Convert-ToWslPath -WinPath $armsWin
  $waitWsl = Convert-ToWslPath -WinPath (Join-Path $waitWin "WAITING_TASKS.json")
  $ctrlWsl = Convert-ToWslPath -WinPath $ctrlWin
  $hermesWsl = Convert-ToWslPath -WinPath $HermesHome
  $localAppWsl = Convert-ToWslPath -WinPath $env:LOCALAPPDATA

  if (-not $gateWsl -or -not $wakeWsl -or -not $hermesWsl) {
    Write-WakeLine "WSL_PATH_BRIDGE_FAILED"
    Write-Output "CONTROLLER_WAKE_CONSUMER=YES"
    Write-Output "WAKE_RESULT=FAIL"
    Write-Output "FAILURE_CLASS=WSL_PATH_BRIDGE_FAILED"
    exit 2
  }

  # Write a discrete runner script into Hermes (NO bash -lc compound string)
  $runnerWin = Join-Path $HermesHome "rick-controller-wake-once-runner.sh"
  $cliArgs = if ($Mode -eq "reconcile") { "reconcile" } else { "park-continue --reason $Reason" }
  if ($GateId -and $Mode -ne "reconcile") { $cliArgs = "$cliArgs --gate-id $GateId" }

  $lines = @(
    "#!/usr/bin/env bash",
    "set -euo pipefail",
    "REPO=`"$CanonicalRepo`"",
    "cd `"`$REPO`"",
    "test -f scripts/rick-autonomous-controller-cli.ts",
    "export HERMES_HOME=`"$hermesWsl`"",
    "export LOCALAPPDATA=`"$localAppWsl`"",
    "export RICK_DISCORD_HUMAN_GATE_DIR=`"$gateWsl`"",
    "export RICK_CONTROLLER_WAKE_INBOX=`"$wakeWsl`"",
    "export RICK_CONTROLLER_WAKE_PROCESSED=`"$wakeProcWsl`"",
    "export RICK_CONTROLLER_DEADLINE_ARMS=`"$armsWsl`"",
    "export RICK_WAITING_TASKS_PATH=`"$waitWsl`"",
    "export RICK_AUTONOMOUS_CONTROLLER_PATH=`"$ctrlWsl`"",
    "export RICK_CONTROLLER_USE_HERMES_STATE=1",
    "npx --yes tsx scripts/rick-autonomous-controller-cli.ts $cliArgs"
  )
  ($lines -join "`n") + "`n" | Set-Content -LiteralPath $runnerWin -Encoding UTF8

  $runnerWsl = Convert-ToWslPath -WinPath $runnerWin
  if (-not $runnerWsl) {
    Write-WakeLine "RUNNER_WSLPATH_FAILED"
    exit 2
  }

  # Ensure executable + run via wsl -e bash <script> (approved discrete pattern)
  & wsl.exe -d $Distro -e chmod +x $runnerWsl 2>$null | Out-Null
  $stdoutFile = Join-Path $LogDir ("wake-" + (Get-Date -Format "yyyyMMddHHmmss") + ".out.txt")
  $stderrFile = Join-Path $LogDir ("wake-" + (Get-Date -Format "yyyyMMddHHmmss") + ".err.txt")
  $prevEap = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    & wsl.exe -d $Distro -e bash $runnerWsl 1> $stdoutFile 2> $stderrFile
    $code = $LASTEXITCODE
    if ($null -eq $code) { $code = -1 } else { $code = [int]$code }
  } finally {
    $ErrorActionPreference = $prevEap
  }

  Write-WakeLine "WAKE_CLI_EXIT=$code stdout=$stdoutFile stderr=$stderrFile"
  Write-Output "CONTROLLER_WAKE_CONSUMER=YES"
  Write-Output "CONTROLLER_WAKE_CONSUMER_MODEL=EVENT_DRIVEN_FILE_WAKE_PLUS_ONESHOT_DEADLINE"
  Write-Output "CONTROLLER_PROCESS_ACTIVE=YES"
  Write-Output "HOURLY_UNATTENDED_POLLING=OFF"
  Write-Output "WAKE_TRIGGER_IS_NOT_AUTHORITY=YES"
  Write-Output ("WAKE_MODE=" + $Mode)
  Write-Output ("WAKE_REASON=" + $Reason)
  Write-Output ("WAKE_CLI_EXIT=" + $code)
  Write-Output ("WAKE_STDOUT=" + $stdoutFile)
  if ($code -ne 0) {
    Write-Output "WAKE_RESULT=FAIL"
    exit $code
  }
  Write-Output "WAKE_RESULT=PASS"
  exit 0
} finally {
  if ($lockTaken -and $fs) {
    try { $fs.Close() } catch { }
    try { $fs.Dispose() } catch { }
  }
}
