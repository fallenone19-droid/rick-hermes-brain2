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
  [ValidateSet("park-continue", "reconcile", "arm-deadline", "cancel-deadline", "post-approve-auto-sync")]
  [string]$Mode = "park-continue",

  [string]$Reason = "CONTROLLER_WAKE_REQUESTED",

  [string]$GateId = "",

  [string]$TaskId = "",

  [string]$DeadlineAt = "",

  [string]$DispatchedAt = "",

  [string]$Distro = "Ubuntu",

  [string]$CanonicalRepo = ""
)

# LAUNCH_ALIVE - absolute first action before any throw-prone work.
# Approve->handler.py Popen must leave this line in wake-once.log even if later
# steps fail (PR434/PR439: DETACHED+DEVNULL died with zero log lines).
try {
  $_aliveHome = if ($env:LOCALAPPDATA) { Join-Path $env:LOCALAPPDATA "hermes" } else { Join-Path $env:TEMP "hermes-wake" }
  $_aliveLogDir = Join-Path $_aliveHome "rick-controller-wake-logs"
  [void][System.IO.Directory]::CreateDirectory($_aliveLogDir)
  $_aliveAt = [DateTime]::UtcNow.ToString("yyyy-MM-ddTHH:mm:ss.fffZ")
  $_launchId = if ($env:RICK_WAKE_LAUNCH_ID) { [string]$env:RICK_WAKE_LAUNCH_ID } else { "unknown" }
  $_aliveLine = "[$_aliveAt] LAUNCH_ALIVE=YES pid=$PID launch_id=$_launchId mode=$Mode reason=$Reason gate=$GateId"
  [System.IO.File]::AppendAllText((Join-Path $_aliveLogDir "wake-once.log"), ($_aliveLine + [Environment]::NewLine))
  [System.IO.File]::WriteAllText((Join-Path $_aliveLogDir ("wake-launch-alive-" + $_launchId + ".txt")), ($_aliveLine + [Environment]::NewLine))
} catch { }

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

# Desktop runtime is DESTINATION_ONLY - never git REPO= / git -C.
$assertDesktopGit = Join-Path $PSScriptRoot "rick-assert-not-desktop-git-repo.ps1"
if (-not (Test-Path -LiteralPath $assertDesktopGit)) {
  $repoRoot = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
  $assertDesktopGit = Join-Path (Join-Path $repoRoot "scripts") "rick-assert-not-desktop-git-repo.ps1"
}
if (Test-Path -LiteralPath $assertDesktopGit) {
  . $assertDesktopGit
  Assert-RickNotDesktopGitRepo -Path $CanonicalRepo
} else {
  $deskProbe = $CanonicalRepo.Trim().ToLowerInvariant() -replace '\\', '/'
  if (
    $deskProbe -eq '/mnt/c/users/falle/onedrive/desktop/rick-hermes-brain' -or
    $deskProbe -match 'onedrive/desktop/rick-hermes-brain'
  ) {
    throw "DESKTOP_PATH_NOT_GIT_REPO path=$CanonicalRepo (assert helper missing; inline reject)"
  }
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
function Get-RickWakeCmdPath {
  param([string]$Id)
  $safe = ($Id -replace '[^a-zA-Z0-9_]', '_')
  if (-not $safe) { $safe = "unknown" }
  return (Join-Path (Join-Path $env:LOCALAPPDATA "hermes") "rick-wake-$safe.cmd")
}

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
  # A one-time task also starts through the hidden launcher (RickHidden.exe), so it never flashes a window over a game.
  # This file also lives in control-center\lib; the helper is installed next to the scripts (scripts folder, Desktop scripts, hermes\scripts).
  $selfDir = Split-Path -Parent $self
  $hiddenHelper = @((Join-Path $selfDir "rick-hidden-launcher.ps1"), (Join-Path (Split-Path -Parent $selfDir) "scripts\rick-hidden-launcher.ps1"), (Join-Path $env:LOCALAPPDATA "hermes\scripts\rick-hidden-launcher.ps1")) | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
  if (-not $hiddenHelper) { Write-WakeLine "ARM_DEADLINE=FAIL hidden launcher helper missing (looked beside $self, in ..\scripts and in hermes\scripts)"; return $false }
  . $hiddenHelper
  # The full command line is far over schtasks' 261-character /TR limit, so it lives in a short per-gate .cmd and the task only runs that.
  $hermesDir = Join-Path $env:LOCALAPPDATA "hermes"
  $wakeCmd = Get-RickWakeCmdPath -Id $Id
  $safeId = ($Id -replace '[^a-zA-Z0-9_]', '_')
  $wakeBody = "@echo off`r`npowershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$self`" -Mode park-continue -Reason HUMAN_GATE_FOREGROUND_WAIT_EXPIRED -GateId $safeId`r`n"
  [System.IO.File]::WriteAllText($wakeCmd, $wakeBody, (New-Object System.Text.UTF8Encoding($false)))
  $tr = New-RickHiddenTr -HermesHome $hermesDir -Program "cmd.exe" -Arguments @("/c", $wakeCmd)
  if ($tr.Length -gt 261) { Write-WakeLine "ARM_DEADLINE=FAIL SCHTASKS_TR_TOO_LONG len=$($tr.Length) gate=$Id"; return $false }
  $st = $local.ToString("HH:mm")
  $sd = $local.ToString("MM/dd/yyyy")
  & schtasks.exe /Delete /TN $tn /F 2>$null | Out-Null
  $create = & schtasks.exe /Create /TN $tn /TR (ConvertTo-RickSchtasksArg $tr) /SC ONCE /ST $st /SD $sd /F 2>&1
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
  Remove-Item -LiteralPath (Get-RickWakeCmdPath -Id $Id) -Force -ErrorAction SilentlyContinue
}

function Invoke-RickPostApproveAutoSync {
  param(
    [string]$ExpectedCommit = "",
    [string]$GateId = "",
    [string]$PrNumber = ""
  )
  $desktop = if ($env:RICK_WINDOWS_RUNTIME) { $env:RICK_WINDOWS_RUNTIME } else { "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain" }
  $toolCandidates = @(
    (Join-Path $desktop "scripts\rick-post-approve-auto-sync.ps1"),
    (Join-Path $PSScriptRoot "rick-post-approve-auto-sync.ps1"),
    (Join-Path (Join-Path $HermesHome "scripts") "rick-post-approve-auto-sync.ps1")
  )
  $tool = $null
  foreach ($c in $toolCandidates) {
    if (Test-Path -LiteralPath $c) { $tool = $c; break }
  }
  if (-not $tool) {
    Write-Output "POST_APPROVE_AUTO_SYNC=FAIL"
    Write-Output "POST_APPROVE_AUTO_SYNC_FAIL=TOOL_MISSING"
    return 2
  }
  Write-Output "RICK_POST_APPROVE_AUTO_SYNC_V1=YES"
  Write-Output ("POST_APPROVE_AUTO_SYNC_TOOL=" + $tool)
  $syncArgs = @(
    "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", $tool
  )
  if ($ExpectedCommit -match '^[0-9a-f]{40}$') {
    $syncArgs += @("-ExpectedCommit", $ExpectedCommit)
  }
  if ($GateId) { $syncArgs += @("-GateId", $GateId) }
  if ($PrNumber) { $syncArgs += @("-PrNumber", $PrNumber) }
  & powershell.exe @syncArgs
  return $LASTEXITCODE
}

