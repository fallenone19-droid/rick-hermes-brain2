# Windows half of the Rick App Test Lab: boots (or reuses) the virtual phone with hardware acceleration, installs the APK the runner
# put in the run folder, runs the Maestro flows and saves the report, the pictures and the crash log next to it. Started by
# scripts/rick-app-test-lab.mts (WSL); can be run by hand: powershell -ExecutionPolicy Bypass -File scripts\rick-app-test-lab.ps1 -RunDir <folder>
# The run folder must hold app.apk and flows\ (Maestro YAML). Tools: %LOCALAPPDATA%\Android (Sdk, jdk-17, maestro, avd).
param(
  [Parameter(Mandatory = $true)][string]$RunDir,
  [string]$Avd = "rick-phone",
  [int]$BootTimeoutSec = 300,
  [int]$Port = 8799
)
$ErrorActionPreference = "Continue"
$base = if ($env:RICK_ANDROID_WIN_ROOT) { $env:RICK_ANDROID_WIN_ROOT } else { "$env:LOCALAPPDATA\Android" }
$sdk = "$base\Sdk"
$env:JAVA_HOME = "$base\jdk-17"
$env:ANDROID_SDK_ROOT = $sdk; $env:ANDROID_HOME = $sdk; $env:ANDROID_AVD_HOME = "$base\avd"
$env:Path = "$env:JAVA_HOME\bin;$sdk\platform-tools;$sdk\emulator;" + $env:Path
$adb = "$sdk\platform-tools\adb.exe"
$maestro = "$base\maestro\bin\maestro.bat"
$state = @{ startedAt = (Get-Date).ToUniversalTime().ToString("o"); avd = $Avd; bootedByLab = $false; bootSeconds = 0; serial = ""; accel = ""; android = ""; maestroExit = -1; installOk = $false; error = "" }
function Save-State { $state | ConvertTo-Json -Depth 4 | Set-Content -Encoding UTF8 (Join-Path $RunDir "windows-run.json") }
Set-Location $RunDir
if (-not (Test-Path (Join-Path $RunDir "app.apk"))) { $state.error = "app.apk is missing from the run folder"; Save-State; exit 2 }
if (-not (Test-Path $adb)) { $state.error = "adb.exe is not installed at $adb"; Save-State; exit 2 }
if (-not (Test-Path $maestro)) { $state.error = "Maestro is not installed at $maestro"; Save-State; exit 2 }

# The adb server is started the same detached way (adb's own start-server would inherit the pipes too); -a also lets WSL use it later.
if (-not (Get-Process adb -ErrorAction SilentlyContinue)) { Start-Process -WindowStyle Hidden -FilePath $adb -ArgumentList "-a", "nodaemon", "server"; Start-Sleep 3 }
function Online-Emulator {
  $lines = & $adb devices 2>&1 | Where-Object { $_ -match "^emulator-\d+\s+device" }
  if ($lines) { return (($lines | Select-Object -First 1) -split "\s+")[0] }
  return ""
}
$serial = Online-Emulator
if (-not $serial) {
  $state.bootedByLab = $true
  $accel = (& "$sdk\emulator\emulator.exe" -accel-check 2>&1 | Select-String "installed and usable|not" | Select-Object -First 1)
  $state.accel = "$accel".Trim()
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
  if (-not $serial) { $state.error = "the virtual phone did not boot within $BootTimeoutSec s"; Save-State; exit 3 }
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
if (-not $state.installOk) { $state.error = "install failed: " + $install.Trim(); Save-State; exit 4 }
& $adb -s $serial logcat -c 2>&1 | Out-Null

$flows = Join-Path $RunDir "flows"
$debugOut = Join-Path $RunDir "maestro-debug"
& $maestro --device $serial test --format junit --output (Join-Path $RunDir "report.xml") --debug-output $debugOut --flatten-debug-output $flows 2>&1 | Tee-Object -FilePath (Join-Path $RunDir "maestro.log") | Out-Null
$state.maestroExit = $LASTEXITCODE

& $adb -s $serial logcat -d -b crash 2>&1 | Set-Content -Encoding UTF8 (Join-Path $RunDir "logcat-crash.txt")
& $adb -s $serial logcat -d -v time "*:E" 2>&1 | Select-Object -Last 400 | Set-Content -Encoding UTF8 (Join-Path $RunDir "logcat-errors.txt")
& $adb -s $serial shell am force-stop com.michaelhall.rick 2>&1 | Out-Null
& $adb -s $serial reverse --remove "tcp:$Port" 2>&1 | Out-Null
$state.finishedAt = (Get-Date).ToUniversalTime().ToString("o")
Save-State
exit 0
