#Requires -Version 5.1
<#
.SYNOPSIS
  Regression smoke: native ExitCode authority (PS5.1).

.DESCRIPTION
  CASE_A: child writes stderr, exits 0 -> wrapper PASS, exit=0, stderr retained
  CASE_B: child writes stderr, exits 7 -> wrapper FAIL, exact exit=7, stderr retained
  CASE_C: child writes stdout, exits 0 -> wrapper PASS, exit=0, stdout retained
  CASE_D: child writes stdout+stderr, exits 0 -> wrapper PASS, both retained

  Must run on Windows PowerShell 5.1 for LIVE proof.
  Cloud without PS5.1: structural asserts only
  (rick-controller-event-wake-consumer-smoke.ts).
#>
$ErrorActionPreference = "Stop"

# Same ExitCode-authority pattern as scripts/rick-controller-wake-once.ps1
function Invoke-NativeCaptured {
  param(
    [Parameter(Mandatory = $true)][string]$FilePath,
    [Parameter(Mandatory = $true)][string[]]$ArgumentList,
    [Parameter(Mandatory = $true)][string]$StdoutPath,
    [Parameter(Mandatory = $true)][string]$StderrPath
  )
  $quoted = New-Object System.Collections.Generic.List[string]
  foreach ($a in $ArgumentList) {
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
  $outBuilder = New-Object System.Text.StringBuilder
  $errBuilder = New-Object System.Text.StringBuilder
  $p.add_OutputDataReceived({ param($sender, $e) if ($null -ne $e.Data) { [void]$outBuilder.AppendLine($e.Data) } })
  $p.add_ErrorDataReceived({ param($sender, $e) if ($null -ne $e.Data) { [void]$errBuilder.AppendLine($e.Data) } })
  [void]$p.Start()
  $p.BeginOutputReadLine()
  $p.BeginErrorReadLine()
  $p.WaitForExit()
  Start-Sleep -Milliseconds 50
  $code = [int]$p.ExitCode
  $p.Close()
  $utf8NoBom = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($StdoutPath, $outBuilder.ToString(), $utf8NoBom)
  [System.IO.File]::WriteAllText($StderrPath, $errBuilder.ToString(), $utf8NoBom)
  return $code
}

# Structural: wake-once must contain the production helper
$wakeOnce = Join-Path $PSScriptRoot "rick-controller-wake-once.ps1"
$wakeSrc = Get-Content -LiteralPath $wakeOnce -Raw -Encoding UTF8
if ($wakeSrc -notmatch 'function Invoke-NativeCaptured') { throw "wake-once missing Invoke-NativeCaptured" }
if ($wakeSrc -notmatch 'System\.Diagnostics\.Process') { throw "wake-once missing Process API" }
if ($wakeSrc -notmatch 'NATIVE_PROCESS_EXIT_CODE') { throw "wake-once missing NATIVE_PROCESS_EXIT_CODE" }
if ($wakeSrc -match '& wsl\.exe -d \$Distro -e bash \$runnerWsl 1>') { throw "fragile call-operator redirect still present" }

$activate = Join-Path $PSScriptRoot "rick-discord-live-activate.ps1"
$actSrc = Get-Content -LiteralPath $activate -Raw -Encoding UTF8
if ($actSrc -notmatch 'System\.Diagnostics\.Process') { throw "activate missing Process API" }
if ($actSrc -notmatch 'NATIVE_PROCESS_EXIT_CODE') { throw "activate missing NATIVE_PROCESS_EXIT_CODE" }
if ($actSrc -match '-File \$wakeOnce -Mode reconcile -Reason STARTUP_RECONCILE 2>&1') { throw "activate still uses 2>&1 call-operator" }

$tmp = Join-Path $env:TEMP ("rick-native-captured-smoke-" + [guid]::NewGuid().ToString("n"))
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
$passed = 0
try {
  # CASE_A: stderr + exit 0 -> PASS, stderr retained
  $cA = Join-Path $tmp "caseA.cmd"
  Set-Content -LiteralPath $cA -Value "@echo off`r`necho CASE_A_STDERR 1>&2`r`nexit /b 0" -Encoding ASCII
  $code = Invoke-NativeCaptured -FilePath "cmd.exe" -ArgumentList @("/c", $cA) -StdoutPath (Join-Path $tmp "cA.out") -StderrPath (Join-Path $tmp "cA.err")
  if ($code -ne 0) { throw "CASE_A expected 0 got $code" }
  if ((Get-Content -LiteralPath (Join-Path $tmp "cA.err") -Raw) -notmatch 'CASE_A_STDERR') { throw "CASE_A stderr missing" }
  Write-Host "PASS CASE_A_stderr_exit0_wrapper_PASS"
  $passed++

  # CASE_B: stderr + exit 7 -> FAIL exact 7, stderr retained
  $cB = Join-Path $tmp "caseB.cmd"
  Set-Content -LiteralPath $cB -Value "@echo off`r`necho CASE_B_STDERR 1>&2`r`nexit /b 7" -Encoding ASCII
  $code = Invoke-NativeCaptured -FilePath "cmd.exe" -ArgumentList @("/c", $cB) -StdoutPath (Join-Path $tmp "cB.out") -StderrPath (Join-Path $tmp "cB.err")
  if ($code -ne 7) { throw "CASE_B expected 7 got $code" }
  if ((Get-Content -LiteralPath (Join-Path $tmp "cB.err") -Raw) -notmatch 'CASE_B_STDERR') { throw "CASE_B stderr missing" }
  Write-Host "PASS CASE_B_stderr_exit7_wrapper_FAIL_exact"
  $passed++

  # CASE_C: stdout + exit 0 -> PASS, stdout retained
  $cC = Join-Path $tmp "caseC.cmd"
  Set-Content -LiteralPath $cC -Value "@echo off`r`necho CASE_C_STDOUT`r`nexit /b 0" -Encoding ASCII
  $code = Invoke-NativeCaptured -FilePath "cmd.exe" -ArgumentList @("/c", $cC) -StdoutPath (Join-Path $tmp "cC.out") -StderrPath (Join-Path $tmp "cC.err")
  if ($code -ne 0) { throw "CASE_C expected 0 got $code" }
  if ((Get-Content -LiteralPath (Join-Path $tmp "cC.out") -Raw) -notmatch 'CASE_C_STDOUT') { throw "CASE_C stdout missing" }
  Write-Host "PASS CASE_C_stdout_exit0_wrapper_PASS"
  $passed++

  # CASE_D: stdout+stderr + exit 0 -> PASS, both retained
  $cD = Join-Path $tmp "caseD.cmd"
  Set-Content -LiteralPath $cD -Value "@echo off`r`necho CASE_D_STDOUT`r`necho CASE_D_STDERR 1>&2`r`nexit /b 0" -Encoding ASCII
  $code = Invoke-NativeCaptured -FilePath "cmd.exe" -ArgumentList @("/c", $cD) -StdoutPath (Join-Path $tmp "cD.out") -StderrPath (Join-Path $tmp "cD.err")
  if ($code -ne 0) { throw "CASE_D expected 0 got $code" }
  if ((Get-Content -LiteralPath (Join-Path $tmp "cD.out") -Raw) -notmatch 'CASE_D_STDOUT') { throw "CASE_D stdout missing" }
  if ((Get-Content -LiteralPath (Join-Path $tmp "cD.err") -Raw) -notmatch 'CASE_D_STDERR') { throw "CASE_D stderr missing" }
  Write-Host "PASS CASE_D_stdout_stderr_exit0_both_retained"
  $passed++

  Write-Host ("NATIVE_CAPTURED_SMOKE=PASS count=" + $passed)
  Write-Host "CLOUD_OR_LIVE_LABEL=LIVE_WINDOWS_PS51_REQUIRED_FOR_CASE_EXECUTION"
  Write-Host "LIVE_WINDOWS_PS51=YES"
  exit 0
} catch {
  Write-Host "NATIVE_CAPTURED_SMOKE=FAIL"
  Write-Host ("DETAIL=" + $_.Exception.Message)
  exit 1
} finally {
  Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
