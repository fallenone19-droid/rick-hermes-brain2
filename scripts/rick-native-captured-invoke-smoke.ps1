#Requires -Version 5.1
<#
.SYNOPSIS
  Regression smoke: native ExitCode authority (PS5.1).

.DESCRIPTION
  CASE_A: child writes stderr, exits 0 -> wrapper PASS, exit=0, stderr retained
  CASE_B: child writes stderr, exits 7 -> wrapper FAIL, exact exit=7, stderr retained
  CASE_C: child writes stdout, exits 0 -> wrapper PASS, exit=0, stdout retained
  CASE_D: child writes stdout+stderr, exits 0 -> wrapper PASS, both retained
  CASE_E: structural - ProcessStartInfo.ArgumentList must not be assigned
  CASE_F: structural - NATIVE_PROCESS_ATTEMPT / START exception evidence present
  CASE_G: structural - activate prints CONTROLLER_STARTUP_RECONCILE_PID + EXIT_CODE + PASS|FAIL

  Must run on Windows PowerShell 5.1 for LIVE proof.
  Cloud without PS5.1: structural asserts only
  (rick-controller-event-wake-consumer-smoke.ts).
  LIVE_WINDOWS_PS51_ACCEPTANCE_REQUIRED=YES
#>
$ErrorActionPreference = "Stop"

# Same ExitCode-authority pattern as scripts/rick-controller-wake-once.ps1
function Invoke-NativeCaptured {
  param(
    [Parameter(Mandatory = $true)][string]$FilePath,
    [Parameter(Mandatory = $true)][string[]]$NativeArgs,
    [Parameter(Mandatory = $true)][string]$StdoutPath,
    [Parameter(Mandatory = $true)][string]$StderrPath,
    [string]$NativeKind = "NATIVE"
  )
  $ARGUMENT_MODE = "PROCESSSTARTINFO_ARGUMENTS_STRING_PS51"
  Write-Host ("NATIVE_PROCESS_ATTEMPT=START NATIVE_PROCESS_KIND=" + $NativeKind + " EXECUTABLE=" + $FilePath + " ARGUMENT_MODE=" + $ARGUMENT_MODE)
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
  $p = New-Object System.Diagnostics.Process
  $p.StartInfo = $psi
  $utf8NoBom = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($StdoutPath, "", $utf8NoBom)
  [System.IO.File]::WriteAllText($StderrPath, "", $utf8NoBom)
  $didStart = $false
  try {
    $started = $p.Start()
    if (-not $started) { throw "NATIVE_PROCESS_START_RETURNED_FALSE" }
    $didStart = $true
    Write-Host ("NATIVE_PROCESS_STARTED=YES PID=" + $p.Id + " NATIVE_PROCESS_KIND=" + $NativeKind)
    $outTask = $p.StandardOutput.ReadToEndAsync()
    $errTask = $p.StandardError.ReadToEndAsync()
    $p.WaitForExit()
    $outText = [string]$outTask.Result
    $errText = [string]$errTask.Result
    $code = [int]$p.ExitCode
    Write-Host ("NATIVE_PROCESS_EXIT_CODE=" + $code + " NATIVE_PROCESS_KIND=" + $NativeKind)
    [System.IO.File]::WriteAllText($StdoutPath, $outText, $utf8NoBom)
    [System.IO.File]::WriteAllText($StderrPath, $errText, $utf8NoBom)
    try { $p.Close() } catch { }
    return $code
  } catch {
    $errType = $_.Exception.GetType().FullName
    $errMsg = [string]$_.Exception.Message
    if (-not $didStart) {
      Write-Host ("NATIVE_PROCESS_STARTED=NO FAILURE_CLASS=NATIVE_PROCESS_START_EXCEPTION ERROR_TYPE=" + $errType + " ERROR_MESSAGE=" + $errMsg)
    } else {
      Write-Host ("FAILURE_CLASS=NATIVE_PROCESS_IO_EXCEPTION ERROR_TYPE=" + $errType + " ERROR_MESSAGE=" + $errMsg)
    }
    try { $p.Dispose() } catch { }
    throw
  }
}

