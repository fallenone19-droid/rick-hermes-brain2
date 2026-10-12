#Requires -Version 5.1
<#
.SYNOPSIS
  Rick auto-dispatch: post PENDING gates to #ricks-approvals (dispatch only).

.DESCRIPTION
  Planner runs from the wake worktree (.rick-controller-wake-run) via
  scripts/rick-discord-auto-dispatch-planner.ts (NOT tsx -e — top-level await
  under cjs eval was the prior PLANNER_FAILED root cause).

  Captures planner stdout/stderr/exit + worktree/node_modules probe into
  Hermes evidence JSON + Control Center report.

  No pending gates → AUTO_DISPATCH=PASS_NOTHING_PENDING (exit 0).
  Never merges. Never approves.
#>
param(
  [string]$HermesHome = $(Join-Path $env:LOCALAPPDATA "hermes"),
  [string]$CanonicalLinuxRepo = "/home/omni/rick-hermes-brain2",
  [string]$WakeWorktree = "",
  [string]$Distro = "Ubuntu"
)

$ErrorActionPreference = "Stop"
Write-Output "RICK_GATE_AUTO_DISPATCH_V1=YES"
Write-Output "MERGE_AUTHORIZED=NO"
Write-Output "APPROVE_AUTHORIZED=NO"
Write-Output "DISPATCH_ONLY=YES"

function Write-Utf8NoBomJson([string]$Path, [object]$Obj) {
  $dir = Split-Path -Parent $Path
  if ($dir -and -not (Test-Path -LiteralPath $dir)) {
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
  }
  $json = ($Obj | ConvertTo-Json -Depth 10)
  if (-not $json.EndsWith("`n")) { $json = $json + "`n" }
  $utf8 = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($Path, $json, $utf8)
}

function Write-AutoDispatchEvidence([hashtable]$Body) {
  $evDir = Join-Path $HermesHome "rick-gate-auto-dispatch-evidence"
  New-Item -ItemType Directory -Force -Path $evDir | Out-Null
  $stamp = Get-Date -Format "yyyyMMddHHmmss"
  $path = Join-Path $evDir ("auto-dispatch-planner-" + $stamp + ".json")
  $latest = Join-Path $evDir "LATEST_PLANNER.json"
  $Body["schemaVersion"] = 1
  $Body["kind"] = "rick_gate_auto_dispatch_planner_evidence_v1"
  $Body["reported_at"] = (Get-Date).ToUniversalTime().ToString("o")
  Write-Utf8NoBomJson -Path $path -Obj $Body
  Write-Utf8NoBomJson -Path $latest -Obj $Body
  Write-Output ("AUTO_DISPATCH_PLANNER_EVIDENCE=" + $path)
  return $path
}

function Write-AutoDispatchCcReport([hashtable]$Body) {
  $ccDir = Join-Path $HermesHome "rick-gate-auto-dispatch-reports"
  New-Item -ItemType Directory -Force -Path $ccDir | Out-Null
  $stamp = Get-Date -Format "yyyyMMddHHmmss"
  $path = Join-Path $ccDir ("adg_report_planner_" + $stamp + ".json")
  $latest = Join-Path $ccDir "LATEST_REPORT.json"
  $Body["schemaVersion"] = 1
  $Body["kind"] = "rick_gate_auto_dispatch_cc_report_v1"
  $Body["reported_at"] = (Get-Date).ToUniversalTime().ToString("o")
  $Body["discord_posted"] = "NO"
  if (-not $Body.ContainsKey("walls")) {
    $Body["walls"] = @{
      mergeAuthorized = "NO"
      approveAuthorized = "NO"
      dispatchOnly = "YES"
      hourlyUnattendedPolling = "OFF"
    }
  }
  Write-Utf8NoBomJson -Path $path -Obj $Body
  Write-Utf8NoBomJson -Path $latest -Obj $Body
  Write-Output ("CONTROL_CENTER_REPORT=" + $path)
  return $path
}

