# Windows half of the Rick App Test Lab: boots (or reuses) the virtual phone with hardware acceleration, installs the APK the runner
# put in the run folder, runs the Maestro flows in two phases (the stand-in PC up, then the stand-in PC dropping every connection)
# and saves the reports, the pictures and the phone's crash and error logs next to it. Started by scripts/rick-app-test-lab.mts
# (WSL); can be run by hand: powershell -ExecutionPolicy Bypass -File scripts\rick-app-test-lab.ps1 -RunDir <folder>
# The run folder must hold app.apk, flows\ and flows-pc-down\ (Maestro YAML). Tools: %LOCALAPPDATA%\Android (Sdk, jdk-17, maestro, avd).
param(
  [Parameter(Mandatory = $true)][string]$RunDir,
  [string]$Avd = "rick-phone",
  [int]$BootTimeoutSec = 300,
  [int]$Port = 8799,
  [switch]$KeepPhone
)
$ErrorActionPreference = "Continue"
$base = if ($env:RICK_ANDROID_WIN_ROOT) { $env:RICK_ANDROID_WIN_ROOT } else { "$env:LOCALAPPDATA\Android" }
$sdk = "$base\Sdk"
$env:JAVA_HOME = "$base\jdk-17"
$env:ANDROID_SDK_ROOT = $sdk; $env:ANDROID_HOME = $sdk; $env:ANDROID_AVD_HOME = "$base\avd"
$env:Path = "$env:JAVA_HOME\bin;$sdk\platform-tools;$sdk\emulator;" + $env:Path
$adb = "$sdk\platform-tools\adb.exe"
$maestro = "$base\maestro\bin\maestro.bat"
$state = @{ startedAt = (Get-Date).ToUniversalTime().ToString("o"); avd = $Avd; bootedByLab = $false; bootSeconds = 0; serial = ""; accel = ""; android = ""; maestroExit = -1; maestroExitPcDown = -1; installOk = $false; error = "" }
function Save-State { $state | ConvertTo-Json -Depth 4 | Set-Content -Encoding UTF8 (Join-Path $RunDir "windows-run.json") }
function Lab-Mode([int]$down) {
  # The stand-in PC (in WSL) is reachable from Windows at localhost; the phone reaches the same server through adb reverse.
  try { Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:$Port/lab/mode?down=$down" -TimeoutSec 10 | Out-Null; return $true } catch { return $false }
}
Set-Location $RunDir
if (-not (Test-Path (Join-Path $RunDir "app.apk"))) { $state.error = "app.apk is missing from the run folder"; Save-State; exit 2 }
if (-not (Test-Path $adb)) { $state.error = "adb.exe is not installed at $adb"; Save-State; exit 2 }
if (-not (Test-Path $maestro)) { $state.error = "Maestro is not installed at $maestro"; Save-State; exit 2 }

# The adb server is started detached (adb's own start-server would inherit this script's pipes and keep the WSL caller waiting); -a also lets WSL use it later.
if (-not (Get-Process adb -ErrorAction SilentlyContinue)) { Start-Process -WindowStyle Hidden -FilePath $adb -ArgumentList "-a", "nodaemon", "server"; Start-Sleep 3 }
# The virtual phone is closed on EVERY way out of this script once it is online (Michael, 2026-10-22): it uses about 2 GB
# of memory while idle, and the next run boots it from its snapshot in a few seconds. -KeepPhone leaves it up.
function Phones-Left {
  # Every emulator adb knows in ANY state (device, offline, booting), plus any emulator process still alive.
  $entries = @(& $adb devices 2>&1 | Where-Object { $_ -match "^emulator-\d+\s" })
  $procs = @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Name -match "^qemu-system|^emulator$" })
  return ($entries.Count + $procs.Count)
}
function Close-Phone {
  $state.phoneClosed = $false
  if ($KeepPhone) { $state.phoneKept = $true; return }
  foreach ($line in @(& $adb devices 2>&1 | Where-Object { $_ -match "^emulator-\d+\s" })) {
    $s = ($line -split "\s+")[0]
    & $adb -s $s emu kill 2>&1 | Out-Null
  }
  $t1 = Get-Date
  while (((Get-Date) - $t1).TotalSeconds -lt 60) {
    if ((Phones-Left) -eq 0) { $state.phoneClosed = $true; return }
    Start-Sleep 2
  }
  # A phone that did not answer the close command (stuck offline or still booting) is ended by process; recorded only when nothing is left.
  Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Name -match "^qemu-system|^emulator$" } | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep 3
  $state.phoneClosed = ((Phones-Left) -eq 0)
}
function Leave([int]$code) { Close-Phone; $state.finishedAt = (Get-Date).ToUniversalTime().ToString("o"); Save-State; exit $code }

