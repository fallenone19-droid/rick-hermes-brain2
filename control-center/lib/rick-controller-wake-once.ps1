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

  Runs authoritative park-continue / reconcile against VERIFIED origin/main
  (not a stale WSL worktree HEAD). Sync export uses origin/main; this must too.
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

# PS5.1 / .NET Framework-safe native invoke: Process.ExitCode is the ONLY authority.
# Does NOT use call-operator (&) + 2> (NativeCommandError / LASTEXITCODE pollution).
# Does NOT use Start-Process -ArgumentList for wsl.exe (known argv divergence).
# Does NOT use ProcessStartInfo.ArgumentList (.NET Core only; absent on PS5.1/.NET Framework).
# Uses ProcessStartInfo.Arguments (single quoted string) + ReadToEndAsync drain
# (no DataReceivedEventHandler scriptblocks: thread-unsafe in Windows PowerShell 5.1).
# stdout != authority; stderr != authority; Process.ExitCode = authority.
function Invoke-NativeCaptured {
  param(
    [Parameter(Mandatory = $true)][string]$FilePath,
    [Parameter(Mandatory = $true)][string[]]$NativeArgs,
    [Parameter(Mandatory = $true)][string]$StdoutPath,
    [Parameter(Mandatory = $true)][string]$StderrPath,
    [string]$NativeKind = "NATIVE"
  )
  $ARGUMENT_MODE = "PROCESSSTARTINFO_ARGUMENTS_STRING_PS51"
  Write-WakeLine ("NATIVE_PROCESS_ATTEMPT=START NATIVE_PROCESS_KIND=" + $NativeKind + " EXECUTABLE=" + $FilePath + " ARGUMENT_MODE=" + $ARGUMENT_MODE)

  # Refuse .NET Core-only ArgumentList API even if host exposes it (pwsh).
  $psiType = [System.Diagnostics.ProcessStartInfo]
  $argListProp = $psiType.GetProperty("ArgumentList")
  if ($null -ne $argListProp) {
    Write-WakeLine "PROCESSSTARTINFO_ARGUMENTLIST_PRESENT_ON_HOST=YES (ignored; PS5.1 path uses Arguments string only)"
  } else {
    Write-WakeLine "PROCESSSTARTINFO_ARGUMENTLIST_PRESENT_ON_HOST=NO (expected on Windows PowerShell 5.1 / .NET Framework)"
  }

  $quoted = New-Object System.Collections.Generic.List[string]
  foreach ($a in $NativeArgs) {
    $s = [string]$a
    if ($s -match '[\s"]') {
      $escaped = $s -replace '\\', '\\' -replace '"', '\"'
      [void]$quoted.Add('"' + $escaped + '"')
    } else {
      [void]$quoted.Add($s)
    }
  }
  $argLine = [string]::Join(' ', $quoted)

  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $FilePath
  $psi.Arguments = $argLine
  $psi.UseShellExecute = $false
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  $psi.CreateNoWindow = $true
  try {
    $wd = (Get-Location -ErrorAction SilentlyContinue).Path
    if ($wd) { $psi.WorkingDirectory = $wd }
  } catch { }

  $p = New-Object System.Diagnostics.Process
  $p.StartInfo = $psi
  $utf8NoBom = New-Object System.Text.UTF8Encoding $false
  try { [System.IO.File]::WriteAllText($StdoutPath, "", $utf8NoBom) } catch { }
  try { [System.IO.File]::WriteAllText($StderrPath, "", $utf8NoBom) } catch { }

  $didStart = $false
  try {
    $started = $p.Start()
    if (-not $started) {
      Write-WakeLine ("NATIVE_PROCESS_STARTED=NO FAILURE_CLASS=NATIVE_PROCESS_START_RETURNED_FALSE NATIVE_PROCESS_KIND=" + $NativeKind)
      throw "NATIVE_PROCESS_START_RETURNED_FALSE"
    }
    $didStart = $true
    Write-WakeLine ("NATIVE_PROCESS_STARTED=YES PID=" + $p.Id + " NATIVE_PROCESS_KIND=" + $NativeKind)

    # .NET Framework 4.5+ (PS5.1 host): async drain avoids pipe deadlock without
    # PowerShell DataReceivedEventHandler scriptblocks on threadpool threads.
    $outTask = $p.StandardOutput.ReadToEndAsync()
    $errTask = $p.StandardError.ReadToEndAsync()
    $p.WaitForExit()
    $outText = [string]$outTask.Result
    $errText = [string]$errTask.Result
    $code = [int]$p.ExitCode
    Write-WakeLine ("NATIVE_PROCESS_EXIT_CODE=" + $code + " NATIVE_PROCESS_KIND=" + $NativeKind)
    [System.IO.File]::WriteAllText($StdoutPath, $outText, $utf8NoBom)
    [System.IO.File]::WriteAllText($StderrPath, $errText, $utf8NoBom)
    try { $p.Close() } catch { }
    return $code
  } catch {
    $errType = $_.Exception.GetType().FullName
    $errMsg = [string]$_.Exception.Message
    if ($errMsg.Length -gt 300) { $errMsg = $errMsg.Substring(0, 300) }
    $errMsg = $errMsg -replace '[A-Za-z0-9_\-]{20,}\.[A-Za-z0-9_\-]{10,}', '[REDACTED]'
    if ($didStart) {
      Write-WakeLine ("FAILURE_CLASS=NATIVE_PROCESS_IO_EXCEPTION NATIVE_PROCESS_KIND=" + $NativeKind + " ERROR_TYPE=" + $errType + " ERROR_MESSAGE=" + $errMsg)
    } else {
      Write-WakeLine ("NATIVE_PROCESS_STARTED=NO FAILURE_CLASS=NATIVE_PROCESS_START_EXCEPTION NATIVE_PROCESS_KIND=" + $NativeKind + " ERROR_TYPE=" + $errType + " ERROR_MESSAGE=" + $errMsg)
    }
    try { $p.Dispose() } catch { }
    throw
  }
}