$identityPath = Join-Path $HermesHome "DISCORD_RICK_IDENTITY.json"
if (-not (Test-Path -LiteralPath $identityPath)) {
  Write-Output "AUTO_DISPATCH=BLOCKED"
  Write-Output "BLOCKER=DISCORD_RICK_IDENTITY_MISSING"
  Write-Output "CONTROL_CENTER_REPORT=identity_missing_no_gate_post"
  exit 2
}
$id = Get-Content -LiteralPath $identityPath -Raw -Encoding UTF8 | ConvertFrom-Json
$state = [string]$id.activationState
Write-Output ("DISCORD_RICK_IDENTITY_STATE=" + $state)
if ($state -ne "ACTIVE_VERIFIED_CURRENT") {
  $heal = $null
  foreach ($c in @(
    (Join-Path $HermesHome "scripts\rick-discord-self-heal.ps1"),
    (Join-Path $PSScriptRoot "rick-discord-self-heal.ps1")
  )) {
    if (Test-Path -LiteralPath $c) { $heal = $c; break }
  }
  if ($heal) {
    Write-Output ("DISCORD_SELF_HEAL_BEFORE_DISPATCH=" + $heal)
    $hPrev = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
      & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $heal -HermesHome $HermesHome
      Write-Output ("DISCORD_SELF_HEAL_EXIT=" + $LASTEXITCODE)
    } finally {
      $ErrorActionPreference = $hPrev
    }
    try {
      $id = Get-Content -LiteralPath $identityPath -Raw -Encoding UTF8 | ConvertFrom-Json
      $state = [string]$id.activationState
      Write-Output ("DISCORD_RICK_IDENTITY_STATE_AFTER_HEAL=" + $state)
    } catch { }
  }
}
if ($state -ne "ACTIVE_VERIFIED_CURRENT") {
  Write-Output "AUTO_DISPATCH=SKIP_DISCORD_MIRROR"
  Write-Output "BLOCKER=DISCORD_RICK_IDENTITY_NOT_CURRENT"
  Write-Output ("GOT_STATE=" + $state)
  Write-Output "DISCORD_MIRROR=OPTIONAL"
  Write-Output "GATE_STORE_IS_AUTHORITY=YES"
  exit 0
}

$desktopRoot = if ($env:RICK_WINDOWS_RUNTIME) {
  $env:RICK_WINDOWS_RUNTIME
} else {
  "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
}
$dispatchCandidates = @(
  (Join-Path $HermesHome "scripts\rick-discord-human-gate-live-dispatch.ps1"),
  (Join-Path $desktopRoot "scripts\rick-discord-human-gate-live-dispatch.ps1"),
  (Join-Path $PSScriptRoot "rick-discord-human-gate-live-dispatch.ps1"),
  (Join-Path (Split-Path -Parent $PSScriptRoot) "scripts\rick-discord-human-gate-live-dispatch.ps1")
)
$dispatch = $null
foreach ($c in $dispatchCandidates) {
  if (Test-Path -LiteralPath $c) { $dispatch = $c; break }
}
if (-not $dispatch) {
  Write-Output "AUTO_DISPATCH=FAIL"
  Write-Output "BLOCKER=LIVE_DISPATCH_SCRIPT_MISSING"
  Write-Output ("HINT=expected rick-discord-human-gate-live-dispatch.ps1 under HermesHome\scripts or " + (Join-Path $desktopRoot "scripts"))
  exit 2
}
Write-Output ("LIVE_DISPATCH_TOOL=" + $dispatch)

$wslHermes = (& wsl -d $Distro -e wslpath -a $HermesHome 2>$null)
if (-not $wslHermes) { $wslHermes = $HermesHome -replace '\\', '/' -replace '^C:', '/mnt/c' }

