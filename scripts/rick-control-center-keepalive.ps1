# Keep Rick Command Center listening on port 8788.
# The process binds 0.0.0.0 so Tailscale can reach it. Health probes stay on 127.0.0.1.
# The Command Center allowlist still refuses every address that is not this PC or Tailscale.
# Hidden. Starts at logon. Restarts the backend if it is down. Restarts this watchdog if it crashes.
# Does not print credential values.
param(
  [switch]$InstallSchedule,
  [switch]$Once
)

$ErrorActionPreference = "Stop"
$TaskName = "RickControlCenterKeepalive"
$ListenHost = "0.0.0.0"
$ProbeHost = "127.0.0.1"
$Port = 8788
$Distro = "Ubuntu"
$CcDir = "/home/omni/rick-canonical-runtime/control-center"
$NodeBin = "/home/omni/.local/share/rick-control-center/runtime/node/bin/node"
$HermesHome = Join-Path $env:LOCALAPPDATA "hermes"
$StatusDir = Join-Path $HermesHome "control-center-keepalive"
$StatusPath = Join-Path $StatusDir "STATUS.json"
$LogDir = Join-Path $HermesHome "control-center-keepalive-logs"

function Write-Utf8NoBom([string]$Path, [string]$Content) {
  $utf8 = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($Path, $Content, $utf8)
}

function Get-OllamaCredentialState {
  $envFile = Join-Path $HermesHome ".env"
  if (-not (Test-Path -LiteralPath $envFile)) {
    return @{ State = "MISSING"; Value = $null }
  }
  $value = $null
  foreach ($line in [System.IO.File]::ReadAllLines($envFile)) {
    $trim = $line.Trim()
    if (-not $trim -or $trim.StartsWith("#")) { continue }
    $eq = $trim.IndexOf("=")
    if ($eq -lt 1) { continue }
    $name = $trim.Substring(0, $eq).Trim()
    if ($name -ne "OLLAMA_API_KEY") { continue }
    $raw = $trim.Substring($eq + 1).Trim()
    if (($raw.StartsWith('"') -and $raw.EndsWith('"')) -or ($raw.StartsWith("'") -and $raw.EndsWith("'"))) {
      if ($raw.Length -ge 2) { $raw = $raw.Substring(1, $raw.Length - 2) }
    }
    if ($raw) { $value = $raw }
    break
  }
  if ($value) { return @{ State = "PRESENT"; Value = $value } }
  return @{ State = "MISSING"; Value = $null }
}

function Test-ControlCenterUp {
  try {
    $uri = "http://${ProbeHost}:${Port}/api/health"
    $res = Invoke-WebRequest -Uri $uri -UseBasicParsing -TimeoutSec 3
    return ($res.StatusCode -eq 200)
  } catch {
    return $false
  }
}

function Write-KeepaliveStatus([bool]$Listening, [string]$CredentialState, [string]$Note) {
  New-Item -ItemType Directory -Force -Path $StatusDir | Out-Null
  $obj = [ordered]@{
    listening = $Listening
    host = $ListenHost
    port = $Port
    task = $TaskName
    updatedAt = [DateTime]::UtcNow.ToString("yyyy-MM-ddTHH:mm:ssZ")
    ollamaCredential = $CredentialState
    note = $Note
  }
  $json = $obj | ConvertTo-Json -Compress
  Write-Utf8NoBom -Path $StatusPath -Content $json
  Write-Output ("CC_KEEPALIVE_LISTENING=" + $Listening)
  Write-Output ("CC_KEEPALIVE_CREDENTIAL=" + $CredentialState)
  Write-Output ("CC_KEEPALIVE_NOTE=" + $Note)
  Write-Output ("CC_KEEPALIVE_STATUS=" + $StatusPath)
}

