# android-phone.ps1: the Windows half of run_android (lib/android-harness.js). Boots (or reuses) the virtual phone, installs an APK,
# starts the app, waits, takes a screenshot and collects the app's error log lines. Writes STATE.json + shot.png into -WorkDir.
# Adapted from scripts/rick-app-test-lab.ps1 (the proven boot/install recipe). Run from WSL as:
#   powershell.exe -NoProfile -ExecutionPolicy Bypass -File \\wsl.localhost\Ubuntu\...\android-phone.ps1 -WorkDir C:\...\x -Apk app.apk -AppId com.x.y
# No output redirection on child processes (a redirected child inherits this script's pipes and the WSL caller then hangs).
param(
  [Parameter(Mandatory = $true)][string]$WorkDir,
  [string]$Apk = "",
  [string]$AppId = "",
  [string]$Avd = "rick-phone",
  [int]$BootTimeoutSec = 240,
  [int]$SettleSec = 6,
  [switch]$StopPhone
)
$ErrorActionPreference = "Continue"
$sdk = "$env:LOCALAPPDATA\Android\Sdk"
$adb = "$sdk\platform-tools\adb.exe"
$emu = "$sdk\emulator\emulator.exe"
# the virtual phones live beside the SDK, not in the default $HOME\.android\avd (same as the App Test Lab)
$env:ANDROID_SDK_ROOT = $sdk
$env:ANDROID_HOME = $sdk
if (-not $env:ANDROID_AVD_HOME) { $env:ANDROID_AVD_HOME = "$env:LOCALAPPDATA\Android\avd" }
$state = @{ startedAt = (Get-Date).ToUniversalTime().ToString("o"); ok = $false; error = ""; serial = ""; android = ""; bootedNow = $false; bootSeconds = 0; installOk = $false; launched = $false; screenshot = ""; crashed = $false; logTail = "" }
function Save-State { $state | ConvertTo-Json -Depth 4 | Set-Content -Path (Join-Path $WorkDir "STATE.json") -Encoding UTF8 }
function Leave([int]$code) { Save-State; exit $code }
New-Item -ItemType Directory -Force -Path $WorkDir | Out-Null
if (-not (Test-Path $adb)) { $state.error = "adb.exe is not installed at $adb"; Leave 2 }
if (-not (Test-Path $emu)) { $state.error = "emulator.exe is not installed at $emu"; Leave 2 }
if (-not (Get-Process adb -ErrorAction SilentlyContinue)) { Start-Process -WindowStyle Hidden -FilePath $adb -ArgumentList "-a", "nodaemon", "server"; Start-Sleep 3 }

function Online-Emulator {
  # "device" in adb devices only means adbd answers; the phone is usable once sys.boot_completed is 1
  $lines = & $adb devices 2>&1 | Where-Object { $_ -match "^emulator-\d+\s+device" }
  if (-not $lines) { return "" }
  $s = (($lines | Select-Object -First 1) -split "\s+")[0]
  $booted = (& $adb -s $s shell getprop sys.boot_completed 2>&1 | Out-String).Trim()
  if ($booted -eq "1") { return $s }
  return ""
}
function Any-Emulator {
  $lines = & $adb devices 2>&1 | Where-Object { $_ -match "^emulator-\d+\s+" }
  if ($lines) { return (($lines | Select-Object -First 1) -split "\s+")[0] }
  return ""
}
if ($StopPhone) {
  $s = Any-Emulator
  if ($s) { & $adb -s $s emu kill 2>&1 | Out-Null; $state.ok = $true; $state.error = "phone stopped" } else { $state.ok = $true; $state.error = "no phone was running" }
  Leave 0
}
$serial = Online-Emulator
if (-not $serial) {
  $state.bootedNow = $true
  # a phone that is still booting from an earlier call is waited for, not started twice
  if (-not (Any-Emulator)) { Start-Process -WindowStyle Hidden -FilePath $emu -ArgumentList "-avd", $Avd, "-no-window", "-no-audio", "-no-boot-anim", "-gpu", "swiftshader_indirect", "-accel", "on", "-no-metrics" }
  $t0 = Get-Date
  while (((Get-Date) - $t0).TotalSeconds -lt $BootTimeoutSec) {
    Start-Sleep 5
    $serial = Online-Emulator
    if ($serial) { break }
  }
  $state.bootSeconds = [int](((Get-Date) - $t0).TotalSeconds)
  if (-not $serial) {
    $accel = (& $emu -accel-check 2>&1 | Out-String).Trim()
    $state.error = "the virtual phone did not boot within $BootTimeoutSec s (accel check: " + $accel.Substring(0, [Math]::Min(160, $accel.Length)) + ")"
    Leave 3
  }
}
$state.serial = $serial
$state.android = (& $adb -s $serial shell getprop ro.build.version.release 2>&1 | Out-String).Trim()
& $adb -s $serial shell settings put global window_animation_scale 0 2>&1 | Out-Null
& $adb -s $serial shell settings put global transition_animation_scale 0 2>&1 | Out-Null
& $adb -s $serial shell settings put global animator_duration_scale 0 2>&1 | Out-Null
Save-State

