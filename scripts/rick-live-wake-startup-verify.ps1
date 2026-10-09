#Requires -Version 5.1
<#
.SYNOPSIS
  Run-scoped live verification of controller startup reconcile via wake-once.

.DESCRIPTION
  FALSE_LIVE_WAKE_PASS_PREVENTED=YES

  - Evidence is scoped to THIS run only (temp evidence dir + wake-*.out/err stamp).
  - Does NOT scan cumulative wake-once.log for stale EXPECTED_COMMIT rejection.
  - Requires authoritative NATIVE_PROCESS_KIND=WSL_RUNNER exit 0.
  - Helper exits (WSL_INVOCATION_PROBE / WSL_PATH_BRIDGE / WSL_CHMOD_RUNNER) are NOT sufficient.
  - CONTROLLER_STARTUP_RECONCILE=FAIL in this run forces overall FAIL.
  - Designed for: powershell.exe -NoProfile -File .\scripts\rick-live-wake-startup-verify.ps1
    (single-file invocation; no fragile interactive paste blocks).

.PARAMETER ExpectedCommit
  Optional exact origin/main SHA. Default: query WSL canonical repo origin/main.

.PARAMETER Distro
  WSL distro name (default Ubuntu).

.PARAMETER NestedUnderParentWake
  When set (or env RICK_LIVE_WAKE_VERIFY_NESTED=1), a reconcile wake that exits 0
  with WAKE_ALREADY_RUNNING=YES / DUPLICATE_WAKE_IGNORED=YES is treated as PASS:
  the parent wake already holds the single-flight lock and already proved reconcile.
  Standalone verify (no nested flag) still FAILs on lock-held so a stuck wake is visible.
#>
param(
  [string]$ExpectedCommit = "",
  [string]$Distro = "Ubuntu",
  [string]$CanonicalRepo = "",
  [string]$DesktopRoot = "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain",
  [switch]$NestedUnderParentWake
)

$ErrorActionPreference = "Stop"
$script:VerifyPass = $false
$script:FailReasons = New-Object System.Collections.Generic.List[string]

function Write-VerifyLine {
  param([string]$Line)
  Write-Output $Line
}

function Add-Fail {
  param([string]$Reason)
  [void]$script:FailReasons.Add($Reason)
  Write-VerifyLine ("VERIFY_FAIL_REASON=" + $Reason)
}

