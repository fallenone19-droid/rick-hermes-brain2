#Requires -Version 5.1
<#
.SYNOPSIS
  Regression smoke: native ExitCode authority (PS5.1).

.DESCRIPTION
  CASE 1: child writes stderr + exit 0 -> wrapper PASS
  CASE 2: child writes stderr + exit nonzero -> wrapper FAIL with exact exit
  CASE 3: child writes stdout + exit 0 -> wrapper PASS

  Must run on Windows PowerShell 5.1. Cloud without PS5.1: structural
  asserts live in rick-controller-event-wake-consumer-smoke.ts instead.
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

$tmp = Join-Path $env:TEMP ("rick-native-captured-smoke-" + [guid]::NewGuid().ToString("n"))
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
$passed = 0
try {
  # CASE 1
  $c1 = Join-Path $tmp "case1.cmd"
  Set-Content -LiteralPath $c1 -Value "@echo off`r`necho CASE1_STDERR 1>&2`r`nexit /b 0" -Encoding ASCII
  $code = Invoke-NativeCaptured -FilePath "cmd.exe" -ArgumentList @("/c", $c1) -StdoutPath (Join-Path $tmp "c1.out") -StderrPath (Join-Path $tmp "c1.err")
  if ($code -ne 0) { throw "CASE1 expected 0 got $code" }
  if ((Get-Content -LiteralPath (Join-Path $tmp "c1.err") -Raw) -notmatch 'CASE1_STDERR') { throw "CASE1 stderr missing" }
  Write-Host "PASS CASE1_stderr_exit0_wrapper_PASS"
  $passed++

  # CASE 2
  $c2 = Join-Path $tmp "case2.cmd"
  Set-Content -LiteralPath $c2 -Value "@echo off`r`necho CASE2_STDERR 1>&2`r`nexit /b 7" -Encoding ASCII
  $code = Invoke-NativeCaptured -FilePath "cmd.exe" -ArgumentList @("/c", $c2) -StdoutPath (Join-Path $tmp "c2.out") -StderrPath (Join-Path $tmp "c2.err")
  if ($code -ne 7) { throw "CASE2 expected 7 got $code" }
  if ((Get-Content -LiteralPath (Join-Path $tmp "c2.err") -Raw) -notmatch 'CASE2_STDERR') { throw "CASE2 stderr missing" }
  Write-Host "PASS CASE2_stderr_exit7_wrapper_FAIL_exact"
  $passed++

  # CASE 3
  $c3 = Join-Path $tmp "case3.cmd"
  Set-Content -LiteralPath $c3 -Value "@echo off`r`necho CASE3_STDOUT`r`nexit /b 0" -Encoding ASCII
  $code = Invoke-NativeCaptured -FilePath "cmd.exe" -ArgumentList @("/c", $c3) -StdoutPath (Join-Path $tmp "c3.out") -StderrPath (Join-Path $tmp "c3.err")
  if ($code -ne 0) { throw "CASE3 expected 0 got $code" }
  if ((Get-Content -LiteralPath (Join-Path $tmp "c3.out") -Raw) -notmatch 'CASE3_STDOUT') { throw "CASE3 stdout missing" }
  Write-Host "PASS CASE3_stdout_exit0_wrapper_PASS"
  $passed++

  Write-Host ("NATIVE_CAPTURED_SMOKE=PASS count=" + $passed)
  Write-Host "LIVE_WINDOWS_PS51=YES"
  exit 0
} catch {
  Write-Host "NATIVE_CAPTURED_SMOKE=FAIL"
  Write-Host ("DETAIL=" + $_.Exception.Message)
  exit 1
} finally {
  Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