function Write-Utf8NoBomLfFile {
  param([string]$Path, [string]$Content)
  # PS 5.1 Set-Content -Encoding UTF8 writes BOM + CRLF - breaks bash shebang.
  $normalized = ($Content -replace "`r`n", "`n") -replace "`r", "`n"
  if (-not $normalized.EndsWith("`n")) { $normalized = $normalized + "`n" }
  $utf8 = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($Path, $normalized, $utf8)
}

if (-not $CanonicalRepo) {
  if ($env:RICK_CANONICAL_LINUX_REPO) { $CanonicalRepo = $env:RICK_CANONICAL_LINUX_REPO }
  else { $CanonicalRepo = "/home/omni/rick-hermes-brain2" }
}

$ExpectedCommit = ""
if ($env:RICK_CANONICAL_COMMIT -and ($env:RICK_CANONICAL_COMMIT -match '^[0-9a-f]{40}$')) {
  $ExpectedCommit = $env:RICK_CANONICAL_COMMIT.ToLowerInvariant()
} else {
  $stampCandidates = @(
    (Join-Path $env:LOCALAPPDATA "Rick\RICK_LAST_SYNC_COMMIT.txt"),
    (Join-Path $HermesHome "RICK_INSTALLED_COMMIT.txt")
  )
  foreach ($sc in $stampCandidates) {
    if (Test-Path -LiteralPath $sc) {
      $raw = ((Get-Content -LiteralPath $sc -Raw) -replace '\s', '').ToLowerInvariant()
      if ($raw -match '^[0-9a-f]{40}$') { $ExpectedCommit = $raw; break }
    }
  }
}

Write-WakeLine "CONTROLLER_WAKE_CONSUMER=YES mode=$Mode reason=$Reason gate=$GateId"
Write-WakeLine "HOURLY_UNATTENDED_POLLING=OFF WAKE_TRIGGER_IS_NOT_AUTHORITY=YES"
Write-WakeLine "CANONICAL_REPO=$CanonicalRepo EXPECTED_COMMIT=$ExpectedCommit"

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
  $local = $dt.ToLocalTime()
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
  Write-WakeLine "WAKE_ALREADY_RUNNING=YES (lock busy) - idempotent skip"
  Write-Output "CONTROLLER_WAKE_CONSUMER=YES"
  Write-Output "WAKE_ALREADY_RUNNING=YES"
  Write-Output "DUPLICATE_WAKE_IGNORED=YES"
  exit 0
}