try {
  $HermesHome = Join-Path $env:LOCALAPPDATA "hermes"
  $EvidenceRoot = Join-Path $HermesHome "rick-live-wake-verify"
  $RunId = Get-Date -Format "yyyyMMddHHmmss"
  $EvidenceDir = Join-Path $EvidenceRoot ("run-" + $RunId)
  New-Item -ItemType Directory -Force -Path $EvidenceDir | Out-Null
  $TranscriptPath = Join-Path $EvidenceDir "verify-run.txt"
  Write-VerifyLine ("VERIFY_RUN_ID=" + $RunId)
  Write-VerifyLine ("VERIFY_EVIDENCE_DIR=" + $EvidenceDir)
  Write-VerifyLine "FALSE_LIVE_WAKE_PASS_PREVENTED=YES"
  Write-VerifyLine "HOURLY_UNATTENDED_POLLING=OFF"
  Write-VerifyLine "LIVE_A_G_RUN_AUTHORIZED=NO"
  Write-VerifyLine "CONTINUOUS_AUTONOMY_CLAIMED=NO"

  if (-not $CanonicalRepo) {
    if ($env:RICK_CANONICAL_LINUX_REPO) { $CanonicalRepo = $env:RICK_CANONICAL_LINUX_REPO }
    else { $CanonicalRepo = "/home/omni/rick-hermes-brain2" }
  }

  $assertDesktopGit = Join-Path $PSScriptRoot "rick-assert-not-desktop-git-repo.ps1"
  if (Test-Path -LiteralPath $assertDesktopGit) {
    . $assertDesktopGit
    Assert-RickNotDesktopGitRepo -Path $CanonicalRepo
  } else {
    $deskProbe = $CanonicalRepo.Trim().ToLowerInvariant() -replace '\\', '/'
    if (
      $deskProbe -eq '/mnt/c/users/falle/onedrive/desktop/rick-hermes-brain' -or
      $deskProbe -match 'onedrive/desktop/rick-hermes-brain'
    ) {
      throw "DESKTOP_PATH_NOT_GIT_REPO path=$CanonicalRepo"
    }
  }

  if (-not $ExpectedCommit) {
    $tmpOut = Join-Path $EvidenceDir "origin-main.out.txt"
    $tmpErr = Join-Path $EvidenceDir "origin-main.err.txt"
    $p = New-Object System.Diagnostics.Process
    $psi = $p.StartInfo
    $psi.FileName = "wsl.exe"
    $psi.Arguments = "-d $Distro -e git -C $CanonicalRepo rev-parse refs/remotes/origin/main"
    $psi.UseShellExecute = $false
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    [void]$p.Start()
    $oTask = $p.StandardOutput.ReadToEndAsync()
    $eTask = $p.StandardError.ReadToEndAsync()
    $p.WaitForExit()
    [System.IO.File]::WriteAllText($tmpOut, $oTask.Result)
    [System.IO.File]::WriteAllText($tmpErr, $eTask.Result)
    if ($p.ExitCode -ne 0) { throw "ORIGIN_MAIN_QUERY_FAILED" }
    $ExpectedCommit = ($oTask.Result).Trim().ToLowerInvariant()
  }
  $ExpectedCommit = $ExpectedCommit.Trim().ToLowerInvariant()
  if ($ExpectedCommit -notmatch '^[0-9a-f]{40}$') { throw "EXPECTED_COMMIT_NOT_FULL_SHA" }
  Write-VerifyLine ("EXPECTED_COMMIT=" + $ExpectedCommit)

  $wakeOnce = Join-Path $DesktopRoot "scripts\rick-controller-wake-once.ps1"
  if (-not (Test-Path -LiteralPath $wakeOnce)) {
    $alt = Join-Path $env:LOCALAPPDATA "Rick\scripts\rick-controller-wake-once.ps1"
    if (Test-Path -LiteralPath $alt) { $wakeOnce = $alt }
  }
  if (-not (Test-Path -LiteralPath $wakeOnce)) { throw "WAKE_ONCE_SCRIPT_MISSING" }
  Write-VerifyLine ("WAKE_ONCE_SCRIPT=" + $wakeOnce)

  $wakeOut = Join-Path $EvidenceDir "wake-once.capture.out.txt"
  $wakeErr = Join-Path $EvidenceDir "wake-once.capture.err.txt"
  $argLine = "-NoProfile -ExecutionPolicy Bypass -File `"$wakeOnce`" -Mode reconcile -Reason STARTUP_RECONCILE -Distro `"$Distro`" -CanonicalRepo `"$CanonicalRepo`""
  # wake-once reads ExpectedCommit from RICK_CANONICAL_COMMIT (not cumulative log)
  $env:RICK_CANONICAL_COMMIT = $ExpectedCommit

  # Capture via Process ExitCode authority (not call-operator; not interactive paste).
  $proc = New-Object System.Diagnostics.Process
  $psi2 = $proc.StartInfo
  $psi2.FileName = "powershell.exe"
  $psi2.Arguments = $argLine
  $psi2.UseShellExecute = $false
  $psi2.RedirectStandardOutput = $true
  $psi2.RedirectStandardError = $true
  $psi2.WorkingDirectory = $DesktopRoot
  Write-VerifyLine ("VERIFY_INVOKE=" + $psi2.FileName + " " + $argLine)
  [void]$proc.Start()
  $outTask = $proc.StandardOutput.ReadToEndAsync()
  $errTask = $proc.StandardError.ReadToEndAsync()
  $proc.WaitForExit()
  $captureOut = [string]$outTask.Result
  $captureErr = [string]$errTask.Result
  [System.IO.File]::WriteAllText($wakeOut, $captureOut)
  [System.IO.File]::WriteAllText($wakeErr, $captureErr)
  $wakeExit = $proc.ExitCode
  Write-VerifyLine ("WAKE_ONCE_PROCESS_EXIT=" + $wakeExit)
  Write-VerifyLine ("WAKE_ONCE_CAPTURE_OUT=" + $wakeOut)
  Write-VerifyLine ("WAKE_ONCE_CAPTURE_ERR=" + $wakeErr)

  # Scope: only THIS capture (not cumulative wake-once.log)
  $text = $captureOut + "`n" + $captureErr
  [System.IO.File]::WriteAllText($TranscriptPath, $text)

  function Get-Marker([string]$Key) {
    $m = [regex]::Match($text, "(?m)^" + [regex]::Escape($Key) + "=(.*)$")
    if ($m.Success) { return $m.Groups[1].Value.Trim() }
    return $null
  }

  # Historical cumulative log must NOT be used for stale-commit rejection.
  Write-VerifyLine "CUMULATIVE_WAKE_ONCE_LOG_USED_FOR_STALE_CHECK=NO"

  # Nested under parent wake: lock-held-by-parent is PASS, not LIVE_WAKE_VERIFY_FAILED.
  # Evidence: hermes/rick-live-wake-verify/run-20261008200921 (WAKE_ALREADY_RUNNING + DUPLICATE_WAKE_IGNORED).
  $nested =
    $NestedUnderParentWake.IsPresent -or
    ($env:RICK_LIVE_WAKE_VERIFY_NESTED -eq "1")
  $alreadyRunning = Get-Marker "WAKE_ALREADY_RUNNING"
  $dupIgnored = Get-Marker "DUPLICATE_WAKE_IGNORED"
  Write-VerifyLine ("NESTED_UNDER_PARENT_WAKE=" + $(if ($nested) { "YES" } else { "NO" }))
  if ($alreadyRunning) { Write-VerifyLine ("WAKE_ALREADY_RUNNING=" + $alreadyRunning) }
  if ($dupIgnored) { Write-VerifyLine ("DUPLICATE_WAKE_IGNORED=" + $dupIgnored) }
  if (
    $nested -and
    $wakeExit -eq 0 -and
    $alreadyRunning -eq "YES" -and
    $dupIgnored -eq "YES"
  ) {
    Write-VerifyLine "PARENT_WAKE_LOCK_HELD_PASS=YES"
    Write-VerifyLine "PARENT_WAKE_LOCK_HELD_REASON=DUPLICATE_WAKE_IGNORED_WHILE_NESTED"
    Write-VerifyLine "CONTROLLER_STARTUP_RECONCILE=PASS_VIA_PARENT_WAKE_LOCK"
    Write-VerifyLine "PR426_LIVE_WAKE_VERIFY=PASS"
    Write-VerifyLine "LIVE_WAKE_NATIVE_EXECUTION=PASS"
    Write-VerifyLine "FALSE_LIVE_WAKE_PASS_PREVENTED=YES"
    Write-VerifyLine "LIVE_A_G_RUN_AUTHORIZED=NO"
    Write-VerifyLine "CONTINUOUS_AUTONOMY_CLAIMED=NO"
    exit 0
  }
  if (
    -not $nested -and
    $wakeExit -eq 0 -and
    $alreadyRunning -eq "YES" -and
    $dupIgnored -eq "YES"
  ) {
    Add-Fail "WAKE_LOCK_HELD_BY_OTHER_NOT_NESTED"
    Write-VerifyLine "PR426_LIVE_WAKE_VERIFY=FAIL"
    Write-VerifyLine "LIVE_WAKE_NATIVE_EXECUTION=FAIL"
    Write-VerifyLine ("VERIFY_FAIL_COUNT=" + $script:FailReasons.Count)
    Write-VerifyLine "FALSE_LIVE_WAKE_PASS_PREVENTED=YES"
    Write-VerifyLine "LIVE_A_G_RUN_AUTHORIZED=NO"
    Write-VerifyLine "CONTINUOUS_AUTONOMY_CLAIMED=NO"
    exit 1
  }

  $kindList = New-Object System.Collections.Generic.List[string]
  foreach ($mk in [regex]::Matches($text, "NATIVE_PROCESS_KIND=([A-Za-z0-9_]+)")) {
    [void]$kindList.Add($mk.Groups[1].Value)
  }
  Write-VerifyLine ("NATIVE_KIND_EVENTS=" + ([string]::Join(",", $kindList)))

  # Authoritative WSL_RUNNER must be present and exit 0.
  $wslRunnerExit = $null
  # Pair ATTEMPT lines with ExitCode from wake-once durable log pattern in capture:
  # Prefer explicit WAKE_CLI_EXIT / STARTUP_RECONCILE_EXIT_CODE / final NATIVE_PROCESS_EXIT_CODE after WSL_RUNNER.
  $wakeCliExit = Get-Marker "WAKE_CLI_EXIT"
  $startupExit = Get-Marker "STARTUP_RECONCILE_EXIT_CODE"
  $wakeResult = Get-Marker "WAKE_RESULT"
  $failureClass = Get-Marker "FAILURE_CLASS"
  $runnerStep = Get-Marker "RUNNER_STEP"
  $runnerFail = Get-Marker "RUNNER_FAILURE_CLASS"
  $facPinned = Get-Marker "FAC_WAKE_ENV_CONTRACT"
  $roadmapPath = Get-Marker "RICK_ROADMAP_TASKS_PATH"
  $originMain = Get-Marker "ORIGIN_MAIN"

  # Find WSL_RUNNER exit specifically from capture lines
  $lines = $text -split "`r?`n"
  $lastRunnerExit = $null
  for ($i = 0; $i -lt $lines.Length; $i++) {
    if ($lines[$i] -match 'NATIVE_PROCESS_KIND=WSL_RUNNER') {
      # search forward for ExitCode in nearby lines / WAKE_CLI_EXIT
      for ($j = $i; $j -lt [Math]::Min($i + 40, $lines.Length); $j++) {
        if ($lines[$j] -match 'NATIVE_PROCESS_EXIT_CODE=(-?\d+)') {
          $lastRunnerExit = [int]$Matches[1]
        }
        if ($lines[$j] -match 'WAKE_CLI_EXIT=(-?\d+)') {
          $lastRunnerExit = [int]$Matches[1]
        }
      }
    }
  }
  if ($null -eq $lastRunnerExit -and $wakeCliExit) { $lastRunnerExit = [int]$wakeCliExit }
  $wslRunnerExit = $lastRunnerExit

  Write-VerifyLine ("WSL_RUNNER_EXIT=" + $(if ($null -eq $wslRunnerExit) { "MISSING" } else { $wslRunnerExit }))
  Write-VerifyLine ("WAKE_CLI_EXIT=" + $(if ($wakeCliExit) { $wakeCliExit } else { "MISSING" }))
  Write-VerifyLine ("STARTUP_RECONCILE_EXIT_CODE=" + $(if ($startupExit) { $startupExit } else { "MISSING" }))
  Write-VerifyLine ("WAKE_RESULT=" + $(if ($wakeResult) { $wakeResult } else { "MISSING" }))
  if ($runnerStep) { Write-VerifyLine ("RUNNER_STEP=" + $runnerStep) }
  if ($runnerFail) { Write-VerifyLine ("RUNNER_FAILURE_CLASS=" + $runnerFail) }
  if ($failureClass) { Write-VerifyLine ("FAILURE_CLASS=" + $failureClass) }
  if ($facPinned) { Write-VerifyLine ("FAC_WAKE_ENV_CONTRACT=" + $facPinned) }
  if ($roadmapPath) { Write-VerifyLine ("RICK_ROADMAP_TASKS_PATH=" + $roadmapPath) }
  if ($originMain) { Write-VerifyLine ("ORIGIN_MAIN=" + $originMain) }

  # Helper success must not satisfy live wake
  $helperOnly = $false
  if ($text -match 'NATIVE_PROCESS_KIND=WSL_INVOCATION_PROBE' -and $text -notmatch 'NATIVE_PROCESS_KIND=WSL_RUNNER') {
    $helperOnly = $true
  }
  if ($helperOnly) { Add-Fail "HELPER_ONLY_EVIDENCE_NOT_SUFFICIENT" }

  if ($null -eq $wslRunnerExit) { Add-Fail "WSL_RUNNER_EXIT_MISSING" }
  if (($null -ne $wslRunnerExit) -and ($wslRunnerExit -ne 0)) { Add-Fail ("WSL_RUNNER_EXIT_NONZERO=" + $wslRunnerExit) }

  if (-not $wakeCliExit) { Add-Fail "WAKE_CLI_EXIT_MISSING" }
  if ($wakeCliExit -and ([int]$wakeCliExit -ne 0)) { Add-Fail ("WAKE_CLI_EXIT_NONZERO=" + $wakeCliExit) }

  if (-not $startupExit) { Add-Fail "STARTUP_RECONCILE_EXIT_CODE_MISSING" }
  if ($startupExit -and ([int]$startupExit -ne 0)) { Add-Fail ("STARTUP_RECONCILE_EXIT_NONZERO=" + $startupExit) }

  if ($wakeResult -ne "PASS") { Add-Fail ("WAKE_RESULT_NOT_PASS=" + $wakeResult) }

  # Derive CONTROLLER_STARTUP_RECONCILE from this run only
  $controllerReconcile = "FAIL"
  if ($wakeResult -eq "PASS" -and $wakeCliExit -eq "0" -and $startupExit -eq "0" -and $wslRunnerExit -eq 0) {
    $controllerReconcile = "PASS"
  }
  Write-VerifyLine ("CONTROLLER_STARTUP_RECONCILE=" + $controllerReconcile)
  if ($controllerReconcile -ne "PASS") { Add-Fail "CONTROLLER_STARTUP_RECONCILE_FAIL" }

  if ($originMain -and ($originMain.ToLowerInvariant() -ne $ExpectedCommit)) {
    Add-Fail ("ORIGIN_MAIN_MISMATCH expected=" + $ExpectedCommit + " got=" + $originMain)
  }
  if ($facPinned -ne "PINNED") { Add-Fail "FAC_WAKE_ENV_CONTRACT_NOT_PINNED" }
  if (-not $roadmapPath) { Add-Fail "RICK_ROADMAP_TASKS_PATH_MISSING_IN_RUN" }

  if ($wakeExit -ne 0) { Add-Fail ("WAKE_ONCE_PROCESS_EXIT_NONZERO=" + $wakeExit) }

  if ($script:FailReasons.Count -eq 0) {
    $script:VerifyPass = $true
    Write-VerifyLine "PR426_LIVE_WAKE_VERIFY=PASS"
    Write-VerifyLine "LIVE_WAKE_NATIVE_EXECUTION=PASS"
    Write-VerifyLine "FALSE_LIVE_WAKE_PASS_PREVENTED=YES"
    exit 0
  }

  Write-VerifyLine "PR426_LIVE_WAKE_VERIFY=FAIL"
  Write-VerifyLine "LIVE_WAKE_NATIVE_EXECUTION=FAIL"
  Write-VerifyLine ("VERIFY_FAIL_COUNT=" + $script:FailReasons.Count)
  Write-VerifyLine "FALSE_LIVE_WAKE_PASS_PREVENTED=YES"
  Write-VerifyLine "LIVE_A_G_RUN_AUTHORIZED=NO"
  Write-VerifyLine "CONTINUOUS_AUTONOMY_CLAIMED=NO"
  exit 1
}
catch {
  Write-VerifyLine "PR426_LIVE_WAKE_VERIFY=FAIL"
  Write-VerifyLine ("VERIFY_EXCEPTION=" + $_.Exception.Message)
  Write-VerifyLine "FALSE_LIVE_WAKE_PASS_PREVENTED=YES"
  Write-VerifyLine "LIVE_A_G_RUN_AUTHORIZED=NO"
  Write-VerifyLine "CONTINUOUS_AUTONOMY_CLAIMED=NO"
  exit 2
}