function Drain-RickPostApproveAutoSyncQueue {
  $qDir = Join-Path $HermesHome "rick-post-approve-auto-sync"
  $latest = Join-Path $qDir "LATEST_QUEUED.json"
  if (-not (Test-Path -LiteralPath $latest)) {
    Write-Output "POST_APPROVE_AUTO_SYNC_QUEUE=EMPTY"
    return 0
  }
  try {
    $raw = Get-Content -LiteralPath $latest -Raw -Encoding UTF8
    $req = $raw | ConvertFrom-Json
  } catch {
    Write-Output "POST_APPROVE_AUTO_SYNC_QUEUE=MALFORMED"
    return 1
  }
  if ([string]$req.status -ne "QUEUED") {
    Write-Output ("POST_APPROVE_AUTO_SYNC_QUEUE_STATUS=" + [string]$req.status)
    return 0
  }
  # Activation commit is RICK_INSTALLED_COMMIT after sync, never the PR bound_head.
  $expected = ""
  $mergeHint = [string]$req.merge_commit
  if ($mergeHint -match '^[0-9a-f]{40}$') { $expected = $mergeHint.ToLowerInvariant() }
  $boundHead = [string]$req.bound_head
  if ($boundHead) {
    Write-Output ("BOUND_HEAD_NOT_ACTIVATION_COMMIT=" + $boundHead)
  }
  Write-Output ("POST_APPROVE_AUTO_SYNC_ACTIVATION_HINT=" + $(if ($expected) { $expected } else { "RESOLVE_AFTER_SYNC" }))
  Write-Output ("POST_APPROVE_AUTO_SYNC_DRAIN=YES request_id=" + [string]$req.request_id + " gate_id=" + [string]$req.gate_id)
  $code = Invoke-RickPostApproveAutoSync -ExpectedCommit $expected -GateId ([string]$req.gate_id) -PrNumber ([string]$req.pr_number)
  try {
    $req.status = $(if ($code -eq 0) { "PASS" } else { "FAIL" })
    ($req | ConvertTo-Json -Depth 8) | Set-Content -LiteralPath $latest -Encoding UTF8
    if ($req.request_id) {
      $rp = Join-Path $qDir ([string]$req.request_id + ".json")
      if (Test-Path -LiteralPath $rp) {
        ($req | ConvertTo-Json -Depth 8) | Set-Content -LiteralPath $rp -Encoding UTF8
      }
    }
  } catch { }
  return $code
}