function Online-Emulator {
  $lines = & $adb devices 2>&1 | Where-Object { $_ -match "^emulator-\d+\s+device" }
  if ($lines) { return (($lines | Select-Object -First 1) -split "\s+")[0] }
  return ""
}
# The acceleration check is recorded on every run (the Health page says "fast mode" only from this line, never from a guess).
$accel = (& "$sdk\emulator\emulator.exe" -accel-check 2>&1 | Select-String "installed and usable|not" | Select-Object -First 1)
$state.accel = "$accel".Trim()
$serial = Online-Emulator
if (-not $serial) {
  $state.bootedByLab = $true
  # No output redirection on purpose: a redirected child inherits this script's pipes, and when the script is run from WSL the
  # caller then waits for the emulator itself to exit. Started this way (ShellExecute) the emulator inherits nothing and outlives the script.
  Start-Process -WindowStyle Hidden -FilePath "$sdk\emulator\emulator.exe" -ArgumentList "-avd", $Avd, "-no-window", "-no-audio", "-no-boot-anim", "-gpu", "swiftshader_indirect", "-accel", "on"
  $t0 = Get-Date
  while (((Get-Date) - $t0).TotalSeconds -lt $BootTimeoutSec) {
    Start-Sleep 5
    $serial = Online-Emulator
    if ($serial) {
      $booted = (& $adb -s $serial shell getprop sys.boot_completed 2>&1 | Out-String).Trim()
      if ($booted -eq "1") { break }
      $serial = ""
    }
  }
  $state.bootSeconds = [int](((Get-Date) - $t0).TotalSeconds)
  if (-not $serial) { $state.error = "the virtual phone did not boot within $BootTimeoutSec s"; Leave 3 }
}
$state.serial = $serial
$state.android = (& $adb -s $serial shell getprop ro.build.version.release 2>&1 | Out-String).Trim()
Save-State

# The phone's own localhost:$Port becomes the PC's localhost:$Port, where the stand-in Command Center listens.
& $adb -s $serial reverse "tcp:$Port" "tcp:$Port" 2>&1 | Out-Null
& $adb -s $serial shell settings put global window_animation_scale 0 2>&1 | Out-Null
& $adb -s $serial shell settings put global transition_animation_scale 0 2>&1 | Out-Null
& $adb -s $serial shell settings put global animator_duration_scale 0 2>&1 | Out-Null
$install = (& $adb -s $serial install -r -t (Join-Path $RunDir "app.apk") 2>&1 | Out-String)
$state.installOk = $install -match "Success"
if (-not $state.installOk) { $state.error = "install failed: " + $install.Trim(); Leave 4 }
& $adb -s $serial logcat -c 2>&1 | Out-Null
if (-not (Lab-Mode 0)) { $state.error = "the stand-in PC did not answer at localhost:$Port before the flows"; Leave 5 }

$debugOut = Join-Path $RunDir "maestro-debug"
& $maestro --device $serial test --format junit --output (Join-Path $RunDir "report.xml") --debug-output $debugOut --flatten-debug-output (Join-Path $RunDir "flows") 2>&1 | Tee-Object -FilePath (Join-Path $RunDir "maestro.log") | Out-Null
$state.maestroExit = $LASTEXITCODE

# Phase 2: the stand-in PC drops every connection, so the app must show its "PC is off" state and stay alive.
if (Test-Path (Join-Path $RunDir "flows-pc-down")) {
  Lab-Mode 1 | Out-Null
  & $maestro --device $serial test --format junit --output (Join-Path $RunDir "report-pc-down.xml") --debug-output $debugOut --flatten-debug-output (Join-Path $RunDir "flows-pc-down") 2>&1 | Tee-Object -FilePath (Join-Path $RunDir "maestro-pc-down.log") | Out-Null
  $state.maestroExitPcDown = $LASTEXITCODE
  Lab-Mode 0 | Out-Null
}

& $adb -s $serial logcat -d -b crash 2>&1 | Set-Content -Encoding UTF8 (Join-Path $RunDir "logcat-crash.txt")
& $adb -s $serial logcat -d -b main,system -v time "*:E" 2>&1 | Set-Content -Encoding UTF8 (Join-Path $RunDir "logcat-errors.txt")
& $adb -s $serial shell am force-stop com.michaelhall.rick 2>&1 | Out-Null
& $adb -s $serial reverse --remove "tcp:$Port" 2>&1 | Out-Null
Leave 0