# Prefer wake worktree (lockfile-hash node_modules/tsx). Stale REPO checkout FORBIDDEN.
$wtCandidates = @()
if ($WakeWorktree) { $wtCandidates += $WakeWorktree.Trim() }
$wtCandidates += ($CanonicalLinuxRepo.TrimEnd('/') + "/.rick-controller-wake-run")
$plannerRepo = $null
foreach ($c in $wtCandidates) {
  if (-not $c) { continue }
  $probe = & wsl -d $Distro -e bash -lc "test -d '$c' && test -f '$c/scripts/rick-discord-auto-dispatch-planner.ts' && echo OK || (test -d '$c' && test -f '$c/src/lib/rick-discord-human-gate/auto-dispatch-gates.ts' && echo OK_LEGACY)" 2>$null
  if ($probe -match 'OK') { $plannerRepo = $c; break }
}
if (-not $plannerRepo) {
  Write-Output "AUTO_DISPATCH=FAIL"
  Write-Output "BLOCKER=WAKE_WORKTREE_MISSING"
  Write-Output ("HINT=expected " + ($CanonicalLinuxRepo.TrimEnd('/') + "/.rick-controller-wake-run") + " after wake; may be removed/changed after lock release")
  [void](Write-AutoDispatchEvidence @{
    outcome = "FAIL"
    blocker = "WAKE_WORKTREE_MISSING"
    wake_worktree = ($CanonicalLinuxRepo.TrimEnd('/') + "/.rick-controller-wake-run")
    planner_exit_code = $null
    planner_stderr = $null
    planner_stdout = $null
  })
  [void](Write-AutoDispatchCcReport @{
    gate_id = $null
    reason = "WAKE_WORKTREE_MISSING"
    detail = "Auto-dispatch runs after wake lock release; wake worktree missing"
    outcome = "FAILED"
    planner_exit_code = $null
    planner_stderr = $null
  })
  exit 2
}
Write-Output ("AUTO_DISPATCH_PLANNER_REPO=" + $plannerRepo)
Write-Output "AUTO_DISPATCH_STALE_REPO_FORBIDDEN=YES"
Write-Output "AUTO_DISPATCH_PLANNER_MODE=SCRIPT_FILE_NOT_TSX_E"
Write-Output "AUTO_DISPATCH_CAPTURE=RESULT_JSON_SINGLE_FILE"

# Resolve planner WSL helper: prefer wake worktree copy, else Hermes/Desktop/scripts.
$plannerShCandidates = @(
  ($plannerRepo.TrimEnd('/') + "/scripts/rick-discord-auto-dispatch-planner-wsl.sh"),
  ($CanonicalLinuxRepo.TrimEnd('/') + "/scripts/rick-discord-auto-dispatch-planner-wsl.sh")
)
$plannerSh = $null
foreach ($c in $plannerShCandidates) {
  $ok = & wsl -d $Distro -e bash -lc "test -f '$c' && echo OK" 2>$null
  if ($ok -match 'OK') { $plannerSh = $c; break }
}
if (-not $plannerSh) {
  # Materialize helper from this script's sibling into Hermes (synced Desktop).
  $winSh = Join-Path $PSScriptRoot "rick-discord-auto-dispatch-planner-wsl.sh"
  if (-not (Test-Path -LiteralPath $winSh)) {
    $winSh = Join-Path $HermesHome "scripts\rick-discord-auto-dispatch-planner-wsl.sh"
  }
  if (Test-Path -LiteralPath $winSh) {
    $plannerSh = (& wsl -d $Distro -e wslpath -a $winSh 2>$null)
  }
}
if (-not $plannerSh) {
  Write-Output "AUTO_DISPATCH=FAIL"
  Write-Output "BLOCKER=PLANNER_WSL_HELPER_MISSING"
  [void](Write-AutoDispatchEvidence @{
    outcome = "FAIL"
    blocker = "PLANNER_WSL_HELPER_MISSING"
    wake_worktree = $plannerRepo
    planner_exit_code = $null
    planner_stderr = "scripts/rick-discord-auto-dispatch-planner-wsl.sh not found"
    planner_stdout = ""
  })
  exit 2
}
Write-Output ("AUTO_DISPATCH_PLANNER_WSL_SH=" + $plannerSh)