if ($Mode -eq "post-approve-auto-sync") {
  Write-Output "CONTROLLER_WAKE_CONSUMER=YES"
  Write-Output "WAKE_MODE=post-approve-auto-sync"
  Write-Output "RICK_POST_APPROVE_AUTO_SYNC_V1=YES"
  $code = Drain-RickPostApproveAutoSyncQueue
  if ($code -eq 0) {
    # Also allow direct invoke when queue empty but ExpectedCommit/reason provided
    if (-not (Test-Path -LiteralPath (Join-Path $HermesHome "rick-post-approve-auto-sync\LATEST_QUEUED.json"))) {
      $code = Invoke-RickPostApproveAutoSync -ExpectedCommit ""
    }
  }
  if ($code -ne 0) {
    Write-Output "WAKE_RESULT=FAIL"
    Write-Output "FAILURE_CLASS=POST_APPROVE_AUTO_SYNC_FAILED"
    exit $code
  }
  Write-Output "WAKE_RESULT=PASS"
  Write-Output "MICHAEL_POST_LAND_BLOCK_REQUIRED=NO"
  exit 0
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
# Auto-sync STEP4 runs live-wake-startup-verify which spawns another wake-once.
# Drain MUST run after this lock is released, or verify gets WAKE_ALREADY_RUNNING
# and historically counted that as LIVE_WAKE_VERIFY_FAILED (false fail).
$script:DrainAutoSyncAfterUnlock = $false
$script:RunAutoDispatchAfterUnlock = $false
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
  $nodeBinPin = ""
  if ($env:RICK_NODE_BIN -and ($env:RICK_NODE_BIN -match '^[/\\a-zA-Z0-9._\-]+$')) {
    $nodeBinPin = $env:RICK_NODE_BIN.Trim()
  }
  $npxBinPin = ""
  if ($env:RICK_NPX_BIN -and ($env:RICK_NPX_BIN -match '^[/\\a-zA-Z0-9._\-]+$')) {
    $npxBinPin = $env:RICK_NPX_BIN.Trim()
  }

  # Runner: fetch origin/main, run from detached worktree at that SHA (not stale HEAD).
  # LF + UTF-8 no BOM (Write-Utf8NoBomLfFile).
  # WSL_RUNNER_NONZERO_WITHOUT_FAILURE_STAGE=FORBIDDEN: every step emits RUNNER_STEP evidence.
  # Deterministic tool resolve: filesystem pins + optional RICK_NODE_BIN - NEVER interactive profile,
  # NEVER bash -lc, NEVER npx --yes / network auto-install.
  $runnerBody = @"
#!/usr/bin/env bash
set -euo pipefail
REPO="$CanonicalRepo"
EXPECTED="$expectedExport"
HERMES_HOME_PIN="$hermesWsl"
LOCALAPPDATA_PIN="$localAppWsl"
NODE_BIN_PIN="$nodeBinPin"
NPX_BIN_PIN="$npxBinPin"
export HERMES_HOME="`$HERMES_HOME_PIN"
export LOCALAPPDATA="`$LOCALAPPDATA_PIN"
if [ -n "`$NODE_BIN_PIN" ]; then export RICK_NODE_BIN="`$NODE_BIN_PIN"; fi
if [ -n "`$NPX_BIN_PIN" ]; then export RICK_NPX_BIN="`$NPX_BIN_PIN"; fi
EVIDENCE_DIR="`$HERMES_HOME/rick-controller-wake-runner-evidence"
mkdir -p "`$EVIDENCE_DIR"
RUN_ID="wake-`$(date -u +%Y%m%d%H%M%S)-`$`$"
RUNNER_MARKER_PATH="`$EVIDENCE_DIR/`${RUN_ID}.marker.txt"
RUNNER_STEP="INIT"
RUNNER_COMMAND_CLASS="INIT"
RUNNER_FAILURE_CLASS="WSL_RUNNER_STEP_FAILED"
# set -u / signal / uncaught paths bypass ERR+fail_exit; EXIT trap still emits stage evidence.
EVIDENCE_EMITTED=0
emit_fail() {
  local cls="`$1"
  local ec="`${2:-1}"
  EVIDENCE_EMITTED=1
  {
    echo "RUNNER_STEP=`$RUNNER_STEP"
    echo "RUNNER_COMMAND_CLASS=`$RUNNER_COMMAND_CLASS"
    echo "RUNNER_EXIT_CODE=`$ec"
    echo "RUNNER_FAILURE_CLASS=`$cls"
    echo "RUNNER_MARKER_PATH=`$RUNNER_MARKER_PATH"
    echo "WSL_RUNNER_NONZERO_WITHOUT_FAILURE_STAGE=FORBIDDEN"
  } | tee -a "`$RUNNER_MARKER_PATH"
  echo "FAILURE_CLASS=`$cls" >&2
  echo "RUNNER_STEP=`$RUNNER_STEP" >&2
  echo "RUNNER_COMMAND_CLASS=`$RUNNER_COMMAND_CLASS" >&2
  echo "RUNNER_FAILURE_CLASS=`$cls" >&2
  echo "RUNNER_EXIT_CODE=`$ec" >&2
  echo "RUNNER_MARKER_PATH=`$RUNNER_MARKER_PATH" >&2
}
# Deliberate exit does NOT fire ERR trap - always emit stage evidence first.
fail_exit() {
  local ec="`${1:-1}"
  emit_fail "`${RUNNER_FAILURE_CLASS:-WSL_RUNNER_STEP_FAILED}" "`$ec"
  exit "`$ec"
}
on_err() {
  local ec=`$?
  emit_fail "`${RUNNER_FAILURE_CLASS:-WSL_RUNNER_STEP_FAILED}" "`$ec"
  exit "`$ec"
}
on_exit() {
  local ec=`$?
  if [ "`$ec" -ne 0 ] && [ "`${EVIDENCE_EMITTED:-0}" != "1" ]; then
    # set -u unbound / SIGPIPE / etc. - still emit stage so PS wrapper never mislabels.
    if [ "`$RUNNER_FAILURE_CLASS" = "WSL_RUNNER_STEP_FAILED" ] || [ -z "`${RUNNER_FAILURE_CLASS:-}" ]; then
      RUNNER_FAILURE_CLASS=WSL_RUNNER_UNCAUGHT_NONZERO
    fi
    emit_fail "`$RUNNER_FAILURE_CLASS" "`$ec"
  fi
}
trap on_err ERR
trap on_exit EXIT
# Early self-test: prove EXIT trap emits stage evidence when set -u aborts (before deps).
if [ "`${RICK_WAKE_RUNNER_SELFTEST:-}" = "UNBOUND_SET_U" ]; then
  RUNNER_STEP=SELFTEST_UNBOUND_SET_U
  RUNNER_COMMAND_CLASS=SELFTEST
  RUNNER_FAILURE_CLASS=SELFTEST_SET_U_UNBOUND
  echo "RUNNER_SELFTEST=UNBOUND_SET_U"
  : "`$RICK_WAKE_RUNNER_SELFTEST_UNBOUND_VAR"
  exit 1
fi
step() {
  RUNNER_STEP="`$1"
  RUNNER_COMMAND_CLASS="`$2"
  RUNNER_FAILURE_CLASS="`$3"
  echo "RUNNER_STEP_BEGIN=`$RUNNER_STEP"
  echo "RUNNER_STEP=`$RUNNER_STEP"
  echo "RUNNER_COMMAND_CLASS=`$RUNNER_COMMAND_CLASS"
}
tool_audit() {
  local name="`$1" required="`$2" method="`$3" path="`$4" result="`$5" ver="`$6"
  echo "TOOL_NAME=`$name"
  echo "TOOL_REQUIRED=`$required"
  echo "TOOL_RESOLUTION_METHOD=`$method"
  echo "TOOL_RESOLVED_PATH=`$path"
  echo "TOOL_VERSION=`$ver"
  echo "TOOL_RESULT=`$result"
}
# Deterministic executable discovery - no profile sourcing, no bash -lc.
# Prefer exact pin RICK_NODE_BIN / RICK_NPX_BIN when set.
resolve_fs_candidates() {
  local name="`$1"
  local -a cands=()
  local nvm_root="`${NVM_DIR:-`$HOME/.nvm}"
  local d
  if [ -d "`$nvm_root/versions/node" ]; then
    for d in `$(ls -1d "`$nvm_root"/versions/node/*/bin 2>/dev/null | sort -V); do
      cands+=("`$d/`$name")
    done
  fi
  if [ -d "`$HOME/.fnm/node-versions" ]; then
    for d in `$(ls -1d "`$HOME"/.fnm/node-versions/*/installation/bin 2>/dev/null | sort -V); do
      cands+=("`$d/`$name")
    done
  fi
  cands+=(
    "`$HOME/.volta/bin/`$name"
    "`$HOME/.asdf/shims/`$name"
    "`$HOME/.local/share/fnm/aliases/default/bin/`$name"
    /usr/local/bin/"`$name"
    /usr/bin/"`$name"
    "`$HOME/.local/bin/`$name"
  )
  local c
  for c in "`${cands[@]}"; do
    if [ -n "`$c" ] && [ -x "`$c" ]; then
      echo "`$c"
      return 0
    fi
  done
  return 1
}
resolve_bin() {
  local name="`$1"
  local pinned=""
  case "`$name" in
    node) pinned="`${RICK_NODE_BIN:-}" ;;
    npx) pinned="`${RICK_NPX_BIN:-}" ;;
    npm) pinned="`${RICK_NPM_BIN:-}" ;;
  esac
  if [ -n "`$pinned" ]; then
    if [ -x "`$pinned" ]; then
      echo "`$pinned"
      return 0
    fi
    echo "PINNED_TOOL_NOT_EXECUTABLE name=`$name path=`$pinned" >&2
    return 1
  fi
  if command -v "`$name" >/dev/null 2>&1; then
    command -v "`$name"
    return 0
  fi
  resolve_fs_candidates "`$name"
}
any_node_install_present() {
  local nvm_root="`${NVM_DIR:-`$HOME/.nvm}"
  [ -x /usr/bin/node ] && return 0
  [ -x /usr/local/bin/node ] && return 0
  [ -d "`$nvm_root/versions/node" ] && ls -1 "`$nvm_root"/versions/node/*/bin/node >/dev/null 2>&1 && return 0
  [ -d "`$HOME/.fnm/node-versions" ] && ls -1 "`$HOME"/.fnm/node-versions/*/installation/bin/node >/dev/null 2>&1 && return 0
  [ -x "`$HOME/.volta/bin/node" ] && return 0
  [ -x "`$HOME/.asdf/shims/node" ] && return 0
  return 1
}
resolve_tsx_entry() {
  # Resolve tsx ONLY from wake worktree / lockfile-hash deps cache.
  # FORBIDDEN: `$REPO/node_modules (stale main checkout after fetch-only).
  local node_bin="`$1" wt="`$2" deps="`$3"
  local c
  for c in \
    "`$wt/node_modules/tsx/dist/cli.mjs" \
    "`$wt/node_modules/tsx/dist/cli.js" \
    "`$deps/node_modules/tsx/dist/cli.mjs" \
    "`$deps/node_modules/tsx/dist/cli.js" \
    "`$wt/node_modules/.bin/tsx" \
    "`$deps/node_modules/.bin/tsx"; do
    if [ -f "`$c" ] || [ -x "`$c" ]; then
      echo "`$c"
      return 0
    fi
  done
  local via_node
  via_node=`$(cd "`$wt" && "`$node_bin" -e "try{process.stdout.write(require.resolve('tsx/cli'))}catch(e){try{process.stdout.write(require.resolve('tsx'))}catch(e2){process.exit(1)}}" 2>/dev/null || true)
  if [ -n "`$via_node" ] && [ -f "`$via_node" ]; then
    echo "`$via_node"
    return 0
  fi
  return 1
}
step REPO_PRESENT PATH_CHECK REPO_PATH_MISSING
test -d "`$REPO"
test -d "`$REPO/.git"
echo "CANONICAL_RUNTIME_FOUND=YES"
tool_audit git YES PATH_OR_DEFAULT "`$(command -v git 2>/dev/null || echo MISSING)" "`$(command -v git >/dev/null 2>&1 && echo PASS || echo FAIL)" "`$(git --version 2>/dev/null | head -n1 || echo UNKNOWN)"
tool_audit bash YES PATH_OR_DEFAULT "`$(command -v bash 2>/dev/null || echo MISSING)" "`$(command -v bash >/dev/null 2>&1 && echo PASS || echo FAIL)" "`$(bash --version 2>/dev/null | head -n1 || echo UNKNOWN)"
step GIT_FETCH_ORIGIN_MAIN GIT_FETCH GIT_FETCH_FAILED
git -C "`$REPO" fetch -q origin main
step RESOLVE_ORIGIN_MAIN GIT_REV_PARSE GIT_REV_PARSE_FAILED
ORIGIN_MAIN=`$(git -C "`$REPO" rev-parse refs/remotes/origin/main | tr 'A-F' 'a-f' | tr -d '[:space:]')
echo "ORIGIN_MAIN=`$ORIGIN_MAIN"
step EXPECTED_COMMIT_CHECK BIND_CHECK CANONICAL_COMMIT_MISMATCH
if [ -n "`$EXPECTED" ] && [ "`$EXPECTED" != "`$ORIGIN_MAIN" ]; then
  RUNNER_FAILURE_CLASS=CANONICAL_COMMIT_MISMATCH
  echo "FAILURE_CLASS=CANONICAL_COMMIT_MISMATCH expected=`$EXPECTED origin_main=`$ORIGIN_MAIN" >&2
  fail_exit 3