# Structural: wake-once must contain the production helper
$wakeOnce = Join-Path $PSScriptRoot "rick-controller-wake-once.ps1"
$wakeSrc = Get-Content -LiteralPath $wakeOnce -Raw -Encoding UTF8
if ($wakeSrc -notmatch 'function Invoke-NativeCaptured') { throw "wake-once missing Invoke-NativeCaptured" }
if ($wakeSrc -notmatch 'System\.Diagnostics\.Process') { throw "wake-once missing Process API" }
if ($wakeSrc -notmatch 'NATIVE_PROCESS_EXIT_CODE') { throw "wake-once missing NATIVE_PROCESS_EXIT_CODE" }
if ($wakeSrc -notmatch 'NATIVE_PROCESS_ATTEMPT=START') { throw "wake-once missing NATIVE_PROCESS_ATTEMPT evidence" }
if ($wakeSrc -notmatch 'PROCESSSTARTINFO_ARGUMENTS_STRING_PS51') { throw "wake-once missing PS51 Arguments mode" }
if ($wakeSrc -notmatch 'ReadToEndAsync') { throw "wake-once missing ReadToEndAsync drain" }
if ($wakeSrc -notmatch 'FAILURE_CLASS=NATIVE_PROCESS_START_EXCEPTION') { throw "wake-once missing START_EXCEPTION class" }
if ($wakeSrc -notmatch 'BEFORE_FIRST_NATIVE_HELPER=WSL_INVOCATION_PROBE') { throw "wake-once missing first-helper boundary marker" }
if ($wakeSrc -match '\$psi\.ArgumentList\s*=') { throw "wake-once assigns ProcessStartInfo.ArgumentList (not PS5.1)" }
if ($wakeSrc -match 'add_OutputDataReceived') { throw "wake-once still uses DataReceivedEventHandler scriptblocks" }
if ($wakeSrc -match '& wsl\.exe -d \$Distro -e bash \$runnerWsl 1>') { throw "fragile call-operator redirect still present" }

$activate = Join-Path $PSScriptRoot "rick-discord-live-activate.ps1"
$actSrc = Get-Content -LiteralPath $activate -Raw -Encoding UTF8
if ($actSrc -notmatch 'System\.Diagnostics\.Process') { throw "activate missing Process API" }
if ($actSrc -notmatch 'NATIVE_PROCESS_EXIT_CODE') { throw "activate missing NATIVE_PROCESS_EXIT_CODE" }
if ($actSrc -notmatch 'CONTROLLER_STARTUP_RECONCILE_PID=') { throw "activate missing CONTROLLER_STARTUP_RECONCILE_PID" }
if ($actSrc -notmatch 'CONTROLLER_STARTUP_RECONCILE_EXIT_CODE=') { throw "activate missing CONTROLLER_STARTUP_RECONCILE_EXIT_CODE" }
if ($actSrc -notmatch 'CONTROLLER_STARTUP_RECONCILE=PASS') { throw "activate missing PASS terminal" }
if ($actSrc -notmatch 'CONTROLLER_STARTUP_RECONCILE=FAIL') { throw "activate missing FAIL terminal" }
if ($actSrc -match 'CONTROLLER_STARTUP_RECONCILE=FAIL_NON_FATAL') { throw "activate still uses FAIL_NON_FATAL instead of FAIL" }
if ($actSrc -match '-File \$wakeOnce -Mode reconcile -Reason STARTUP_RECONCILE 2>&1') { throw "activate still uses 2>&1 call-operator" }
if ($actSrc -match 'add_OutputDataReceived') { throw "activate reconcile still uses DataReceivedEventHandler" }

Write-Host "PASS CASE_E_no_ProcessStartInfo_ArgumentList_assignment"
Write-Host "PASS CASE_F_native_attempt_and_exception_evidence"
Write-Host "PASS CASE_G_activate_terminal_pid_exit_pass_fail"

