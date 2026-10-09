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
  Write-Output "AUTO_DISPATCH=BLOCKED"
  Write-Output "BLOCKER=DISCORD_RICK_IDENTITY_NOT_CURRENT"
  Write-Output ("GOT_STATE=" + $state)
  Write-Output "CONTROL_CENTER_REPORT=identity_not_current_no_gate_post"
  exit 2
}

$dispatch = Join-Path $HermesHome "scripts\rick-discord-human-gate-live-dispatch.ps1"
if (-not (Test-Path -LiteralPath $dispatch)) {
  $dispatch = Join-Path $PSScriptRoot "rick-discord-human-gate-live-dispatch.ps1"
}
if (-not (Test-Path -LiteralPath $dispatch)) {
  Write-Output "AUTO_DISPATCH=FAIL"
  Write-Output "BLOCKER=LIVE_DISPATCH_SCRIPT_MISSING"
  exit 2
}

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

# Run planner in WSL: probe worktree, re-link node_modules if needed, invoke script file.
# Capture stdout/stderr/exit into files (PowerShell & does not keep WSL stderr by default).
$planCapture = & wsl -d $Distro -e bash -lc @"
set -uo pipefail
WT='$plannerRepo'
REPO='$CanonicalLinuxRepo'
export RICK_DISCORD_HUMAN_GATE_DIR='$wslHermes/rick-discord-human-gates'
export RICK_GATE_AUTO_DISPATCH_DIR='$wslHermes/rick-gate-auto-dispatch'
export RICK_GATE_AUTO_DISPATCH_CC_DIR='$wslHermes/rick-gate-auto-dispatch-reports'
export HERMES_HOME='$wslHermes'
# LOCALAPPDATA = parent of hermes (Windows AppData\Local via wslpath)
export LOCALAPPDATA="`$(dirname "`$HERMES_HOME")"
EVID="`$HERMES_HOME/rick-gate-auto-dispatch-evidence"
mkdir -p "`$EVID"
STAMP=`$(date -u +%Y%m%d%H%M%S)
OUTF="`$EVID/planner-stdout-`$STAMP.txt"
ERRF="`$EVID/planner-stderr-`$STAMP.txt"
PROBEF="`$EVID/planner-probe-`$STAMP.txt"
EXITF="`$EVID/planner-exit-`$STAMP.txt"
: > "`$OUTF"; : > "`$ERRF"; : > "`$PROBEF"

probe() { echo "`$1" | tee -a "`$PROBEF" >&2; }

# After PC merge, origin/main advances but the wake worktree may still be the
# pre-merge SHA (or node_modules link dropped). Refresh to current origin/main
# so the planner script from the just-landed tip is visible.
git -C "`$REPO" fetch -q origin main 2>>"`$ERRF" || true
ORIGIN_MAIN=`$(git -C "`$REPO" rev-parse refs/remotes/origin/main 2>/dev/null | tr 'A-F' 'a-f' | tr -d '[:space:]' || true)
probe "ORIGIN_MAIN=`${ORIGIN_MAIN:-UNKNOWN}"
WT_HEAD=""
if [ -d "`$WT" ]; then
  WT_HEAD=`$(git -C "`$WT" rev-parse HEAD 2>/dev/null | tr 'A-F' 'a-f' | tr -d '[:space:]' || true)