fi
step WORKTREE_PREPARE GIT_WORKTREE GIT_WORKTREE_FAILED
RUN_WT="`$REPO/.rick-controller-wake-run"
if [ -d "`$RUN_WT" ]; then
  git -C "`$REPO" worktree remove --force "`$RUN_WT" 2>/dev/null || rm -rf "`$RUN_WT"
fi
git -C "`$REPO" -c advice.detachedHead=false worktree add --detach "`$RUN_WT" "`$ORIGIN_MAIN"
echo "WORKTREE_READY=`$RUN_WT"
WT_HEAD=`$(git -C "`$RUN_WT" rev-parse HEAD | tr 'A-F' 'a-f' | tr -d '[:space:]')
echo "WORKTREE_HEAD=`$WT_HEAD"
if [ "`$WT_HEAD" != "`$ORIGIN_MAIN" ]; then
  RUNNER_FAILURE_CLASS=WORKTREE_HEAD_MISMATCH
  echo "FAILURE_CLASS=WORKTREE_HEAD_MISMATCH wt=`$WT_HEAD origin_main=`$ORIGIN_MAIN" >&2
  fail_exit 3
fi
# Resolve node+npm BEFORE deps install (deps must come from ORIGIN_MAIN lockfile, not stale REPO WT).
step RESOLVE_NODE TOOL_RESOLVE NODE_RUNTIME_NOT_INSTALLED
NODE_BIN=""
NODE_METHOD=""
if [ -n "`${RICK_NODE_BIN:-}" ] && [ -x "`${RICK_NODE_BIN}" ]; then
  NODE_BIN="`$RICK_NODE_BIN"
  NODE_METHOD=RICK_NODE_BIN_PIN
elif NODE_BIN=`$(resolve_bin node); then
  if command -v node >/dev/null 2>&1 && [ "`$(command -v node)" = "`$NODE_BIN" ]; then
    NODE_METHOD=PATH_COMMAND_V
  else
    NODE_METHOD=FILESYSTEM_CANDIDATES
  fi
else
  if any_node_install_present; then
    RUNNER_FAILURE_CLASS=NODE_NOT_IN_PATH
    echo "FAILURE_CLASS=NODE_NOT_IN_PATH" >&2
    echo "HINT=node install artifacts present but not resolvable without interactive profile; set RICK_NODE_BIN to exact path" >&2
    tool_audit node YES FILESYSTEM_CANDIDATES MISSING FAIL UNKNOWN
    fail_exit 5
  fi
  RUNNER_FAILURE_CLASS=NODE_RUNTIME_NOT_INSTALLED
  echo "FAILURE_CLASS=NODE_RUNTIME_NOT_INSTALLED" >&2
  echo "HINT=no system/nvm/fnm/volta/asdf node binary found; install Node or set RICK_NODE_BIN" >&2
  tool_audit node YES FILESYSTEM_CANDIDATES MISSING FAIL UNKNOWN
  fail_exit 5
fi
NODE_VER=`$("`$NODE_BIN" -v 2>/dev/null || echo UNKNOWN)
echo "NODE_BIN=`$NODE_BIN"
echo "NODE_FOUND=YES"
echo "NODE_RESOLUTION_METHOD=`$NODE_METHOD"
echo "NODE_VERSION=`$NODE_VER"
tool_audit node YES "`$NODE_METHOD" "`$NODE_BIN" PASS "`$NODE_VER"
PATH="`$(dirname "`$NODE_BIN"):`$PATH"
export PATH
NPM_BIN=""
NPX_BIN=""
if NPM_BIN=`$(resolve_bin npm); then
  tool_audit npm YES "`$( [ -n "`${RICK_NPM_BIN:-}" ] && echo RICK_NPM_BIN_PIN || echo PATH_OR_FS )" "`$NPM_BIN" PASS "`$("`$NPM_BIN" -v 2>/dev/null || echo UNKNOWN)"
else
  tool_audit npm YES PATH_OR_FS MISSING FAIL UNKNOWN
  RUNNER_FAILURE_CLASS=NPM_NOT_RESOLVED
  echo "FAILURE_CLASS=NPM_NOT_RESOLVED" >&2
  echo "HINT=npm required to install wake deps from ORIGIN_MAIN lockfile; npx --yes FORBIDDEN" >&2
  fail_exit 5
fi
if NPX_BIN=`$(resolve_bin npx); then
  tool_audit npx NO "`$( [ -n "`${RICK_NPX_BIN:-}" ] && echo RICK_NPX_BIN_PIN || echo PATH_OR_FS )" "`$NPX_BIN" PASS UNKNOWN
else
  tool_audit npx NO PATH_OR_FS MISSING FAIL UNKNOWN
fi
step DEPS_AT_ORIGIN_MAIN NPM_CI DEPS_INSTALL_FAILED
# FORBIDDEN: ln -sfn "`$REPO/node_modules" "`$RUN_WT/node_modules"
# fetch updates origin/main only; REPO working-tree lockfile/node_modules stay stale.
# Install from RUN_WT lockfile (checked out at ORIGIN_MAIN). Cache keyed by lockfile hash.
echo "REPO_WORKING_TREE_HEAD=`$(git -C "`$REPO" rev-parse HEAD 2>/dev/null | tr 'A-F' 'a-f' | tr -d '[:space:]' || echo UNKNOWN)"
echo "DEPS_SOURCE=RUN_WT_LOCKFILE_HASH_CACHE"
echo "DEPS_ORIGIN_MAIN=`$ORIGIN_MAIN"
echo "NODE_ENV_AT_WAKE=`${NODE_ENV:-unset}"
LOCK_JSON="`$RUN_WT/package-lock.json"
PKG_JSON="`$RUN_WT/package.json"
if [ ! -f "`$LOCK_JSON" ] || [ ! -f "`$PKG_JSON" ]; then
  RUNNER_FAILURE_CLASS=LOCKFILE_MISSING_AT_ORIGIN_MAIN
  echo "FAILURE_CLASS=LOCKFILE_MISSING_AT_ORIGIN_MAIN" >&2
  fail_exit 5
