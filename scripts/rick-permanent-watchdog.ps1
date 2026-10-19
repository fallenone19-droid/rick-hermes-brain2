# Permanent watchdog. Pings healthchecks.io, then runs the phone-alert watch.
# Starts at logon and repeats every 5 minutes. Hidden. Does not print the ping URL.
param(
  [switch]$InstallSchedule,
  [switch]$Once,
  [switch]$AlertStepsOnly
)

$ErrorActionPreference = "Stop"
$TaskName = "RickPermanentWatchdog"
$HermesHome = Join-Path $env:LOCALAPPDATA "hermes"
$LogDir = Join-Path $HermesHome "rick-permanent-watchdog-logs"

function Write-Utf8NoBom([string]$Path, [string]$Content) {
  $utf8 = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($Path, $Content, $utf8)
}

# Runs "node <script>" with a time limit. Output goes to the log as it is; the exit code (124 on timeout) is left in
# $script:BoundedNodeExit, because a return value would be mixed with the output lines.
# Start-Process without -Wait + WaitForExit(ms): -Wait also waits for descendants and can hang (PS 5.1).
function Invoke-BoundedNode([string]$Script, [int]$Seconds) {
  $nodeCmd = Get-Command node -ErrorAction SilentlyContinue
  if (-not $nodeCmd) { $nodeCmd = Get-Command node.exe -ErrorAction SilentlyContinue }
  $script:BoundedNodeExit = 1
  if (-not $nodeCmd) { Write-Output "NODE_MISSING"; $script:BoundedNodeExit = 127; return }
  $outFile = [System.IO.Path]::GetTempFileName()
  $errFile = [System.IO.Path]::GetTempFileName()
  try {
    $p = Start-Process -FilePath $nodeCmd.Source -ArgumentList @($Script) -PassThru -WindowStyle Hidden -RedirectStandardOutput $outFile -RedirectStandardError $errFile
    $null = $p.Handle
    $done = $p.WaitForExit($Seconds * 1000)
    if (-not $done) {
      try { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue } catch { }
    }
    foreach ($f in @($outFile, $errFile)) {
      try { foreach ($line in [System.IO.File]::ReadAllLines($f)) { Write-Output $line } } catch { }
    }
    if (-not $done) {
      Write-Output ("STEP_TIMEOUT=" + (Split-Path -Leaf $Script) + " after " + $Seconds + "s")
      $script:BoundedNodeExit = 124
      return
    }
    $ec = $p.ExitCode
    if ($null -eq $ec) { $ec = 1 }
    $script:BoundedNodeExit = [int]$ec
  } finally {
    Remove-Item -LiteralPath $outFile, $errFile -Force -ErrorAction SilentlyContinue
  }
}

# The alert watchers run after the pass. Their output goes to the log as it is; the result is left in
# $script:AlertStepExit (0, or the first failing step's exit code). It is not "returned", because a function
# would mix the node output into its return value.
function Invoke-AlertSteps {
  $scriptDir = $PSScriptRoot
  $script:AlertStepExit = 0
  $stepSeconds = 60
  if ($env:RICK_ALERT_STEP_TIMEOUT_SEC -match '^\d+$') { $stepSeconds = [int]$env:RICK_ALERT_STEP_TIMEOUT_SEC }
  # A step that fails must say FAIL and fail the run. It used to print the next step's PASS and exit 0
  # while the alert watcher crashed on every pass. PS 5.1: native stderr under Stop throws, so use Continue.
  $stepFail = 0
  $prevEap = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    $watch = Join-Path $scriptDir "rick-ntfy-watch.mjs"
    if (Test-Path -LiteralPath $watch) {
      if (-not $env:RICK_PHONE_APP_ORIGIN) { $env:RICK_PHONE_APP_ORIGIN = "http://100.107.13.126:8788" }
      Invoke-BoundedNode $watch $stepSeconds
      $watchEc = $script:BoundedNodeExit
      if ($watchEc -ne 0) {
        Write-Output ("NTFY_WATCH=FAIL exit=" + $watchEc)
        if ($stepFail -eq 0) { $stepFail = $watchEc }
      }
    }
    $phone = Join-Path $scriptDir "rick-phone-alert-watch.mjs"
    if (Test-Path -LiteralPath $phone) {
      Invoke-BoundedNode $phone $stepSeconds
      $phoneEc = $script:BoundedNodeExit
      if ($phoneEc -ne 0) {
        Write-Output ("PHONE_ALERT_WATCH=FAIL exit=" + $phoneEc)
        if ($stepFail -eq 0) { $stepFail = $phoneEc }
      }
    }
  } finally {
    $ErrorActionPreference = $prevEap
  }
  $script:AlertStepExit = $stepFail
}