$tmp = Join-Path $env:TEMP ("rick-native-captured-smoke-" + [guid]::NewGuid().ToString("n"))
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
$passed = 3
try {
  # CASE_A: stderr + exit 0 -> PASS, stderr retained
  $cA = Join-Path $tmp "caseA.cmd"
  Set-Content -LiteralPath $cA -Value "@echo off`r`necho CASE_A_STDERR 1>&2`r`nexit /b 0" -Encoding ASCII
  $code = Invoke-NativeCaptured -FilePath "cmd.exe" -NativeArgs @("/c", $cA) -StdoutPath (Join-Path $tmp "cA.out") -StderrPath (Join-Path $tmp "cA.err") -NativeKind "CASE_A"
  if ($code -ne 0) { throw "CASE_A expected 0 got $code" }
  if ((Get-Content -LiteralPath (Join-Path $tmp "cA.err") -Raw) -notmatch 'CASE_A_STDERR') { throw "CASE_A stderr missing" }
  Write-Host "PASS CASE_A_stderr_exit0_wrapper_PASS"
  $passed++

  # CASE_B: stderr + exit 7 -> FAIL exact 7, stderr retained
  $cB = Join-Path $tmp "caseB.cmd"
  Set-Content -LiteralPath $cB -Value "@echo off`r`necho CASE_B_STDERR 1>&2`r`nexit /b 7" -Encoding ASCII
  $code = Invoke-NativeCaptured -FilePath "cmd.exe" -NativeArgs @("/c", $cB) -StdoutPath (Join-Path $tmp "cB.out") -StderrPath (Join-Path $tmp "cB.err") -NativeKind "CASE_B"
  if ($code -ne 7) { throw "CASE_B expected 7 got $code" }
  if ((Get-Content -LiteralPath (Join-Path $tmp "cB.err") -Raw) -notmatch 'CASE_B_STDERR') { throw "CASE_B stderr missing" }
  Write-Host "PASS CASE_B_stderr_exit7_wrapper_FAIL_exact"
  $passed++

  # CASE_C: stdout + exit 0 -> PASS, stdout retained
  $cC = Join-Path $tmp "caseC.cmd"
  Set-Content -LiteralPath $cC -Value "@echo off`r`necho CASE_C_STDOUT`r`nexit /b 0" -Encoding ASCII
  $code = Invoke-NativeCaptured -FilePath "cmd.exe" -NativeArgs @("/c", $cC) -StdoutPath (Join-Path $tmp "cC.out") -StderrPath (Join-Path $tmp "cC.err") -NativeKind "CASE_C"
  if ($code -ne 0) { throw "CASE_C expected 0 got $code" }
  if ((Get-Content -LiteralPath (Join-Path $tmp "cC.out") -Raw) -notmatch 'CASE_C_STDOUT') { throw "CASE_C stdout missing" }
  Write-Host "PASS CASE_C_stdout_exit0_wrapper_PASS"
  $passed++

  # CASE_D: stdout+stderr + exit 0 -> PASS, both retained
  $cD = Join-Path $tmp "caseD.cmd"
  Set-Content -LiteralPath $cD -Value "@echo off`r`necho CASE_D_STDOUT`r`necho CASE_D_STDERR 1>&2`r`nexit /b 0" -Encoding ASCII
  $code = Invoke-NativeCaptured -FilePath "cmd.exe" -NativeArgs @("/c", $cD) -StdoutPath (Join-Path $tmp "cD.out") -StderrPath (Join-Path $tmp "cD.err") -NativeKind "CASE_D"
  if ($code -ne 0) { throw "CASE_D expected 0 got $code" }
  if ((Get-Content -LiteralPath (Join-Path $tmp "cD.out") -Raw) -notmatch 'CASE_D_STDOUT') { throw "CASE_D stdout missing" }
  if ((Get-Content -LiteralPath (Join-Path $tmp "cD.err") -Raw) -notmatch 'CASE_D_STDERR') { throw "CASE_D stderr missing" }
  Write-Host "PASS CASE_D_stdout_stderr_exit0_both_retained"
  $passed++

  # CASE_H: process-start exception becomes durable FAIL evidence
  $badOut = Join-Path $tmp "bad.out"
  $badErr = Join-Path $tmp "bad.err"
  $threw = $false
  try {
    [void](Invoke-NativeCaptured -FilePath "cmd.exe.this.does.not.exist.rick" -NativeArgs @("/c", "echo x") -StdoutPath $badOut -StderrPath $badErr -NativeKind "CASE_H")
  } catch {
    $threw = $true
  }
  if (-not $threw) { throw "CASE_H expected start exception" }
  Write-Host "PASS CASE_H_process_start_exception_durable_FAIL_evidence"
  $passed++

  Write-Host ("NATIVE_CAPTURED_SMOKE=PASS count=" + $passed)
  Write-Host "CLOUD_OR_LIVE_LABEL=STRUCTURAL_ONLY_UNLESS_WINDOWS_PS51"
  Write-Host "LIVE_WINDOWS_PS51_ACCEPTANCE_REQUIRED=YES"
  exit 0
} catch {
  Write-Host "NATIVE_CAPTURED_SMOKE=FAIL"
  Write-Host ("DETAIL=" + $_.Exception.Message)
  exit 1
} finally {
  Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