fi
echo "LOCKFILE_PATH=`$LOCK_JSON"
echo "LOCKFILE_COMMIT=`$ORIGIN_MAIN"
LOCK_HASH=`$("`$NODE_BIN" -e "const fs=require('fs');const c=require('crypto');const b=fs.readFileSync(process.argv[1]);process.stdout.write(c.createHash('sha256').update(b).digest('hex'))" "`$LOCK_JSON" 2>/dev/null || echo "")
if [ -z "`$LOCK_HASH" ] || [ "`${#LOCK_HASH}" -ne 64 ]; then
  RUNNER_FAILURE_CLASS=LOCKFILE_HASH_FAILED
  echo "FAILURE_CLASS=LOCKFILE_HASH_FAILED" >&2
  fail_exit 5
fi
echo "LOCKFILE_SHA256=`$LOCK_HASH"
LOCK_HAS_TSX=`$("`$NODE_BIN" -e "const l=require(process.argv[1]); const t=l.packages&&l.packages['node_modules/tsx']; const root=l.packages&&l.packages['']; const inRoot=!!(root&&((root.dependencies&&root.dependencies.tsx)||(root.devDependencies&&root.devDependencies.tsx))); process.stdout.write(t||inRoot?'YES':'NO')" "`$LOCK_JSON" 2>/dev/null || echo NO)
PKG_HAS_TSX=`$("`$NODE_BIN" -e "const p=require(process.argv[1]); process.stdout.write((p.dependencies&&p.dependencies.tsx)||(p.devDependencies&&p.devDependencies.tsx)?'YES':'NO')" "`$PKG_JSON" 2>/dev/null || echo NO)
echo "LOCKFILE_CONTAINS_TSX=`$LOCK_HAS_TSX"
echo "PACKAGE_JSON_CONTAINS_TSX=`$PKG_HAS_TSX"
if [ "`$LOCK_HAS_TSX" != "YES" ] || [ "`$PKG_HAS_TSX" != "YES" ]; then
  RUNNER_FAILURE_CLASS=TSX_NOT_IN_ORIGIN_MAIN_LOCKFILE
  echo "FAILURE_CLASS=TSX_NOT_IN_ORIGIN_MAIN_LOCKFILE commit=`$ORIGIN_MAIN" >&2
  echo "HINT=wake deps install uses RUN_WT lockfile at ORIGIN_MAIN; tsx must be present (prefer dependencies)" >&2
  fail_exit 5
fi
DEPS_ROOT="`$REPO/.rick-controller-wake-deps"
DEPS_DIR="`$DEPS_ROOT/lock-`$LOCK_HASH"
DEPS_MARKER="`$DEPS_DIR/.wake-deps-lockhash"
TSX_OK=NO
if [ -f "`$DEPS_DIR/node_modules/tsx/dist/cli.mjs" ] || [ -x "`$DEPS_DIR/node_modules/.bin/tsx" ]; then
  if [ -f "`$DEPS_MARKER" ] && [ "`$(tr -d '[:space:]' < "`$DEPS_MARKER")" = "`$LOCK_HASH" ]; then
    TSX_OK=YES
  fi
fi
echo "DEPS_CACHE_DIR=`$DEPS_DIR"
echo "DEPS_CACHE_HIT=`$TSX_OK"
# Drop any leftover link to stale REPO/node_modules before install/link.
if [ -e "`$RUN_WT/node_modules" ] || [ -L "`$RUN_WT/node_modules" ]; then
  rm -rf "`$RUN_WT/node_modules"
fi
if [ "`$TSX_OK" = "YES" ]; then
  ln -sfn "`$DEPS_DIR/node_modules" "`$RUN_WT/node_modules"
  echo "DEPS_NPM_CI=SKIP_CACHE_HIT"
  echo "NODE_MODULES=LINKED_FROM_LOCKFILE_HASH_CACHE"
else
  echo "DEPS_NPM_CI=START"
  echo "DEPS_NPM_CI_TARGET=`$RUN_WT"
  # Install INSIDE the ORIGIN_MAIN worktree (correct lockfile). Never npm ci in `$REPO.
  if ! ( cd "`$RUN_WT" && env -u NODE_ENV "`$NPM_BIN" ci --no-fund --no-audit ); then
    RUNNER_FAILURE_CLASS=DEPS_NPM_CI_FAILED
    echo "FAILURE_CLASS=DEPS_NPM_CI_FAILED commit=`$ORIGIN_MAIN target=`$RUN_WT" >&2
    fail_exit 5
  fi
  echo "DEPS_NPM_CI=PASS"
  if [ ! -f "`$RUN_WT/node_modules/tsx/dist/cli.mjs" ] && [ ! -x "`$RUN_WT/node_modules/.bin/tsx" ]; then
    RUNNER_FAILURE_CLASS=TSX_MISSING_AFTER_NPM_CI
    echo "FAILURE_CLASS=TSX_MISSING_AFTER_NPM_CI dir=`$RUN_WT" >&2
    fail_exit 5
  fi
  # Seed lockfile-hash cache from the worktree install for the next wake.
  rm -rf "`$DEPS_DIR"
  mkdir -p "`$DEPS_DIR"
  cp -f "`$PKG_JSON" "`$LOCK_JSON" "`$DEPS_DIR/"
  mv "`$RUN_WT/node_modules" "`$DEPS_DIR/node_modules"
  ln -sfn "`$DEPS_DIR/node_modules" "`$RUN_WT/node_modules"
  printf '%s\n' "`$LOCK_HASH" > "`$DEPS_MARKER"
  printf '%s\n' "`$ORIGIN_MAIN" > "`$DEPS_DIR/.wake-deps-commit"
  echo "NODE_MODULES=INSTALLED_IN_RUN_WT_THEN_CACHED"
fi
# Refuse borrowing stale REPO working-tree node_modules.
# NOTE: no trailing " after ) - a stray quote joins these lines under set -u and unbound REPO_NM_REAL.
NM_REAL=`$(readlink -f "`$RUN_WT/node_modules" 2>/dev/null || realpath "`$RUN_WT/node_modules" 2>/dev/null || echo "")
REPO_NM_REAL=`$(readlink -f "`$REPO/node_modules" 2>/dev/null || realpath "`$REPO/node_modules" 2>/dev/null || echo "__no_repo_nm__")
echo "NODE_MODULES_SOURCE=`$NM_REAL"
echo "REPO_NODE_MODULES_REAL=`$REPO_NM_REAL"
if [ -n "`$NM_REAL" ] && [ "`$NM_REAL" = "`$REPO_NM_REAL" ]; then
  RUNNER_FAILURE_CLASS=STALE_REPO_NODE_MODULES_LINK_FORBIDDEN
  echo "FAILURE_CLASS=STALE_REPO_NODE_MODULES_LINK_FORBIDDEN" >&2
  echo "HINT=RUN_WT/node_modules must not resolve to REPO/node_modules (stale checkout lockfile)" >&2
  fail_exit 5
fi
if [ ! -f "`$RUN_WT/node_modules/tsx/dist/cli.mjs" ] && [ ! -x "`$RUN_WT/node_modules/.bin/tsx" ]; then
  RUNNER_FAILURE_CLASS=TSX_MISSING_AFTER_DEPS_INSTALL
  echo "FAILURE_CLASS=TSX_MISSING_AFTER_DEPS_INSTALL dir=`$RUN_WT" >&2
  fail_exit 5
fi
echo "STALE_REPO_WORKING_TREE_NODE_MODULES=NOT_USED"
# Self-test hooks for generated-runner e2e (cloud/CI). Live wake never sets these.
if [ "`${RICK_WAKE_RUNNER_SELFTEST:-}" = "DEPS_ONLY" ]; then
  echo "RUNNER_SELFTEST=DEPS_ONLY"
  echo "RUNNER_STEP=COMPLETE"
  echo "RUNNER_FAILURE_CLASS=NONE"
  echo "RUNNER_MARKER_PATH=`$RUNNER_MARKER_PATH"
  echo "WSL_RUNNER_NONZERO_WITHOUT_FAILURE_STAGE=FORBIDDEN"
  EVIDENCE_EMITTED=1
  exit 0
fi
step CD_WORKTREE FS_CD WORKTREE_CD_FAILED
cd "`$RUN_WT"
step CONTROLLER_CLI_PRESENT PATH_CHECK CONTROLLER_CLI_MISSING
test -f scripts/rick-autonomous-controller-cli.ts
echo "CONTROLLER_CLI_FOUND=YES"
step RESOLVE_TSX TOOL_RESOLVE TSX_NOT_RESOLVED
TSX_ENTRY=`$(resolve_tsx_entry "`$NODE_BIN" "`$RUN_WT" "`$DEPS_DIR") || {
  RUNNER_FAILURE_CLASS=TSX_NOT_RESOLVED
  echo "FAILURE_CLASS=TSX_NOT_RESOLVED" >&2
  echo "HINT=tsx must resolve from RUN_WT / lockfile-hash deps cache; REPO/node_modules symlink FORBIDDEN; npx --yes FORBIDDEN" >&2
  echo "NODE_ENV_AT_WAKE=`${NODE_ENV:-unset}" >&2
  tool_audit tsx YES NODE_MODULES_LOCAL MISSING FAIL UNKNOWN
  fail_exit 5
}
echo "TSX_ENTRY=`$TSX_ENTRY"
echo "TSX_FOUND=YES"
echo "NPX_YES_NETWORK_INSTALL=FORBIDDEN"
tool_audit tsx YES NODE_MODULES_LOCAL "`$TSX_ENTRY" PASS UNKNOWN
step EXPORT_FAC_ENV ENV_EXPORT ENV_EXPORT_FAILED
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
export RICK_LAND_HOST=local
export RICK_PC_ORIGIN_PR_MERGE=1
export RICK_CLOUD_LAND_AUTO_SYNC_WAIT=0
export RICK_ALLOW_OWNER_BOOTSTRAP_GIT_PUSH_MAIN=0
export HOURLY_UNATTENDED_POLLING=OFF
# Origin CLI: non-login bash has no PATH entry; pin default omni local bin.
if [ -z "`${RICK_ORIGIN_BIN:-}" ]; then
  if [ -x /home/omni/.local/bin/origin ]; then
    export RICK_ORIGIN_BIN=/home/omni/.local/bin/origin
  elif [ -x "`$HOME/.local/bin/origin" ]; then
    export RICK_ORIGIN_BIN="`$HOME/.local/bin/origin"
  fi