fi
probe "WT_HEAD_BEFORE=`${WT_HEAD:-MISSING}"
NEED_REFRESH=NO
if [ ! -d "`$WT" ]; then NEED_REFRESH=YES; fi
if [ -n "`$ORIGIN_MAIN" ] && [ "`$WT_HEAD" != "`$ORIGIN_MAIN" ]; then NEED_REFRESH=YES; fi
if [ ! -f "`$WT/scripts/rick-discord-auto-dispatch-planner.ts" ]; then NEED_REFRESH=YES; fi
probe "WT_REFRESH=`$NEED_REFRESH"
if [ "`$NEED_REFRESH" = "YES" ] && [ -n "`$ORIGIN_MAIN" ]; then
  git -C "`$REPO" worktree remove --force "`$WT" 2>>"`$ERRF" || rm -rf "`$WT"
  git -C "`$REPO" -c advice.detachedHead=false worktree add --detach "`$WT" "`$ORIGIN_MAIN" 2>>"`$ERRF" || {
    echo "WORKTREE_REFRESH_FAILED" >> "`$ERRF"
  }
  probe "WT_HEAD_AFTER=`$(git -C "`$WT" rev-parse HEAD 2>/dev/null | tr 'A-F' 'a-f' | tr -d '[:space:]' || echo MISSING)"
fi

probe "WT=`$WT"
probe "WT_EXISTS=`$([ -d "`$WT" ] && echo YES || echo NO)"
probe "PLANNER_SCRIPT=`$([ -f "`$WT/scripts/rick-discord-auto-dispatch-planner.ts" ] && echo YES || echo NO)"
probe "AUTO_DISPATCH_TS=`$([ -f "`$WT/src/lib/rick-discord-human-gate/auto-dispatch-gates.ts" ] && echo YES || echo NO)"
if [ -L "`$WT/node_modules" ]; then
  probe "NODE_MODULES_LINK=YES"
  probe "NODE_MODULES_TARGET=`$(readlink -f "`$WT/node_modules" 2>/dev/null || readlink "`$WT/node_modules" 2>/dev/null || echo UNKNOWN)"
elif [ -d "`$WT/node_modules" ]; then
  probe "NODE_MODULES_LINK=NO"
  probe "NODE_MODULES_DIR=YES"
else
  probe "NODE_MODULES_LINK=NO"
  probe "NODE_MODULES_DIR=NO"
fi
probe "TSX_IN_WT=`$([ -f "`$WT/node_modules/tsx/dist/cli.mjs" ] && echo YES || echo NO)"

# Re-link from lockfile-hash deps cache if wake left worktree without node_modules
# (nested wake / worktree remove after lock release can drop the link).
if [ ! -f "`$WT/node_modules/tsx/dist/cli.mjs" ] && [ -f "`$WT/package-lock.json" ]; then
  lock_hash=`$(sha256sum "`$WT/package-lock.json" | awk '{print `$1}')
  deps="`$REPO/.rick-wake-deps/`$lock_hash"
  probe "DEPS_CACHE=`$deps"
  probe "DEPS_CACHE_TSX=`$([ -f "`$deps/node_modules/tsx/dist/cli.mjs" ] && echo YES || echo NO)"
  if [ -d "`$deps/node_modules" ]; then
    rm -rf "`$WT/node_modules" 2>/dev/null || true
    ln -sfn "`$deps/node_modules" "`$WT/node_modules"
    probe "NODE_MODULES_RELINKED=YES"
  else
    probe "NODE_MODULES_RELINKED=NO"
  fi
fi
probe "TSX_IN_WT_AFTER=`$([ -f "`$WT/node_modules/tsx/dist/cli.mjs" ] && echo YES || echo NO)"

cd "`$WT" || { echo 91 > "`$EXITF"; echo "CD_WORKTREE_FAILED" >> "`$ERRF"; echo "OUTF=`$OUTF"; echo "ERRF=`$ERRF"; echo "EXITF=`$EXITF"; echo "PROBEF=`$PROBEF"; exit 0; }

NODE_BIN=""
for c in "`${RICK_NODE_BIN:-}" /usr/bin/node /usr/local/bin/node; do
  if [ -n "`$c" ] && [ -x "`$c" ]; then NODE_BIN="`$c"; break; fi