try {
  $gateWin = Join-Path $HermesHome "rick-discord-human-gates"
  $wakeWin = Join-Path $HermesHome "rick-controller-wake-inbox"
  $wakeProcWin = Join-Path $HermesHome "rick-controller-wake-processed"
  $armsWin = Join-Path $HermesHome "rick-controller-deadline-arms"
  $waitWin = Join-Path $HermesHome "rick-waiting-tasks"
  $ctrlWin = Join-Path $HermesHome "AUTONOMOUS_CONTROLLER.json"
  # FAC durable worker/orchestrator stores (must cross Windows -> WSL -> Node)
  $roadmapWin = Join-Path $HermesHome "rick-roadmap-tasks"
  $roadmapFileWin = Join-Path $roadmapWin "ROADMAP_TASKS.json"
  $workerJobsWin = Join-Path $HermesHome "rick-worker-jobs"
  $schedEventsWin = Join-Path $HermesHome "rick-scheduler-events"
  $mergeReceiptsWin = Join-Path $HermesHome "rick-merge-receipts"
  New-Item -ItemType Directory -Force -Path $gateWin, $wakeWin, $wakeProcWin, $armsWin, $waitWin, $roadmapWin, $workerJobsWin, $schedEventsWin, $mergeReceiptsWin | Out-Null
  if (-not (Test-Path -LiteralPath $roadmapFileWin)) {
    # Minimal valid ledger so path exists; CLI fail-closed still requires env pin.
    $emptyObj = [ordered]@{
      schemaVersion = 1
      kind = "roadmap_task_ledger_v1"
      tasks = @()
      hourly_unattended_polling = "OFF"
      liveness_invariant_enforced = "YES"
      updated_at = (Get-Date).ToUniversalTime().ToString("o")
    }
    $utf8 = New-Object System.Text.UTF8Encoding $false
    [System.IO.File]::WriteAllText($roadmapFileWin, (($emptyObj | ConvertTo-Json -Depth 4) + "`n"), $utf8)
  }

  function Convert-ToWslPath {
    param([string]$WinPath)
    $tmpOut = Join-Path $env:TEMP ("rick-wslpath-out-" + [guid]::NewGuid().ToString("n") + ".txt")
    $tmpErr = Join-Path $env:TEMP ("rick-wslpath-err-" + [guid]::NewGuid().ToString("n") + ".txt")
    try {
      $code = Invoke-NativeCaptured -FilePath "wsl.exe" -NativeArgs @("-d", $Distro, "-e", "wslpath", "-a", $WinPath) -StdoutPath $tmpOut -StderrPath $tmpErr -NativeKind "WSL_PATH_BRIDGE"
      if ($code -ne 0) { return $null }
      if (-not (Test-Path -LiteralPath $tmpOut)) { return $null }
      $out = [System.IO.File]::ReadAllText($tmpOut).Trim()
      if (-not $out) { return $null }
      return $out
    } finally {
      Remove-Item -LiteralPath $tmpOut, $tmpErr -Force -ErrorAction SilentlyContinue
    }
  }

  # Prove WSL starts before path bridge (ExitCode authority; stderr ignored if exit 0).
  # First native helper call: must leave durable START/STARTED/EXIT or START_EXCEPTION evidence.
  Write-WakeLine "BEFORE_FIRST_NATIVE_HELPER=WSL_INVOCATION_PROBE"
  $probeOut = Join-Path $env:TEMP ("rick-wsl-probe-out-" + [guid]::NewGuid().ToString("n") + ".txt")
  $probeErr = Join-Path $env:TEMP ("rick-wsl-probe-err-" + [guid]::NewGuid().ToString("n") + ".txt")
  $wslProbeCode = -1
  try {
    $wslProbeCode = Invoke-NativeCaptured -FilePath "wsl.exe" -NativeArgs @("-d", $Distro, "-e", "true") -StdoutPath $probeOut -StderrPath $probeErr -NativeKind "WSL_INVOCATION_PROBE"
  } catch {
    Write-WakeLine ("WSL_INVOCATION_PROBE=EXCEPTION " + $_.Exception.GetType().FullName + " " + $_.Exception.Message)
    Write-Output "CONTROLLER_WAKE_CONSUMER=YES"
    Write-Output "WAKE_RESULT=FAIL"
    Write-Output "FAILURE_CLASS=NATIVE_PROCESS_START_EXCEPTION"
    Write-Output ("ERROR_TYPE=" + $_.Exception.GetType().FullName)
    exit 2
  } finally {
    Remove-Item -LiteralPath $probeOut, $probeErr -Force -ErrorAction SilentlyContinue
  }
  Write-WakeLine "WSL_INVOCATION_PROBE exit=$wslProbeCode"
  Write-Output ("WSL_INVOCATION_PROBE_EXIT=" + $wslProbeCode)
  if ($wslProbeCode -ne 0) {
    Write-Output "CONTROLLER_WAKE_CONSUMER=YES"
    Write-Output "WAKE_RESULT=FAIL"
    Write-Output "FAILURE_CLASS=WSL_INVOCATION_FAILED"
    exit 2
  }

  $gateWsl = Convert-ToWslPath -WinPath $gateWin
  $wakeWsl = Convert-ToWslPath -WinPath $wakeWin
  $wakeProcWsl = Convert-ToWslPath -WinPath $wakeProcWin
  $armsWsl = Convert-ToWslPath -WinPath $armsWin
  $waitWsl = Convert-ToWslPath -WinPath (Join-Path $waitWin "WAITING_TASKS.json")
  $ctrlWsl = Convert-ToWslPath -WinPath $ctrlWin
  $roadmapWsl = Convert-ToWslPath -WinPath $roadmapFileWin
  $workerJobsWsl = Convert-ToWslPath -WinPath $workerJobsWin
  $schedEventsWsl = Convert-ToWslPath -WinPath $schedEventsWin
  $mergeReceiptsWsl = Convert-ToWslPath -WinPath $mergeReceiptsWin
  $hermesWsl = Convert-ToWslPath -WinPath $HermesHome
  $localAppWsl = Convert-ToWslPath -WinPath $env:LOCALAPPDATA

  if (-not $gateWsl -or -not $wakeWsl -or -not $hermesWsl -or -not $roadmapWsl -or -not $workerJobsWsl -or -not $schedEventsWsl) {
    Write-WakeLine "WSL_PATH_BRIDGE_FAILED"
    Write-Output "CONTROLLER_WAKE_CONSUMER=YES"
    Write-Output "WAKE_RESULT=FAIL"
    Write-Output "FAILURE_CLASS=WSL_PATH_BRIDGE_FAILED"
    if (-not $roadmapWsl) { Write-Output "FAILURE_CLASS=MISSING_ROADMAP_CONFIG" }
    exit 2
  }
  Write-Output ("RICK_ROADMAP_TASKS_PATH=" + $roadmapFileWin)
  Write-Output ("RICK_ROADMAP_TASKS_PATH_WSL=" + $roadmapWsl)
  Write-Output ("RICK_WORKER_JOBS_DIR=" + $workerJobsWin)
  Write-Output ("RICK_SCHEDULER_EVENTS_DIR=" + $schedEventsWin)
  Write-Output "FAC_WAKE_ENV_CONTRACT=PINNED"

  Write-Output ("PR417_GATE_SOURCE_DIR=" + $gateWin)
  Write-Output ("PR417_GATE_SOURCE_WSL=" + $gateWsl)

  $cliArgs = if ($Mode -eq "reconcile") { "reconcile" } else { "park-continue --reason $Reason" }
  if ($GateId -and $Mode -ne "reconcile") { $cliArgs = "$cliArgs --gate-id $GateId" }

  $expectedExport = if ($ExpectedCommit) { $ExpectedCommit } else { "" }

  # Runner: fetch origin/main, run from detached worktree at that SHA (not stale HEAD).
  # LF + UTF-8 no BOM (Write-Utf8NoBomLfFile).
  $runnerBody = @"
#!/usr/bin/env bash
set -euo pipefail
REPO="$CanonicalRepo"
EXPECTED="$expectedExport"
test -d "`$REPO"
test -d "`$REPO/.git"
# -q: git progress goes to stderr by default; quiet avoids PS5.1 NativeCommandError noise
# Exit codes remain authoritative (set -e).
git -C "`$REPO" fetch -q origin main
ORIGIN_MAIN=`$(git -C "`$REPO" rev-parse refs/remotes/origin/main | tr 'A-F' 'a-f' | tr -d '[:space:]')
echo "ORIGIN_MAIN=`$ORIGIN_MAIN"
if [ -n "`$EXPECTED" ] && [ "`$EXPECTED" != "`$ORIGIN_MAIN" ]; then
  echo "FAILURE_CLASS=CANONICAL_COMMIT_MISMATCH expected=`$EXPECTED origin_main=`$ORIGIN_MAIN" >&2
  exit 3
fi
RUN_WT="`$REPO/.rick-controller-wake-run"
if [ -d "`$RUN_WT" ]; then
  git -C "`$REPO" worktree remove --force "`$RUN_WT" 2>/dev/null || rm -rf "`$RUN_WT"
fi
git -C "`$REPO" -c advice.detachedHead=false worktree add --detach "`$RUN_WT" "`$ORIGIN_MAIN"
if [ ! -d "`$RUN_WT/node_modules" ] && [ -d "`$REPO/node_modules" ]; then
  ln -sfn "`$REPO/node_modules" "`$RUN_WT/node_modules"
fi
cd "`$RUN_WT"
test -f scripts/rick-autonomous-controller-cli.ts
command -v node >/dev/null
command -v npx >/dev/null
export HERMES_HOME="$hermesWsl"
export LOCALAPPDATA="$localAppWsl"
export RICK_DISCORD_HUMAN_GATE_DIR="$gateWsl"
export RICK_CONTROLLER_WAKE_INBOX="$wakeWsl"
export RICK_CONTROLLER_WAKE_PROCESSED="$wakeProcWsl"
export RICK_CONTROLLER_DEADLINE_ARMS="$armsWsl"
export RICK_WAITING_TASKS_PATH="$waitWsl"
export RICK_AUTONOMOUS_CONTROLLER_PATH="$ctrlWsl"
export RICK_CONTROLLER_USE_HERMES_STATE=1
export RICK_ROADMAP_TASKS_PATH="$roadmapWsl"
export RICK_WORKER_JOBS_DIR="$workerJobsWsl"
export RICK_SCHEDULER_EVENTS_DIR="$schedEventsWsl"
export RICK_MERGE_RECEIPT_DIR="$mergeReceiptsWsl"
export RICK_CANONICAL_COMMIT="`$ORIGIN_MAIN"
export RICK_EXECUTE_APPROVED_MERGES=1
export HOURLY_UNATTENDED_POLLING=OFF
# Fail closed before CLI if roadmap pin missing (must not silent-empty + exit 0).
if [ -z "`${RICK_ROADMAP_TASKS_PATH:-}" ]; then
  echo "FAILURE_CLASS=MISSING_ROADMAP_CONFIG" >&2
  echo "MISSING_ROADMAP_CONFIG_CANNOT_FALSE_PASS=YES" >&2
  exit 4
fi
echo "CANONICAL_RUNTIME_FOUND=YES"
echo "CONTROLLER_CLI_FOUND=YES"
echo "NODE_FOUND=YES"
echo "NPX_FOUND=YES"
echo "WAKE_MODE=$Mode"
echo "RICK_ROADMAP_TASKS_PATH=`$RICK_ROADMAP_TASKS_PATH"
echo "RICK_WORKER_JOBS_DIR=`$RICK_WORKER_JOBS_DIR"
echo "RICK_SCHEDULER_EVENTS_DIR=`$RICK_SCHEDULER_EVENTS_DIR"
echo "FAC_WAKE_ENV_CONTRACT=PINNED"
echo "HOURLY_UNATTENDED_POLLING=OFF"
npx --yes tsx scripts/rick-autonomous-controller-cli.ts $cliArgs
"@

  $runnerWin = Join-Path $HermesHome "rick-controller-wake-once-runner.sh"
  Write-Utf8NoBomLfFile -Path $runnerWin -Content $runnerBody
  Write-WakeLine "RUNNER_WRITTEN=$runnerWin LF_NO_BOM=YES"

  $runnerWsl = Convert-ToWslPath -WinPath $runnerWin
  if (-not $runnerWsl) {
    Write-WakeLine "RUNNER_WSLPATH_FAILED"
    Write-Output "CONTROLLER_WAKE_CONSUMER=YES"
    Write-Output "WAKE_RESULT=FAIL"
    Write-Output "FAILURE_CLASS=RUNNER_WSLPATH_FAILED"
    exit 2
  }

  $chmodOut = Join-Path $env:TEMP ("rick-chmod-out-" + [guid]::NewGuid().ToString("n") + ".txt")
  $chmodErr = Join-Path $env:TEMP ("rick-chmod-err-" + [guid]::NewGuid().ToString("n") + ".txt")
  try {
    [void](Invoke-NativeCaptured -FilePath "wsl.exe" -NativeArgs @("-d", $Distro, "-e", "chmod", "+x", $runnerWsl) -StdoutPath $chmodOut -StderrPath $chmodErr -NativeKind "WSL_CHMOD_RUNNER")
  } finally {
    Remove-Item -LiteralPath $chmodOut, $chmodErr -Force -ErrorAction SilentlyContinue
  }
  $stamp = Get-Date -Format "yyyyMMddHHmmss"
  $stdoutFile = Join-Path $LogDir ("wake-" + $stamp + ".out.txt")
  $stderrFile = Join-Path $LogDir ("wake-" + $stamp + ".err.txt")
  $cmdLine = "wsl.exe -d $Distro -e bash $runnerWsl"
  Write-WakeLine "STARTUP_RECONCILE_COMMAND=$cmdLine"
  Write-Output ("STARTUP_RECONCILE_COMMAND=" + $cmdLine)
  Write-Output "NATIVE_INVOKE=System.Diagnostics.Process ExitCode authority (Arguments string; no call-operator; no ArgumentList API)"

  # ExitCode-only authority: stderr (e.g. git progress) must NOT imply failure.
  $code = Invoke-NativeCaptured -FilePath "wsl.exe" -NativeArgs @("-d", $Distro, "-e", "bash", $runnerWsl) -StdoutPath $stdoutFile -StderrPath $stderrFile -NativeKind "WSL_RUNNER"

  Write-WakeLine "WAKE_CLI_EXIT=$code stdout=$stdoutFile stderr=$stderrFile"
  Write-Output "CONTROLLER_WAKE_CONSUMER=YES"
  Write-Output "CONTROLLER_WAKE_CONSUMER_MODEL=EVENT_DRIVEN_FILE_WAKE_PLUS_ONESHOT_DEADLINE"
  Write-Output "CONTROLLER_PROCESS_ACTIVE=YES"
  Write-Output "HOURLY_UNATTENDED_POLLING=OFF"
  Write-Output "WAKE_TRIGGER_IS_NOT_AUTHORITY=YES"
  Write-Output ("WAKE_MODE=" + $Mode)
  Write-Output ("WAKE_REASON=" + $Reason)
  Write-Output ("NATIVE_PROCESS_EXIT_CODE=" + $code)
  Write-Output ("WAKE_CLI_EXIT=" + $code)
  Write-Output ("WAKE_STDOUT=" + $stdoutFile)
  Write-Output ("WAKE_STDERR=" + $stderrFile)
  Write-Output ("STARTUP_RECONCILE_EXIT_CODE=" + $code)
  if ($code -ne 0) {
    Write-Output "WAKE_RESULT=FAIL"
    # Classify from stderr/stdout when present
    $errText = ""
    $outText = ""
    try { if (Test-Path $stderrFile) { $errText = Get-Content -LiteralPath $stderrFile -Raw } } catch { }
    try { if (Test-Path $stdoutFile) { $outText = Get-Content -LiteralPath $stdoutFile -Raw } } catch { }
    $cls = "WAKE_CLI_NONZERO"
    if ($errText -match 'MISSING_ROADMAP_CONFIG' -or $outText -match 'MISSING_ROADMAP_CONFIG') { $cls = "MISSING_ROADMAP_CONFIG" }
    elseif ($errText -match 'CANONICAL_COMMIT_MISMATCH') { $cls = "CANONICAL_COMMIT_MISMATCH" }
    elseif ($errText -match 'bad interpreter|cannot execute|No such file') { $cls = "RUNNER_BASH_INTERPRETER_FAILED" }
    elseif ($errText -match 'npx|tsx|Cannot find module') { $cls = "NODE_NPX_TSX_RESOLVE_FAILED" }
    elseif ($outText -match 'test -f scripts/rick-autonomous-controller-cli') { $cls = "CONTROLLER_CLI_MISSING" }
    Write-Output ("FAILURE_CLASS=" + $cls)
    Write-Output "STARTUP_RECONCILE_STDOUT_PATH=$stdoutFile"
    Write-Output "STARTUP_RECONCILE_STDERR_PATH=$stderrFile"
    exit $code
  }
  Write-Output "WAKE_RESULT=PASS"
  exit 0
} catch {
  $errType = $_.Exception.GetType().FullName
  $errMsg = [string]$_.Exception.Message
  if ($errMsg.Length -gt 300) { $errMsg = $errMsg.Substring(0, 300) }
  Write-WakeLine ("UNHANDLED_WAKE_EXCEPTION ERROR_TYPE=" + $errType + " ERROR_MESSAGE=" + $errMsg)
  Write-Output "CONTROLLER_WAKE_CONSUMER=YES"
  Write-Output "WAKE_RESULT=FAIL"
  Write-Output "FAILURE_CLASS=UNHANDLED_WAKE_EXCEPTION"
  Write-Output ("ERROR_TYPE=" + $errType)
  exit 2
} finally {
  if ($lockTaken -and $fs) {
    try { $fs.Close() } catch { }
    try { $fs.Dispose() } catch { }
  }
}