fi
if [ -n "`${RICK_ORIGIN_BIN:-}" ]; then
  export PATH="`$(dirname "`$RICK_ORIGIN_BIN"):`$PATH"
  echo "RICK_ORIGIN_BIN=`$RICK_ORIGIN_BIN"
  echo "NON_LOGIN_PATH_HAS_ORIGIN=`$([ -x "`$RICK_ORIGIN_BIN" ] && echo YES || echo NO)"
else
  echo "RICK_ORIGIN_BIN="
  echo "NON_LOGIN_PATH_HAS_ORIGIN=NO"
fi
# Post-approve auto-sync queue must land under Windows Hermes (same drain path).
export RICK_POST_APPROVE_AUTO_SYNC_DIR="`$HERMES_HOME/rick-post-approve-auto-sync"
export RICK_PC_MERGE_CC_DIR="`$HERMES_HOME/rick-pc-merge-reports"
echo "RICK_LAND_HOST=local"
echo "RICK_PC_ORIGIN_PR_MERGE=1"
echo "RICK_CLOUD_LAND_AUTO_SYNC_WAIT=0"
echo "RICK_ALLOW_OWNER_BOOTSTRAP_GIT_PUSH_MAIN=0"
echo "RICK_POST_APPROVE_AUTO_SYNC_DIR=`$RICK_POST_APPROVE_AUTO_SYNC_DIR"
# Cursor coding-worker launch: load opt-in + key from Hermes .env (never echo secret values).
HERMES_DOTENV="`$HERMES_HOME/.env"
CURSOR_KEY_PRESENT=NO
rick_dotenv_get() {
  # usage: rick_dotenv_get KEY file -> value (trimmed quotes)
  local _k="`$1" _f="`$2"
  [ -f "`$_f" ] || return 0
  local _raw
  _raw="`$(grep -E "^[[:space:]]*`$_k=" "`$_f" 2>/dev/null | head -1 | sed "s/^[^=]*=//" | tr -d '\r')"
  _raw="`$(printf '%s' "`$_raw" | sed -e 's/^["'\'']//' -e 's/["'\'']`$//' -e 's/[[:space:]]*`$//')"
  printf '%s' "`$_raw"
}
if [ -f "`$HERMES_DOTENV" ]; then
  _ck="`$(rick_dotenv_get CURSOR_API_KEY "`$HERMES_DOTENV")"
  if [ -n "`$_ck" ]; then
    export CURSOR_API_KEY="`$_ck"
    CURSOR_KEY_PRESENT=YES
  fi
  _cl="`$(rick_dotenv_get RICK_CURSOR_CLOUD_WORKER_LAUNCH_ENABLED "`$HERMES_DOTENV")"
  if [ -n "`$_cl" ]; then export RICK_CURSOR_CLOUD_WORKER_LAUNCH_ENABLED="`$_cl"; fi
  _po="`$(rick_dotenv_get RICK_CODING_WORKER_PROVIDER_ORDER "`$HERMES_DOTENV")"
  if [ -n "`$_po" ]; then export RICK_CODING_WORKER_PROVIDER_ORDER="`$_po"; fi
  _gs="`$(rick_dotenv_get RICK_GLOBAL_SAFETY_STOP "`$HERMES_DOTENV")"
  if [ -n "`$_gs" ]; then export RICK_GLOBAL_SAFETY_STOP="`$_gs"; fi
  _ws="`$(rick_dotenv_get RICK_WORKER_ORCHESTRATOR_SAFETY_STOP "`$HERMES_DOTENV")"
  if [ -n "`$_ws" ]; then export RICK_WORKER_ORCHESTRATOR_SAFETY_STOP="`$_ws"; fi
  _ok="`$(rick_dotenv_get OLLAMA_API_KEY "`$HERMES_DOTENV")"
  if [ -n "`$_ok" ]; then export OLLAMA_API_KEY="`$_ok"; fi
  _ol="`$(rick_dotenv_get RICK_OLLAMA_CLOUD_WORKER_LAUNCH_ENABLED "`$HERMES_DOTENV")"
  if [ -n "`$_ol" ]; then export RICK_OLLAMA_CLOUD_WORKER_LAUNCH_ENABLED="`$_ol"; fi
  _cc="`$(rick_dotenv_get RICK_CLAUDE_CODE_WORKER_LAUNCH_ENABLED "`$HERMES_DOTENV")"
  if [ -n "`$_cc" ]; then export RICK_CLAUDE_CODE_WORKER_LAUNCH_ENABLED="`$_cc"; fi
fi
echo "CURSOR_API_KEY_PRESENT=`$CURSOR_KEY_PRESENT"
echo "RICK_CURSOR_CLOUD_WORKER_LAUNCH_ENABLED=`${RICK_CURSOR_CLOUD_WORKER_LAUNCH_ENABLED:-}"
echo "CURSOR_LIVE_LAUNCH_READY=`$([ "`$CURSOR_KEY_PRESENT" = YES ] && [ "`${RICK_CURSOR_CLOUD_WORKER_LAUNCH_ENABLED:-}" = 1 ] && echo YES || echo NO)"
PATH="`$(dirname "`$NODE_BIN"):`$PATH"
export PATH
step ROADMAP_PIN_CHECK ENV_CHECK MISSING_ROADMAP_CONFIG
if [ -z "`${RICK_ROADMAP_TASKS_PATH:-}" ]; then
  RUNNER_FAILURE_CLASS=MISSING_ROADMAP_CONFIG
  echo "FAILURE_CLASS=MISSING_ROADMAP_CONFIG" >&2
  echo "MISSING_ROADMAP_CONFIG_CANNOT_FALSE_PASS=YES" >&2
  fail_exit 4