if ($Apk) {
  if (-not (Test-Path $Apk)) { $state.error = "APK not found: $Apk"; Leave 4 }
  # through cmd so stderr arrives as plain text (PowerShell would wrap it in error records and hide the INSTALL_FAILED code)
  $install = (cmd.exe /c "`"$adb`" -s $serial install -r -t `"$Apk`" 2>&1" | Out-String)
  if ($install -match "INSTALL_FAILED_UPDATE_INCOMPATIBLE" -and $AppId) {
    # an older copy signed with another debug key (a previous build on another PC, or the Test Lab): remove it and install again
    & $adb -s $serial uninstall $AppId 2>&1 | Out-Null
    $install = (cmd.exe /c "`"$adb`" -s $serial install -r -t `"$Apk`" 2>&1" | Out-String)
    $state.reinstalled = $true
  }
  $state.installOk = $install -match "Success"
  if (-not $state.installOk) { $t = ($install -replace "\s+", " ").Trim(); $state.error = "install failed: " + $t.Substring(0, [Math]::Min(400, $t.Length)); Leave 4 }
  & $adb -s $serial logcat -c 2>&1 | Out-Null
  if ($AppId) {
    & $adb -s $serial shell am force-stop $AppId 2>&1 | Out-Null
    $launch = (& $adb -s $serial shell monkey -p $AppId -c android.intent.category.LAUNCHER 1 2>&1 | Out-String)
    $state.launched = $launch -match "Events injected: 1"
    if (-not $state.launched) { $state.error = "the app did not start: " + $launch.Trim().Substring(0, [Math]::Min(300, $launch.Trim().Length)) }
  }
  Start-Sleep $SettleSec
}
# the picture: exec-out writes raw PNG bytes; redirect to a file through cmd so nothing re-encodes it
$shot = Join-Path $WorkDir "shot.png"
& cmd.exe /c "`"$adb`" -s $serial exec-out screencap -p > `"$shot`"" 2>&1 | Out-Null
if ((Test-Path $shot) -and ((Get-Item $shot).Length -gt 1000)) { $state.screenshot = $shot }
if ($AppId) {
  $log = (& $adb -s $serial logcat -d -v brief "*:E" 2>&1 | Out-String)
  $mine = ($log -split "`r?`n" | Where-Object { $_ -match [regex]::Escape($AppId) -or $_ -match "AndroidRuntime|FATAL EXCEPTION" } | Select-Object -Last 40) -join "`n"
  $state.logTail = $mine
  $state.crashed = ($log -match "FATAL EXCEPTION") -and ($log -match [regex]::Escape($AppId))
  $running = (& $adb -s $serial shell pidof $AppId 2>&1 | Out-String).Trim()
  $state.stillRunning = ($running -match "^\d+")
}
$state.ok = ($state.screenshot -ne "") -and (-not $Apk -or $state.installOk)
Leave 0