function Start-ControlCenterBackend([string]$CredentialValue) {
  $cmd = "set -e; test -x '$NodeBin'; test -f '$CcDir/server.js'; cd '$CcDir'; export HOST='$ListenHost'; export PORT='$Port'; export CONTROL_CENTER_DATA_DIR='$CcDir/data'; export RICK_ROOT='/home/omni/rick-canonical-runtime'; export HERMES_HOME='/mnt/c/Users/falle/AppData/Local/hermes'; export LOCALAPPDATA='/mnt/c/Users/falle/AppData/Local'; export RICK_CONTROLLER_USE_HERMES_STATE='1'; exec '$NodeBin' --no-warnings server.js"
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = "wsl.exe"
  $psi.Arguments = "-d $Distro -e bash -lc ""$cmd"""
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  if ($CredentialValue) {
    $psi.EnvironmentVariables["OLLAMA_API_KEY"] = $CredentialValue
    $prior = $psi.EnvironmentVariables["WSLENV"]
    if ($prior) {
      $psi.EnvironmentVariables["WSLENV"] = ($prior + ":OLLAMA_API_KEY/u")
    } else {
      $psi.EnvironmentVariables["WSLENV"] = "OLLAMA_API_KEY/u"
    }
  }
  $proc = [System.Diagnostics.Process]::Start($psi)
  Write-Output ("CC_KEEPALIVE_STARTED_PID=" + $proc.Id)
}

function Invoke-KeepaliveOnce {
  $cred = Get-OllamaCredentialState
  $up = Test-ControlCenterUp
  if ($up) {
    Write-KeepaliveStatus -Listening $true -CredentialState $cred.State -Note "LISTENER_UP"
    return
  }
  Start-ControlCenterBackend -CredentialValue $cred.Value
  $ready = $false
  for ($i = 0; $i -lt 20; $i++) {
    Start-Sleep -Seconds 1
    if (Test-ControlCenterUp) { $ready = $true; break }
  }
  if ($ready) {
    Write-KeepaliveStatus -Listening $true -CredentialState $cred.State -Note "STARTED"
  } else {
    Write-KeepaliveStatus -Listening $false -CredentialState $cred.State -Note "START_FAILED"
  }
}

if ($InstallSchedule) {
  New-Item -ItemType Directory -Force -Path $HermesHome | Out-Null
  New-Item -ItemType Directory -Force -Path $StatusDir | Out-Null
  New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
  $scriptDest = Join-Path $HermesHome "scripts\rick-control-center-keepalive.ps1"
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $scriptDest) | Out-Null
  Copy-Item -LiteralPath $PSCommandPath -Destination $scriptDest -Force
  $cmdPath = Join-Path $HermesHome "rick-control-center-keepalive-launch.cmd"
  $cmdBody = @"
@echo off
set "HERMES=%~dp0"
set "HERMES=%HERMES:~0,-1%"
set "LOGDIR=%HERMES%\control-center-keepalive-logs"
if not exist "%LOGDIR%" mkdir "%LOGDIR%"
powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "%HERMES%\scripts\rick-control-center-keepalive.ps1" -Once >> "%LOGDIR%\LATEST.log" 2>&1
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
  Write-Output ("SCHTASKS_TR_LEN=" + $tr.Length)
  if ($tr.Length -gt 261) {
    Write-Output "CC_KEEPALIVE_SCHEDULE_INSTALLED=NO"
    Write-Output "BLOCKER=SCHTASKS_TR_TOO_LONG"
    exit 2
  }
  $prev = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    $create = & schtasks.exe /Create /TN $TaskName /TR (ConvertTo-RickSchtasksArg $tr) /SC MINUTE /MO 1 /F /RL LIMITED 2>&1
    $createEc = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $prev
  }
  Write-Output ("SCHTASKS_CREATE_EXIT=" + $createEc)
  Write-Output ("SCHTASKS_CREATE=" + (($create | Out-String).Trim()))
  if ($createEc -ne 0) { exit 2 }
  Write-Output "CC_KEEPALIVE_SCHEDULE_INSTALLED=YES"
  Write-Output "CC_KEEPALIVE_HIDDEN=YES"
  Write-Output "CC_KEEPALIVE_TRIGGER=MINUTE"
  Write-Output "CC_KEEPALIVE_RESTART_IF_DOWN=60S"
  exit 0
}

if ($Once) {
  Invoke-KeepaliveOnce
  exit 0
}

Write-Output "CC_KEEPALIVE_WATCH=START"
while ($true) {
  try {
    Invoke-KeepaliveOnce
  } catch {
    Write-Output ("CC_KEEPALIVE_LOOP_ERROR=" + $_.Exception.Message)
  }
  Start-Sleep -Seconds 15
}