fi
if [ ! -f "`$RICK_ROADMAP_TASKS_PATH" ]; then
  RUNNER_FAILURE_CLASS=ROADMAP_FILE_MISSING
  echo "FAILURE_CLASS=ROADMAP_FILE_MISSING path=`$RICK_ROADMAP_TASKS_PATH" >&2
  fail_exit 4
fi
echo "WAKE_MODE=$Mode"
echo "RICK_ROADMAP_TASKS_PATH=`$RICK_ROADMAP_TASKS_PATH"
echo "RICK_WORKER_JOBS_DIR=`$RICK_WORKER_JOBS_DIR"
echo "RICK_SCHEDULER_EVENTS_DIR=`$RICK_SCHEDULER_EVENTS_DIR"
echo "FAC_WAKE_ENV_CONTRACT=PINNED"
echo "HOURLY_UNATTENDED_POLLING=OFF"
echo "UNRESOLVED_REQUIRED_TOOL_COUNT=0"
step CONTROLLER_CLI_EXEC NODE_TSX_LOCAL CONTROLLER_CLI_NONZERO
set +e
if [ -x "`$TSX_ENTRY" ] && [ ! -f "`$TSX_ENTRY" ]; then
  # .bin shim
  "`$TSX_ENTRY" scripts/rick-autonomous-controller-cli.ts $cliArgs
  CLI_EC=`$?
elif [[ "`$TSX_ENTRY" == *.mjs ]] || [[ "`$TSX_ENTRY" == *.js ]]; then
  "`$NODE_BIN" "`$TSX_ENTRY" scripts/rick-autonomous-controller-cli.ts $cliArgs
  CLI_EC=`$?
else
  "`$NODE_BIN" "`$TSX_ENTRY" scripts/rick-autonomous-controller-cli.ts $cliArgs
  CLI_EC=`$?
fi
set -e
echo "CONTROLLER_CLI_EXIT=`$CLI_EC"
if [ "`$CLI_EC" -ne 0 ]; then
  RUNNER_FAILURE_CLASS=CONTROLLER_CLI_NONZERO
  echo "FAILURE_CLASS=CONTROLLER_CLI_NONZERO" >&2
  fail_exit "`$CLI_EC"