function Invoke-WatchdogOnce {
  $scriptDir = $PSScriptRoot
  $pass = Join-Path $scriptDir "rick-watchdog-pass.sh"
  if (-not (Test-Path -LiteralPath $pass)) {
    $pass = "\\wsl$\Ubuntu\home\omni\rick-dev\scripts\rick-watchdog-pass.sh"
  }
  $wslPass = (& wsl.exe -d Ubuntu -e wslpath -a $pass).Trim()
  $runner = Join-Path $HermesHome "rick-watchdog-once.sh"
  $bash = @"
set -u
export CI=1
export GIT_TERMINAL_PROMPT=0
export HERMES_HOME=/mnt/c/Users/falle/AppData/Local/hermes
export RICK_WORKER_JOBS_DIR=/home/omni/rick-hermes-brain2/.hermes/development/worker-jobs
export RICK_ROADMAP_TASKS_PATH=/home/omni/rick-hermes-brain2/.hermes/development/ROADMAP_TASKS.json
export RICK_SCHEDULER_EVENTS_DIR=/home/omni/rick-hermes-brain2/.hermes/development/scheduler-events
export RICK_DISCORD_HUMAN_GATE_DIR=/mnt/c/Users/falle/AppData/Local/hermes/rick-discord-human-gates
export RICK_CURSOR_CLOUD_WORKER_LAUNCH_ENABLED=1
bash '$wslPass'
"@
  Write-Utf8NoBom -Path $runner -Content ($bash -replace "`r`n", "`n")
  $wslRunner = (& wsl.exe -d Ubuntu -e wslpath -a $runner).Trim()
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = "wsl.exe"
  $psi.Arguments = "-d Ubuntu -e bash $wslRunner"
  $psi.UseShellExecute = $false
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  $proc = New-Object System.Diagnostics.Process
  $proc.StartInfo = $psi
  [void]$proc.Start()
  $null = $proc.Handle
  if (-not $proc.WaitForExit(240000)) {
    try { $proc.Kill() } catch {}
    Write-Output "STEP_TIMEOUT=watchdog-pass"
    Write-Output "WATCHDOG_ONCE=FAIL exit=124"
    exit 124
  }
  $out = $proc.StandardOutput.ReadToEnd()
  $err = $proc.StandardError.ReadToEnd()
  if ($out) { Write-Output $out.TrimEnd() }
  if ($err) { Write-Output $err.TrimEnd() }
  $code = $proc.ExitCode
  if ($code -eq 124) {
    Write-Output "STEP_TIMEOUT=watchdog-pass"
  }
  if ($code -eq 0) {
    $ping = Join-Path $scriptDir "healthchecks-ping.mjs"
    if (Test-Path -LiteralPath $ping) {
      $node = Get-Command node -ErrorAction SilentlyContinue
      if (-not $node) { $node = Get-Command node.exe -ErrorAction SilentlyContinue }
      if ($node) { & $node.Source $ping }
    }
    Write-Output "HEALTHCHECKS_PING=AFTER_PASS"
  } else {
    Write-Output "HEALTHCHECKS_PING=SKIPPED"
    Write-Output ("WATCHDOG_ONCE=FAIL exit=" + $code)
    exit $code
  }
  Invoke-AlertSteps
  if ($script:AlertStepExit -ne 0) {
    Write-Output ("WATCHDOG_ONCE=FAIL exit=" + $script:AlertStepExit)
    exit $script:AlertStepExit
  }
  $global:LASTEXITCODE = 0
  Write-Output "WATCHDOG_ONCE=DONE"
}

