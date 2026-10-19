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
  $bash = @'
set -u
cd /home/omni/rick-dev
export CI=1
export GIT_TERMINAL_PROMPT=0
TSX="/home/omni/rick-dev/node_modules/.bin/tsx"
TSCONFIG="/home/omni/rick-dev/tsconfig.json"
LOGDIR="/mnt/c/Users/falle/AppData/Local/hermes/rick-loop-doctor"
ERR="$LOGDIR/pass.err"
STREAK="$LOGDIR/fail-streak"
mkdir -p "$LOGDIR"
if [ ! -x "$TSX" ] || [ ! -f "$TSCONFIG" ]; then
  echo "LOOP_DOCTOR_ONCE=FAIL doctor tsx or tsconfig missing"
  exit 2
fi
set +e
timeout --kill-after=30s 240 "$TSX" --tsconfig "$TSCONFIG" scripts/rick-loop-doctor.mts </dev/null >"$LOGDIR/pass.out" 2>"$ERR"
ec=$?
set -e
if [ "$ec" -ne 0 ]; then
  line=$(grep -m1 -E 'Error:|Cannot find module|MISSING_DEP' "$ERR" || true)
  line=${line:-"exit $ec"}
  echo "LOOP_DOCTOR_ONCE=FAIL doctor $line"
  n=0
  if [ -f "$STREAK" ]; then n=$(cat "$STREAK"); fi
  n=$((n + 1))
  echo "$n" > "$STREAK"
  if [ "$n" -ge 2 ]; then
    # Rick is not starting or landing work: one "Rick has stopped" row in the app (the push policy decides what buzzes; no ntfy).
    node --input-type=module -e 'import { applyAppAlerts, readAppAlertInbox, writeAppAlertInbox } from "/home/omni/rick-dev/scripts/rick-app-alerts.mjs"; const home = process.env.HERMES_HOME || "/mnt/c/Users/falle/AppData/Local/hermes"; writeAppAlertInbox(home, applyAppAlerts(readAppAlertInbox(home), [{ kind: "stopped", key: "doctor", title: "Rick has stopped", message: process.argv[1] }])); console.log("APP_ALERT=WRITTEN key=doctor");' "The loop doctor failed $n passes in a row, so Rick is not starting or landing work.
If it does not fix itself, the guard restarts it a few times; after that open the PC and check Rick." </dev/null || true
  fi
  exit "$ec"
fi
rm -f "$STREAK" "$LOGDIR/doctor-fail.alerted"
echo "LOOP_DOCTOR_ONCE=DONE"
exit 0
'@
  $runner = Join-Path $HermesHome "rick-loop-doctor-pass.sh"
  Write-Utf8NoBom -Path $runner -Content ($bash -replace "`r`n", "`n")
  $wslRunner = (& wsl.exe -d Ubuntu -e wslpath -a $runner).Trim()
  & wsl.exe -d Ubuntu -e bash $wslRunner
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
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
  $cmdBody = @"
@echo off
set "HERMES=%LOCALAPPDATA%\hermes"
set "LOGDIR=%HERMES%\rick-loop-doctor"
if not exist "%LOGDIR%" mkdir "%LOGDIR%"
powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "%HERMES%\scripts\rick-loop-doctor.ps1" -Once >> "%LOGDIR%\LATEST.log" 2>&1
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
  $prev = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    & schtasks.exe /Create /TN $TaskName /TR (ConvertTo-RickSchtasksArg $tr) /SC MINUTE /MO 5 /F /RL LIMITED 2>&1 | Out-Null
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
  exit $LASTEXITCODE
}

Write-Output "LOOP_DOCTOR_USAGE=InstallSchedule_or_Once"
exit 2