fi
echo "RUNNER_STEP=COMPLETE"
echo "RUNNER_FAILURE_CLASS=NONE"
echo "RUNNER_MARKER_PATH=`$RUNNER_MARKER_PATH"
echo "WSL_RUNNER_NONZERO_WITHOUT_FAILURE_STAGE=FORBIDDEN"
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
    # Classify from stderr/stdout when present (prefer explicit RUNNER_* evidence)
    $errText = ""
    $outText = ""
    try { if (Test-Path $stderrFile) { $errText = Get-Content -LiteralPath $stderrFile -Raw } } catch { }
    try { if (Test-Path $stdoutFile) { $outText = Get-Content -LiteralPath $stdoutFile -Raw } } catch { }
    $combined = $outText + "`n" + $errText
    $cls = "WAKE_CLI_NONZERO"
    $runnerStep = $null
    $runnerFail = $null
    # Prefer explicit RUNNER_STEP= (fail_exit/emit_fail). Ignore COMPLETE; take last failure stage.
    foreach ($m in [regex]::Matches($combined, '(?m)^RUNNER_STEP=([A-Za-z0-9_]+)$')) {
      $v = $m.Groups[1].Value
      if ($v -ne "COMPLETE") { $runnerStep = $v }
    }
    if (-not $runnerStep) {
      foreach ($m in [regex]::Matches($combined, '(?m)^RUNNER_STEP_BEGIN=([A-Za-z0-9_]+)$')) {
        $runnerStep = $m.Groups[1].Value
      }
    }
    foreach ($m in [regex]::Matches($combined, '(?m)^RUNNER_FAILURE_CLASS=([A-Za-z0-9_]+)$')) {
      $v = $m.Groups[1].Value
      if ($v -ne "NONE") { $runnerFail = $v }
    }
    if ($runnerFail -and $runnerFail -ne "NONE") { $cls = $runnerFail }
    elseif ($combined -match 'MISSING_ROADMAP_CONFIG') { $cls = "MISSING_ROADMAP_CONFIG" }
    elseif ($combined -match 'CANONICAL_COMMIT_MISMATCH') { $cls = "CANONICAL_COMMIT_MISMATCH" }
    elseif ($combined -match 'NODE_RUNTIME_NOT_INSTALLED') { $cls = "NODE_RUNTIME_NOT_INSTALLED" }
    elseif ($combined -match 'NODE_NOT_IN_PATH') { $cls = "NODE_NOT_IN_PATH" }
    elseif ($combined -match 'TSX_NOT_RESOLVED') { $cls = "TSX_NOT_RESOLVED" }
    elseif ($combined -match 'NPX_NOT_IN_PATH') { $cls = "NPX_NOT_IN_PATH" }
    elseif ($combined -match 'CONTROLLER_CLI_MISSING|CONTROLLER_CLI_NONZERO') { $cls = "CONTROLLER_CLI_NONZERO" }
    elseif ($combined -match 'bad interpreter|cannot execute') { $cls = "RUNNER_BASH_INTERPRETER_FAILED" }
    elseif ($combined -match 'WSL_RUNNER_UNCAUGHT_NONZERO|unbound variable') { $cls = "WSL_RUNNER_UNCAUGHT_NONZERO" }
    elseif ($combined -match 'Cannot find module|EACCES|tsx') { $cls = "NODE_TSX_RESOLVE_FAILED" }
    if (-not $runnerStep -or -not $runnerFail) {
      Write-Output "WSL_RUNNER_NONZERO_WITHOUT_FAILURE_STAGE=VIOLATION"
    } else {
      Write-Output "WSL_RUNNER_NONZERO_WITHOUT_FAILURE_STAGE=FORBIDDEN"
    }
    if ($runnerStep) { Write-Output ("RUNNER_STEP=" + $runnerStep) }
    if ($runnerFail) { Write-Output ("RUNNER_FAILURE_CLASS=" + $runnerFail) }
    Write-Output ("FAILURE_CLASS=" + $cls)
    Write-Output "STARTUP_RECONCILE_STDOUT_PATH=$stdoutFile"
    Write-Output "STARTUP_RECONCILE_STDERR_PATH=$stderrFile"
    exit $code
  }
  Write-Output "WAKE_RESULT=PASS"
  # Defer auto-sync + gate auto-dispatch until after single-flight lock release
  # so nested live-wake-startup-verify can acquire the lock (or nested PASS path).
  try {
    $passOut = ""
    try { if (Test-Path $stdoutFile) { $passOut = Get-Content -LiteralPath $stdoutFile -Raw } } catch { }
    if ($passOut -match 'MERGED_AND_CONSUMED|SUPERSEDED_WITHOUT_EXECUTION|POST_APPROVE_AUTO_SYNC_QUEUED=YES|ALREADY_ON_MAIN_QUEUED|WAITED_ON_MAIN_QUEUED') {
      Write-Output "POST_APPROVE_AUTO_SYNC_AFTER_WAKE=YES"
      Write-Output "POST_APPROVE_AUTO_SYNC_DEFERRED_UNTIL_LOCK_RELEASE=YES"
      $script:DrainAutoSyncAfterUnlock = $true
    }
  } catch {
    Write-Output "POST_APPROVE_AUTO_SYNC=FAIL"
    Write-Output "POST_APPROVE_AUTO_SYNC_FAIL=DRAIN_SCHEDULE_EXCEPTION"
  }
  # Always try dispatch-only pickup of PENDING gates after a successful wake
  # (identity CURRENT required inside the tool; never merge/approve).
  $script:RunAutoDispatchAfterUnlock = $true
  Write-Output "GATE_AUTO_DISPATCH_DEFERRED_UNTIL_LOCK_RELEASE=YES"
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
    $lockTaken = $false
  }
  # Lock released - safe for auto-sync verify to spawn nested wake-once.
  if ($script:DrainAutoSyncAfterUnlock) {
    try {
      # Belt-and-suspenders: if another wake raced the lock, nested verify PASSes.
      $env:RICK_LIVE_WAKE_VERIFY_NESTED = "1"
      $asc = Drain-RickPostApproveAutoSyncQueue
      if ($asc -ne 0) {
        Write-Output "POST_APPROVE_AUTO_SYNC=FAIL"
        Write-Output "WAKE_RESULT=PASS_WITH_AUTO_SYNC_FAIL"
      } else {
        Write-Output "POST_APPROVE_AUTO_SYNC=PASS"
        Write-Output "MICHAEL_POST_LAND_BLOCK_REQUIRED=NO"
      }
    } catch {
      Write-Output "POST_APPROVE_AUTO_SYNC=FAIL"
      Write-Output "POST_APPROVE_AUTO_SYNC_FAIL=DRAIN_EXCEPTION"
    } finally {
      Remove-Item Env:RICK_LIVE_WAKE_VERIFY_NESTED -ErrorAction SilentlyContinue
    }
  }
  # Before auto-dispatch: pull any new refs/rick-gates blobs (SkipAutoDispatch -
  # this wake owns the subsequent dispatch call).
  try {
    Write-Output "RICK_GATES_REF_POLL_BEFORE_DISPATCH=YES"
    $grpCandidates = @(
      (Join-Path $HermesHome "scripts\rick-gates-ref-poll.ps1"),
      (Join-Path $PSScriptRoot "rick-gates-ref-poll.ps1")
    )
    $grpTool = $null
    foreach ($c in $grpCandidates) {
      if (Test-Path -LiteralPath $c) { $grpTool = $c; break }
    }
    if ($grpTool) {
      $grpRepo = if ($CanonicalRepo) { $CanonicalRepo } else { "/home/omni/rick-hermes-brain2" }
      $grpWt = ($grpRepo.TrimEnd('/') + "/.rick-controller-wake-run")
      & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $grpTool `
        -HermesHome $HermesHome `
        -CanonicalLinuxRepo $grpRepo `
        -WakeWorktree $grpWt `
        -Distro $Distro `
        -SkipAutoDispatch
      Write-Output ("RICK_GATES_REF_POLL_EXIT=" + $LASTEXITCODE)
    } else {
      Write-Output "RICK_GATES_REF_POLL_BEFORE_DISPATCH=SKIP_TOOL_MISSING"
    }
  } catch {
    Write-Output "RICK_GATES_REF_POLL_BEFORE_DISPATCH=FAIL"
    Write-Output ("RICK_GATES_REF_POLL_FAIL=" + $_.Exception.Message)
  }
  if ($script:RunAutoDispatchAfterUnlock) {
    try {
      $adDesktop = if ($env:RICK_WINDOWS_RUNTIME) { $env:RICK_WINDOWS_RUNTIME } else { "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain" }
      $adRepo = if ($CanonicalRepo) { $CanonicalRepo } else { "/home/omni/rick-hermes-brain2" }
      $adToolCandidates = @(
        (Join-Path $HermesHome "scripts\rick-discord-auto-dispatch-gates.ps1"),
        (Join-Path $adDesktop "scripts\rick-discord-auto-dispatch-gates.ps1"),
        (Join-Path $PSScriptRoot "rick-discord-auto-dispatch-gates.ps1")
      )
      $adTool = $null
      foreach ($c in $adToolCandidates) {
        if (Test-Path -LiteralPath $c) { $adTool = $c; break }
      }
      if ($adTool) {
        Write-Output "GATE_AUTO_DISPATCH_AFTER_WAKE=YES"
        Write-Output ("GATE_AUTO_DISPATCH_TOOL=" + $adTool)
        # Planner must use wake worktree (tsx + lockfile-hash deps), not stale REPO checkout.
        $adWt = ($adRepo.TrimEnd('/') + "/.rick-controller-wake-run")
        Write-Output ("GATE_AUTO_DISPATCH_WAKE_WORKTREE=" + $adWt)
        & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $adTool `
          -HermesHome $HermesHome `
          -CanonicalLinuxRepo $adRepo `
          -WakeWorktree $adWt `
          -Distro $Distro
        $adEc = $LASTEXITCODE
        Write-Output ("GATE_AUTO_DISPATCH_EXIT=" + $adEc)
        # exit 0 with PASS_NOTHING_PENDING is success (no pending gates).
      } else {
        Write-Output "GATE_AUTO_DISPATCH_AFTER_WAKE=SKIP_TOOL_MISSING"
      }
    } catch {
      Write-Output "GATE_AUTO_DISPATCH_AFTER_WAKE=FAIL"
      Write-Output ("GATE_AUTO_DISPATCH_FAIL=" + $_.Exception.Message)
    }
  }
}