if ($InstallSchedule) {
  New-Item -ItemType Directory -Force -Path $HermesHome | Out-Null
  New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
  $scriptDestDir = Join-Path $HermesHome "scripts"
  New-Item -ItemType Directory -Force -Path $scriptDestDir | Out-Null
  Copy-Item -LiteralPath $PSCommandPath -Destination (Join-Path $scriptDestDir "rick-permanent-watchdog.ps1") -Force
  Copy-Item -LiteralPath (Join-Path $PSScriptRoot "healthchecks-ping.mjs") -Destination (Join-Path $scriptDestDir "healthchecks-ping.mjs") -Force
  foreach ($name in @("rick-ntfy-watch.mjs", "rick-app-alerts.mjs", "ntfy-push.mjs", "rick-phone-alert-watch.mjs", "rick-morning-summary-watch.mjs", "rick-phone-alerts.mjs", "rick-watchdog-pass.sh")) {
    $src = Join-Path $PSScriptRoot $name
    if (Test-Path -LiteralPath $src) {
      Copy-Item -LiteralPath $src -Destination (Join-Path $scriptDestDir $name) -Force
    }
  }
  $cmdPath = Join-Path $HermesHome "rick-permanent-watchdog-launch.cmd"
  $cmdBody = @"
@echo off
set "HERMES=%~dp0"
set "HERMES=%HERMES:~0,-1%"
set "LOGDIR=%HERMES%\rick-permanent-watchdog-logs"
if not exist "%LOGDIR%" mkdir "%LOGDIR%"
powershell.exe -NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File "%HERMES%\scripts\rick-permanent-watchdog.ps1" -Once >> "%LOGDIR%\LATEST.log" 2>&1
"@
  Write-Utf8NoBom -Path $cmdPath -Content $cmdBody
  # Every task starts through the hidden launcher (RickHidden.exe): no console window, no flicker, no focus steal.
  $hiddenHelper = Join-Path $PSScriptRoot "rick-hidden-launcher.ps1"
  if (-not (Test-Path -LiteralPath $hiddenHelper)) { Write-Output "BLOCKER=HIDDEN_LAUNCHER_HELPER_MISSING"; exit 2 }
  . $hiddenHelper
  $hiddenInstalled = Join-Path (Join-Path $HermesHome "scripts") "rick-hidden-launcher.ps1"
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $hiddenInstalled) | Out-Null
  if (-not [string]::Equals($hiddenHelper, $hiddenInstalled, [System.StringComparison]::OrdinalIgnoreCase)) { Copy-Item -LiteralPath $hiddenHelper -Destination $hiddenInstalled -Force }
  $tr = New-RickHiddenTr -HermesHome $HermesHome -Program "cmd.exe" -Arguments @("/c", $cmdPath) -Detach
  if ($tr.Length -gt 261) {
    Write-Output "WATCHDOG_SCHEDULE_INSTALLED=NO"
    Write-Output "BLOCKER=SCHTASKS_TR_TOO_LONG"
    exit 2
  }
  $prev = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    $create = & schtasks.exe /Create /TN $TaskName /TR (ConvertTo-RickSchtasksArg $tr) /SC MINUTE /MO 5 /F /RL LIMITED 2>&1
    $createEc = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $prev
  }
  Write-Output ("SCHTASKS_CREATE_EXIT=" + $createEc)
  if ($createEc -ne 0) { exit 2 }
  # The old RickLoopDoctor task is usually gone already. On PowerShell 5.1, native stderr under
  # ErrorActionPreference=Stop throws, which used to fail the install after the task was created.
  $prev = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    & schtasks.exe /Query /TN RickLoopDoctor 2>$null | Out-Null
    if ($LASTEXITCODE -eq 0) {
      & schtasks.exe /Delete /TN RickLoopDoctor /F 2>$null | Out-Null
      Write-Output "RICK_LOOP_DOCTOR_TASK=REMOVED"
    } else {
      Write-Output "RICK_LOOP_DOCTOR_TASK=ABSENT"
    }
  } catch {
    Write-Output "RICK_LOOP_DOCTOR_TASK=REMOVE_SKIPPED"
  } finally {
    $ErrorActionPreference = $prev
  }
  Write-Output "WATCHDOG_SCHEDULE_INSTALLED=YES"
  Write-Output "WATCHDOG_TRIGGER=5_MINUTES"
  exit 0
}

if ($AlertStepsOnly) {
  Invoke-AlertSteps
  if ($script:AlertStepExit -ne 0) {
    Write-Output ("WATCHDOG_ONCE=FAIL exit=" + $script:AlertStepExit)
    exit $script:AlertStepExit
  }
  Write-Output "WATCHDOG_ALERT_STEPS=PASS"
  exit 0
}

if ($Once) {
  Invoke-WatchdogOnce
  exit $LASTEXITCODE
}

Write-Output "WATCHDOG_USAGE=InstallSchedule_or_Once"
exit 2