done
if [ -z "`$NODE_BIN" ]; then
  # nvm glob (non-interactive)
  for c in "`$HOME"/.nvm/versions/node/*/bin/node; do
    if [ -x "`$c" ]; then NODE_BIN="`$c"; break; fi
  done
fi
if [ -z "`$NODE_BIN" ] && command -v node >/dev/null 2>&1; then NODE_BIN=`$(command -v node); fi
probe "NODE_BIN=`${NODE_BIN:-MISSING}"
if [ -z "`$NODE_BIN" ] || [ ! -x "`$NODE_BIN" ]; then
  echo '{"ok":false,"action":"REPORT","gate_id":null,"reason":"NODE_RUNTIME_MISSING"}' > "`$OUTF"
  echo "NODE_RUNTIME_MISSING" >> "`$ERRF"
  echo 2 > "`$EXITF"
  echo "OUTF=`$OUTF"; echo "ERRF=`$ERRF"; echo "EXITF=`$EXITF"; echo "PROBEF=`$PROBEF"
  exit 0
fi

TSX_ENTRY=""
for c in \
  "`$WT/node_modules/tsx/dist/cli.mjs" \
  "`$WT/node_modules/tsx/dist/cli.js" \
  "`$WT/node_modules/.bin/tsx"; do
  if [ -f "`$c" ] || [ -x "`$c" ]; then TSX_ENTRY="`$c"; break; fi
done
probe "TSX_ENTRY=`${TSX_ENTRY:-MISSING}"
if [ -z "`$TSX_ENTRY" ]; then
  echo '{"ok":false,"action":"REPORT","gate_id":null,"reason":"TSX_NOT_IN_WAKE_WORKTREE"}' > "`$OUTF"
  echo "TSX_NOT_IN_WAKE_WORKTREE after relink attempt" >> "`$ERRF"
  echo 2 > "`$EXITF"
  echo "OUTF=`$OUTF"; echo "ERRF=`$ERRF"; echo "EXITF=`$EXITF"; echo "PROBEF=`$PROBEF"
  exit 0
fi

PLANNER="`$WT/scripts/rick-discord-auto-dispatch-planner.ts"
if [ ! -f "`$PLANNER" ]; then
  echo '{"ok":false,"action":"REPORT","gate_id":null,"reason":"PLANNER_SCRIPT_MISSING"}' > "`$OUTF"
  echo "PLANNER_SCRIPT_MISSING path=`$PLANNER (wake worktree may predate this PR; sync+wake required)" >> "`$ERRF"
  echo 2 > "`$EXITF"
  echo "OUTF=`$OUTF"; echo "ERRF=`$ERRF"; echo "EXITF=`$EXITF"; echo "PROBEF=`$PROBEF"
  exit 0
fi
probe "PLANNER_PATH=`$PLANNER"
probe "PLANNER_MODE=SCRIPT_FILE_NOT_TSX_E"

set +e
if [[ "`$TSX_ENTRY" == *.mjs ]] || [[ "`$TSX_ENTRY" == *.js ]]; then
  "`$NODE_BIN" "`$TSX_ENTRY" "`$PLANNER" >"`$OUTF" 2>"`$ERRF"
else
  "`$TSX_ENTRY" "`$PLANNER" >"`$OUTF" 2>"`$ERRF"
fi
EC=`$?
set -e
echo "`$EC" > "`$EXITF"
probe "PLANNER_EXIT=`$EC"
echo "OUTF=`$OUTF"
echo "ERRF=`$ERRF"
echo "EXITF=`$EXITF"
echo "PROBEF=`$PROBEF"
exit 0
"@

$outF = $null; $errF = $null; $exitF = $null; $probeF = $null
foreach ($line in ($planCapture -split "`n")) {
  $t = $line.Trim()
  if ($t.StartsWith("OUTF=")) { $outF = $t.Substring(5) }
  elseif ($t.StartsWith("ERRF=")) { $errF = $t.Substring(5) }
  elseif ($t.StartsWith("EXITF=")) { $exitF = $t.Substring(6) }
  elseif ($t.StartsWith("PROBEF=")) { $probeF = $t.Substring(7) }
  elseif ($t) { Write-Output ("PLANNER_CAPTURE=" + $t) }
}

function Read-WslText([string]$LinuxPath) {
  if (-not $LinuxPath) { return "" }
  $txt = & wsl -d $Distro -e bash -lc "if [ -f '$LinuxPath' ]; then cat '$LinuxPath'; fi" 2>$null
  if ($null -eq $txt) { return "" }
  return [string]$txt
}

$plannerStdout = Read-WslText $outF
$plannerStderr = Read-WslText $errF
$plannerExitRaw = (Read-WslText $exitF).Trim()
$plannerProbe = Read-WslText $probeF
$plannerExit = 0
if ($plannerExitRaw -match '^-?\d+$') { $plannerExit = [int]$plannerExitRaw }
else { $plannerExit = 2 }

Write-Output ("PLANNER_EXIT_CODE=" + $plannerExit)
if ($plannerStderr) {
  $tail = $plannerStderr
  if ($tail.Length -gt 1200) { $tail = $tail.Substring($tail.Length - 1200) }
  Write-Output "---- PLANNER_STDERR_TAIL ----"
  Write-Output $tail
  Write-Output "---- END_PLANNER_STDERR ----"
}

$jsonLine = $null
foreach ($line in ($plannerStdout -split "`n")) {
  $t = $line.Trim()
  if ($t.StartsWith("{") -and $t.EndsWith("}")) { $jsonLine = $t }
}

$evBody = @{
  outcome = "PENDING"
  blocker = $null
  wake_worktree = $plannerRepo
  canonical_repo = $CanonicalLinuxRepo
  planner_mode = "SCRIPT_FILE_NOT_TSX_E"
  planner_script = "scripts/rick-discord-auto-dispatch-planner.ts"
  planner_exit_code = $plannerExit
  planner_stdout = if ($plannerStdout.Length -gt 8000) { $plannerStdout.Substring(0, 8000) } else { $plannerStdout }
  planner_stderr = if ($plannerStderr.Length -gt 8000) { $plannerStderr.Substring(0, 8000) } else { $plannerStderr }
  planner_probe = if ($plannerProbe.Length -gt 4000) { $plannerProbe.Substring(0, 4000) } else { $plannerProbe }
  stdout_file = $outF
  stderr_file = $errF
  exit_file = $exitF
  root_cause_note = "tsx -e top-level await under cjs eval caused prior PLANNER_FAILED with empty detail; this path uses a script file + captured stderr"
}

if ($plannerExit -ne 0 -or -not $jsonLine) {
  $evBody["outcome"] = "FAIL"
  $evBody["blocker"] = $(if (-not $jsonLine) { "PLANNER_JSON_MISSING" } else { "PLANNER_FAILED" })
  [void](Write-AutoDispatchEvidence $evBody)
  [void](Write-AutoDispatchCcReport @{
    gate_id = $null
    reason = [string]$evBody["blocker"]
    detail = ("exit=" + $plannerExit + " stderr_tail=" + ($(if ($plannerStderr.Length -gt 800) { $plannerStderr.Substring($plannerStderr.Length - 800) } else { $plannerStderr })))
    outcome = "FAILED"
    planner_exit_code = $plannerExit
    planner_stderr = $(if ($plannerStderr.Length -gt 4000) { $plannerStderr.Substring(0, 4000) } else { $plannerStderr })
    planner_stdout = $(if ($plannerStdout.Length -gt 2000) { $plannerStdout.Substring(0, 2000) } else { $plannerStdout })
    wake_worktree = $plannerRepo
  })
  Write-Output "AUTO_DISPATCH=FAIL"
  Write-Output ("BLOCKER=" + $evBody["blocker"])
  Write-Output ("PLANNER_EXIT_CODE=" + $plannerExit)
  exit 2
}

$decision = $jsonLine | ConvertFrom-Json
$evBody["outcome"] = "OK"
$evBody["decision_ok"] = [bool]$decision.ok
$evBody["decision_action"] = [string]$decision.action
$evBody["decision_reason"] = [string]$decision.reason
[void](Write-AutoDispatchEvidence $evBody)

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
