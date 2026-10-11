# Loop doctor. Every 5 minutes, independent of Cursor chat and the post-land hook.
# Polls the Cursor API, publishes a Discord gate when a worker finishes with a pull request,
# and launches the next ready task when the slot is free.
param(
  [switch]$InstallSchedule,
  [switch]$Once
)

$ErrorActionPreference = "Stop"
$TaskName = "RickLoopDoctor"
$HermesHome = Join-Path $env:LOCALAPPDATA "hermes"
$LogDir = Join-Path $HermesHome "rick-loop-doctor"

function Write-Utf8NoBom([string]$Path, [string]$Content) {
  $utf8 = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($Path, $Content, $utf8)
}

function Invoke-LoopDoctorOnce {
  New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
  $bash = "cd /home/omni/rick-dev && set -a; if [ -f `$HOME/.config/rick/openai.env ]; then . `$HOME/.config/rick/openai.env; fi; set +a; export HERMES_HOME=/mnt/c/Users/falle/AppData/Local/hermes; export RICK_WORKER_JOBS_DIR=/home/omni/rick-hermes-brain2/.hermes/development/worker-jobs; export RICK_ROADMAP_TASKS_PATH=/home/omni/rick-hermes-brain2/.hermes/development/ROADMAP_TASKS.json; export RICK_SCHEDULER_EVENTS_DIR=/home/omni/rick-hermes-brain2/.hermes/development/scheduler-events; export RICK_DISCORD_HUMAN_GATE_DIR=/mnt/c/Users/falle/AppData/Local/hermes/rick-discord-human-gates; export RICK_CURSOR_CLOUD_WORKER_LAUNCH_ENABLED=1; npx --yes tsx scripts/rick-loop-doctor.mts"
  & wsl.exe -d Ubuntu -e bash -lc $bash
  Write-Output "LOOP_DOCTOR_ONCE=DONE"
}

if ($InstallSchedule) {
  New-Item -ItemType Directory -Force -Path $HermesHome | Out-Null
  New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
  $scriptDestDir = Join-Path $HermesHome "scripts"
  New-Item -ItemType Directory -Force -Path $scriptDestDir | Out-Null
  $scriptDest = Join-Path $scriptDestDir "rick-loop-doctor.ps1"
  if (-not [string]::Equals($PSCommandPath, $scriptDest, [System.StringComparison]::OrdinalIgnoreCase)) {
    Copy-Item -LiteralPath $PSCommandPath -Destination $scriptDest -Force
  }
  $cmdPath = Join-Path $HermesHome "rick-loop-doctor-launch.cmd"
  $vbsPath = Join-Path $HermesHome "rick-loop-doctor-launch.vbs"
  $cmdBody = @"
@echo off
set "HERMES=%LOCALAPPDATA%\hermes"
set "LOGDIR=%HERMES%\rick-loop-doctor"
if not exist "%LOGDIR%" mkdir "%LOGDIR%"
powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "%HERMES%\scripts\rick-loop-doctor.ps1" -Once >> "%LOGDIR%\LATEST.log" 2>&1
"@
  Write-Utf8NoBom -Path $cmdPath -Content $cmdBody
  $vbsBody = @"
Set sh = CreateObject("Wscript.Shell")
sh.Run "cmd.exe /c """ & CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName) & "\rick-loop-doctor-launch.cmd""", 0, False
"@
  Write-Utf8NoBom -Path $vbsPath -Content $vbsBody
  $tr = "wscript.exe //B `"$vbsPath`""
  $prev = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    & schtasks.exe /Create /TN $TaskName /TR $tr /SC MINUTE /MO 5 /F /RL LIMITED 2>&1 | Out-Null
    $createEc = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $prev
  }
  Write-Output ("SCHTASKS_CREATE_EXIT=" + $createEc)
  if ($createEc -ne 0) { exit 2 }
  Write-Output "LOOP_DOCTOR_SCHEDULE_INSTALLED=YES"
  Write-Output "LOOP_DOCTOR_TRIGGER=5_MINUTES"
  exit 0
}

if ($Once) {
  Invoke-LoopDoctorOnce
  exit 0
}

Write-Output "LOOP_DOCTOR_USAGE=InstallSchedule_or_Once"
exit 2
