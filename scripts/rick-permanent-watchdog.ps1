# Permanent watchdog. Pings healthchecks.io, then runs the phone-alert watch.
# Starts at logon and repeats every 5 minutes. Hidden. Does not print the ping URL.
param(
  [switch]$InstallSchedule,
  [switch]$Once
)

$ErrorActionPreference = "Stop"
$TaskName = "RickPermanentWatchdog"
$HermesHome = Join-Path $env:LOCALAPPDATA "hermes"
$LogDir = Join-Path $HermesHome "rick-permanent-watchdog-logs"

function Write-Utf8NoBom([string]$Path, [string]$Content) {
  $utf8 = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($Path, $Content, $utf8)
}

function Invoke-WatchdogOnce {
  $node = Get-Command node -ErrorAction SilentlyContinue
  if (-not $node) {
    $node = Get-Command node.exe -ErrorAction SilentlyContinue
  }
  $scriptDir = $PSScriptRoot
  $ping = Join-Path $scriptDir "healthchecks-ping.mjs"
  $watch = Join-Path $scriptDir "rick-ntfy-watch.mjs"
  if (-not (Test-Path -LiteralPath $ping)) {
    Write-Output "WATCHDOG_PING=MISSING"
    exit 2
  }
  Push-Location $scriptDir
  try {
    & node $ping
  } finally {
    Pop-Location
  }
  if (Test-Path -LiteralPath $watch) {
    node $watch
  }
  $phone = Join-Path $scriptDir "rick-phone-alert-watch.mjs"
  if (Test-Path -LiteralPath $phone) {
    node $phone
  }
  $repo = "/home/omni/rick-hermes-brain2"
  $envPrefix = "export HERMES_HOME=/mnt/c/Users/falle/AppData/Local/hermes; export RICK_WORKER_JOBS_DIR=$repo/.hermes/development/worker-jobs; export RICK_ROADMAP_TASKS_PATH=$repo/.hermes/development/ROADMAP_TASKS.json; export RICK_SCHEDULER_EVENTS_DIR=$repo/.hermes/development/scheduler-events; export RICK_DISCORD_HUMAN_GATE_DIR=/mnt/c/Users/falle/AppData/Local/hermes/rick-discord-human-gates; cd $repo && "
  foreach ($tool in @(
    @{ Name = "WORKER_RECONCILE"; Path = "scripts/rick-reconcile-workers.mts" },
    @{ Name = "LANDED_JOB_CLOSE"; Path = "scripts/rick-close-landed-jobs.mts" },
    @{ Name = "LAND_CURSOR_LOOP"; Path = "scripts/rick-land-cursor-loop.mts" }
  )) {
    $bash = $envPrefix + "if test -f " + $tool.Path + "; then npx --yes tsx " + $tool.Path + "; else echo " + $tool.Name + "=SKIP_TOOL_MISSING; fi"
    & wsl.exe -d Ubuntu -e bash -lc $bash
  }
  Write-Output "WATCHDOG_ONCE=DONE"
}

if ($InstallSchedule) {
  New-Item -ItemType Directory -Force -Path $HermesHome | Out-Null
  New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
  $scriptDestDir = Join-Path $HermesHome "scripts"
  New-Item -ItemType Directory -Force -Path $scriptDestDir | Out-Null
  Copy-Item -LiteralPath $PSCommandPath -Destination (Join-Path $scriptDestDir "rick-permanent-watchdog.ps1") -Force
  Copy-Item -LiteralPath (Join-Path $PSScriptRoot "healthchecks-ping.mjs") -Destination (Join-Path $scriptDestDir "healthchecks-ping.mjs") -Force
  foreach ($name in @("rick-ntfy-watch.mjs", "ntfy-push.mjs", "rick-phone-alert-watch.mjs", "rick-phone-alerts.mjs")) {
    $src = Join-Path $PSScriptRoot $name
    if (Test-Path -LiteralPath $src) {
      Copy-Item -LiteralPath $src -Destination (Join-Path $scriptDestDir $name) -Force
    }
  }
  $cmdPath = Join-Path $HermesHome "rick-permanent-watchdog-launch.cmd"
  $vbsPath = Join-Path $HermesHome "rick-permanent-watchdog-launch.vbs"
  $cmdBody = @"
@echo off
set "HERMES=%~dp0"
set "HERMES=%HERMES:~0,-1%"
set "LOGDIR=%HERMES%\rick-permanent-watchdog-logs"
if not exist "%LOGDIR%" mkdir "%LOGDIR%"
powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "%HERMES%\scripts\rick-permanent-watchdog.ps1" -Once >> "%LOGDIR%\LATEST.log" 2>&1
"@
  Write-Utf8NoBom -Path $cmdPath -Content $cmdBody
  $vbsBody = @"
Set sh = CreateObject("Wscript.Shell")
sh.Run "cmd.exe /c """ & CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName) & "\rick-permanent-watchdog-launch.cmd""", 0, False
"@
  Write-Utf8NoBom -Path $vbsPath -Content $vbsBody
  $tr = "wscript.exe //B `"$vbsPath`""
  if ($tr.Length -gt 261) {
    Write-Output "WATCHDOG_SCHEDULE_INSTALLED=NO"
    Write-Output "BLOCKER=SCHTASKS_TR_TOO_LONG"
    exit 2
  }
  $prev = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    $create = & schtasks.exe /Create /TN $TaskName /TR $tr /SC MINUTE /MO 5 /F /RL LIMITED 2>&1
    $createEc = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $prev
  }
  Write-Output ("SCHTASKS_CREATE_EXIT=" + $createEc)
  if ($createEc -ne 0) { exit 2 }
  Write-Output "WATCHDOG_SCHEDULE_INSTALLED=YES"
  Write-Output "WATCHDOG_TRIGGER=5_MINUTES"
  exit 0
}

if ($Once) {
  Invoke-WatchdogOnce
  exit 0
}

Write-Output "WATCHDOG_USAGE=InstallSchedule_or_Once"
exit 2