# Run helper: prints exactly one RESULT_JSON_PATH= line (avoid PS string[] path mangling).
$wslOutLines = @(& wsl -d $Distro -e bash -lc "chmod +x '$plannerSh' 2>/dev/null; export RICK_DISCORD_HUMAN_GATE_DIR='$wslHermes/rick-discord-human-gates'; export RICK_GATE_AUTO_DISPATCH_DIR='$wslHermes/rick-gate-auto-dispatch'; export RICK_GATE_AUTO_DISPATCH_CC_DIR='$wslHermes/rick-gate-auto-dispatch-reports'; '$plannerSh' '$plannerRepo' '$CanonicalLinuxRepo' '$wslHermes'")
$resultLinux = $null
foreach ($line in $wslOutLines) {
  $t = ([string]$line).Trim()
  if ($t.StartsWith("RESULT_JSON_PATH=")) {
    $resultLinux = $t.Substring("RESULT_JSON_PATH=".Length).Trim()
  } elseif ($t) {
    Write-Output ("PLANNER_WSL=" + $t)
  }
}
if (-not $resultLinux) {
  Write-Output "AUTO_DISPATCH=FAIL"
  Write-Output "BLOCKER=PLANNER_RESULT_JSON_PATH_MISSING"
  $joined = ($wslOutLines | ForEach-Object { "$_" }) -join "`n"
  [void](Write-AutoDispatchEvidence @{
    outcome = "FAIL"
    blocker = "PLANNER_RESULT_JSON_PATH_MISSING"
    wake_worktree = $plannerRepo
    planner_exit_code = 2
    planner_stderr = $joined
    planner_stdout = ""
    root_cause_note = "WSL helper did not print RESULT_JSON_PATH=; prior bug mangled multi-line OUTF=/ERRF= via PowerShell string[]"
  })
  [void](Write-AutoDispatchCcReport @{
    gate_id = $null
    reason = "PLANNER_RESULT_JSON_PATH_MISSING"
    detail = $joined
    outcome = "FAILED"
    planner_exit_code = 2
    planner_stderr = $joined
    wake_worktree = $plannerRepo
  })
  exit 2
}

# Read RESULT JSON via Windows path when under /mnt/c, else wsl cat.
$resultWin = $null
if ($resultLinux -match '^/mnt/([a-z])/(.*)$') {
  $drive = $Matches[1].ToUpperInvariant()
  $rest = $Matches[2] -replace '/', '\'
  $resultWin = ($drive + ":\" + $rest)
}
$resultObj = $null
if ($resultWin -and (Test-Path -LiteralPath $resultWin)) {
  $resultObj = Get-Content -LiteralPath $resultWin -Raw -Encoding UTF8 | ConvertFrom-Json
  Write-Output ("AUTO_DISPATCH_PLANNER_RESULT=" + $resultWin)
} else {
  $raw = & wsl -d $Distro -e bash -lc "cat '$resultLinux'" 2>$null
  $rawStr = if ($raw -is [array]) { $raw -join "`n" } else { [string]$raw }
  $resultObj = $rawStr | ConvertFrom-Json
  Write-Output ("AUTO_DISPATCH_PLANNER_RESULT=" + $resultLinux)
}

$plannerExit = 2
try { $plannerExit = [int]$resultObj.planner_exit_code } catch { $plannerExit = 2 }
$plannerStdout = [string]$resultObj.planner_stdout
$plannerStderr = [string]$resultObj.planner_stderr
$plannerProbe = [string]$resultObj.planner_probe
Write-Output ("PLANNER_EXIT_CODE=" + $plannerExit)
if ($plannerProbe) {
  Write-Output "---- PLANNER_PROBE ----"
  Write-Output $plannerProbe
  Write-Output "---- END_PLANNER_PROBE ----"
}
if ($plannerStderr) {
  $tail = $plannerStderr
  if ($tail.Length -gt 2000) { $tail = $tail.Substring($tail.Length - 2000) }
  Write-Output "---- PLANNER_STDERR_TAIL ----"
  Write-Output $tail
  Write-Output "---- END_PLANNER_STDERR ----"
}
if ($plannerStdout) {
  $st = $plannerStdout
  if ($st.Length -gt 1000) { $st = $st.Substring(0, 1000) }
  Write-Output "---- PLANNER_STDOUT_HEAD ----"
  Write-Output $st
  Write-Output "---- END_PLANNER_STDOUT ----"
}

$evBody = @{
  outcome = [string]$resultObj.outcome
  blocker = $(if ($resultObj.blocker) { [string]$resultObj.blocker } else { $null })
  wake_worktree = $plannerRepo
  canonical_repo = $CanonicalLinuxRepo
  planner_mode = "SCRIPT_FILE_NOT_TSX_E"
  planner_script = "scripts/rick-discord-auto-dispatch-planner.ts"
  planner_exit_code = $plannerExit
  planner_stdout = $plannerStdout
  planner_stderr = $plannerStderr
  planner_probe = $plannerProbe
  result_json = $resultLinux
  root_cause_note = "RESULT_JSON_SINGLE_FILE avoids PowerShell string[] mangling of OUTF=/ERRF= paths that caused empty stderr on PLANNER_JSON_MISSING"
}
[void](Write-AutoDispatchEvidence $evBody)

$decision = $resultObj.decision
if (-not $decision -or [string]$resultObj.outcome -eq "FAIL") {
  $blocker = $(if ($resultObj.blocker) { [string]$resultObj.blocker } else { "PLANNER_FAILED" })
  # If decision JSON itself says NO_PENDING, still PASS (helper outcome OK path).
  if ($decision -and (
      [string]$decision.reason -eq "NO_PENDING_GATE_READY" -or
      [string]$decision.action -eq "SKIP" -or
      [string]$decision.action -eq "QUEUE_QUIET_HOURS"
    )) {
    Write-Output "AUTO_DISPATCH=PASS_NOTHING_PENDING"
    Write-Output ("AUTO_DISPATCH_DETAIL=" + [string]$decision.reason)
    exit 0
  }
  [void](Write-AutoDispatchCcReport @{
    gate_id = $null
    reason = $blocker
    detail = ("exit=" + $plannerExit + " stderr_tail=" + ($(if ($plannerStderr.Length -gt 800) { $plannerStderr.Substring($plannerStderr.Length - 800) } else { $plannerStderr })))
    outcome = "FAILED"
    planner_exit_code = $plannerExit
    planner_stderr = $(if ($plannerStderr.Length -gt 4000) { $plannerStderr.Substring(0, 4000) } else { $plannerStderr })
    planner_stdout = $(if ($plannerStdout.Length -gt 2000) { $plannerStdout.Substring(0, 2000) } else { $plannerStdout })
    wake_worktree = $plannerRepo
  })
  Write-Output "AUTO_DISPATCH=FAIL"
  Write-Output ("BLOCKER=" + $blocker)
  Write-Output ("PLANNER_EXIT_CODE=" + $plannerExit)
  exit 2
}

if (-not $decision.ok) {
  $reason = [string]$decision.reason
  if (
    $reason -eq "NO_PENDING_GATE_READY" -or
    [string]$decision.action -eq "SKIP" -or
    [string]$decision.action -eq "QUEUE_QUIET_HOURS"
  ) {
    Write-Output "AUTO_DISPATCH=PASS_NOTHING_PENDING"
    Write-Output ("AUTO_DISPATCH_DETAIL=" + $reason)
    if ([string]$decision.action -eq "REPORT" -or $reason -eq "QUIET_HOURS_QUEUE") {
      Write-Output ("CONTROL_CENTER_REPORT=" + $reason)
    }
    exit 0
  }
  Write-Output ("AUTO_DISPATCH=SKIP reason=" + $reason)
  if ([string]$decision.action -eq "REPORT") {
    Write-Output ("CONTROL_CENTER_REPORT=" + $reason)
  }
  exit 0
}

if ([string]$decision.action -eq "DISPATCH_BATCH") {
  Write-Output ("AUTO_DISPATCH_BATCH=" + [string]$decision.batch_id)
  Write-Output "AUTO_DISPATCH=FAIL"
  Write-Output "BLOCKER=BATCH_DISPATCH_NOT_WIRED_IN_PS1_YET"
  exit 2
}

$g = $decision.gate
Write-Output ("AUTO_DISPATCH_SELECTED=" + [string]$decision.gate_id)
Write-Output ("GATE_SHA256=" + [string]$decision.gate_sha256)

& powershell.exe -NoProfile -ExecutionPolicy Bypass -File $dispatch `
  -GateId ([string]$g.gate_id) `
  -RunId ([string]$g.run_id) `
  -StageId ([string]$g.stage_id) `
  -PrNumber ([int]$g.pr_number) `
  -Branch ([string]$g.branch) `
  -BoundHead ([string]$g.bound_head) `
  -CompleteDiffSha256 ([string]$g.bound_diff_sha256) `
  -SupervisorReviewId ([string]$g.supervisor_review_id) `
  -RoadmapItem ([string]$g.roadmap_item) `
  -RequestedAction ([string]$g.requested_action) `
  -SupervisorVerdict ([string]$g.supervisor_verdict) `
  -PrBaseRef ([string]$g.bound_base_ref) `
  -PrBaseSha ([string]$g.bound_base_sha) `
  -ChannelId "1555002829209600060" `
  -ExpectedName "ricks-approvals" `
  -HermesHome $HermesHome

if ($LASTEXITCODE -ne 0) {
  Write-Output "AUTO_DISPATCH=FAIL"
  Write-Output ("BLOCKER=LIVE_DISPATCH_EXIT_" + $LASTEXITCODE)
  & wsl -d $Distro -e bash -lc @"
set -euo pipefail
WT='$plannerRepo'
cd "`$WT"
export RICK_GATE_AUTO_DISPATCH_DIR='$wslHermes/rick-gate-auto-dispatch'
export HERMES_HOME='$wslHermes'
NODE_BIN=`$(command -v node || echo /usr/bin/node)
TSX=`$(ls "`$WT/node_modules/tsx/dist/cli.mjs" 2>/dev/null || true)
if [ -n "`$TSX" ] && [ -f scripts/rick-discord-auto-dispatch-write-receipt.ts ]; then
  "`$NODE_BIN" "`$TSX" scripts/rick-discord-auto-dispatch-write-receipt.ts \
    '$($decision.gate_id)' '$($decision.gate_sha256)' null FAILED LIVE_DISPATCH_FAILED || true
fi
"@
  Write-Output "CONTROL_CENTER_REPORT=auto_dispatch_live_dispatch_failed"
  exit $LASTEXITCODE
}

$msgId = $null
$gatePath = Join-Path (Join-Path $HermesHome "rick-discord-human-gates") ([string]$g.gate_id + ".json")
if (Test-Path -LiteralPath $gatePath) {
  try {
    $gAfter = Get-Content -LiteralPath $gatePath -Raw -Encoding UTF8 | ConvertFrom-Json
    $msgId = [string]$gAfter.discord_message_id
  } catch { }
}

& wsl -d $Distro -e bash -lc @"
set -euo pipefail
WT='$plannerRepo'
cd "`$WT"
export RICK_GATE_AUTO_DISPATCH_DIR='$wslHermes/rick-gate-auto-dispatch'
export HERMES_HOME='$wslHermes'
NODE_BIN=`$(command -v node || echo /usr/bin/node)
TSX=`$(ls "`$WT/node_modules/tsx/dist/cli.mjs" 2>/dev/null || true)
MSG='$(if ($msgId) { $msgId } else { "null" })'
if [ -n "`$TSX" ] && [ -f scripts/rick-discord-auto-dispatch-write-receipt.ts ]; then
  "`$NODE_BIN" "`$TSX" scripts/rick-discord-auto-dispatch-write-receipt.ts \
    '$($decision.gate_id)' '$($decision.gate_sha256)' "`$MSG" POSTED AUTO_DISPATCH_POSTED || true
fi
"@

Write-Output "AUTO_DISPATCH=PASS"
Write-Output ("DISCORD_MESSAGE_ID=" + $(if ($msgId) { $msgId } else { "unknown" }))
Write-Output "MERGE_AUTHORIZED=NO"
exit 0
