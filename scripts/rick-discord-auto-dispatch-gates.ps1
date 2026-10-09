#Requires -Version 5.1
<#
.SYNOPSIS
  Rick auto-dispatch: post PENDING gates to #ricks-approvals (dispatch only).

.DESCRIPTION
  Planner runs from the wake worktree (.rick-controller-wake-run) with
  lockfile-hash node_modules — NEVER the stale /home/omni/rick-hermes-brain2
  working tree (tsx missing there → PLANNER_FAILED).
  No pending gates → PASS_NOTHING_PENDING (exit 0), not FAIL.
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

# Prefer wake worktree (has lockfile-hash node_modules/tsx). Stale REPO checkout FORBIDDEN.
$wtCandidates = @()
if ($WakeWorktree) { $wtCandidates += $WakeWorktree.Trim() }
$wtCandidates += ($CanonicalLinuxRepo.TrimEnd('/') + "/.rick-controller-wake-run")
$plannerRepo = $null
foreach ($c in $wtCandidates) {
  if (-not $c) { continue }
  $probe = & wsl -d $Distro -e bash -lc "test -d '$c' && test -f '$c/src/lib/rick-discord-human-gate/auto-dispatch-gates.ts' && echo OK" 2>$null
  if ($probe -match 'OK') { $plannerRepo = $c; break }
}
if (-not $plannerRepo) {
  # Last resort: still refuse bare stale REPO if wake worktree missing — report clearly.
  Write-Output "AUTO_DISPATCH=FAIL"
  Write-Output "BLOCKER=WAKE_WORKTREE_MISSING"
  Write-Output ("HINT=expected " + ($CanonicalLinuxRepo.TrimEnd('/') + "/.rick-controller-wake-run") + " with tsx deps from prior wake")
  Write-Output "CONTROL_CENTER_REPORT=wake_worktree_missing_for_auto_dispatch"
  exit 2
}
Write-Output ("AUTO_DISPATCH_PLANNER_REPO=" + $plannerRepo)
Write-Output "AUTO_DISPATCH_STALE_REPO_FORBIDDEN=YES"

$planJson = & wsl -d $Distro -e bash -lc @"
set -euo pipefail
WT='$plannerRepo'
REPO='$CanonicalLinuxRepo'
export RICK_DISCORD_HUMAN_GATE_DIR='$wslHermes/rick-discord-human-gates'
export RICK_GATE_AUTO_DISPATCH_DIR='$wslHermes/rick-gate-auto-dispatch'
export HERMES_HOME='$wslHermes'
export LOCALAPPDATA='$wslHermes/..'
cd "`$WT"

# Resolve node + tsx from wake worktree / lockfile-hash deps cache (same contract as wake-once).
resolve_tsx() {
  local node_bin="`$1" wt="`$2"
  local lock_hash deps
  if [ -f "`$wt/package-lock.json" ]; then
    lock_hash=`$(sha256sum "`$wt/package-lock.json" | awk '{print `$1}')
    deps="`$REPO/.rick-wake-deps/`$lock_hash"
  else
    deps=""
  fi
  local c
  for c in \
    "`$wt/node_modules/tsx/dist/cli.mjs" \
    "`$wt/node_modules/tsx/dist/cli.js" \
    "`${deps:-/nonexistent}/node_modules/tsx/dist/cli.mjs" \
    "`${deps:-/nonexistent}/node_modules/tsx/dist/cli.js" \
    "`$wt/node_modules/.bin/tsx" \
    "`${deps:-/nonexistent}/node_modules/.bin/tsx"; do
    if [ -f "`$c" ] || [ -x "`$c" ]; then echo "`$c"; return 0; fi
  done
  return 1
}
NODE_BIN=""
for c in "`${RICK_NODE_BIN:-}" /usr/bin/node /usr/local/bin/node "`$HOME/.nvm/versions/node"/*/bin/node; do
  if [ -n "`$c" ] && [ -x "`$c" ]; then NODE_BIN="`$c"; break; fi
done
if [ -z "`$NODE_BIN" ] && command -v node >/dev/null 2>&1; then NODE_BIN=`$(command -v node); fi
if [ -z "`$NODE_BIN" ] || [ ! -x "`$NODE_BIN" ]; then
  echo '{"ok":false,"action":"REPORT","gate_id":null,"reason":"NODE_RUNTIME_MISSING"}'
  exit 2
fi
TSX_ENTRY=`$(resolve_tsx "`$NODE_BIN" "`$WT") || {
  echo '{"ok":false,"action":"REPORT","gate_id":null,"reason":"TSX_NOT_IN_WAKE_WORKTREE"}'
  exit 2
}
echo "AUTO_DISPATCH_NODE=`$NODE_BIN" >&2
echo "AUTO_DISPATCH_TSX=`$TSX_ENTRY" >&2
# Ensure node_modules resolution from WT (symlink deps cache into WT if needed).
if [ ! -d "`$WT/node_modules/tsx" ]; then
  lock_hash=`$(sha256sum "`$WT/package-lock.json" 2>/dev/null | awk '{print `$1}' || true)
  deps="`$REPO/.rick-wake-deps/`$lock_hash"
  if [ -d "`$deps/node_modules" ] && [ ! -e "`$WT/node_modules" ]; then
    ln -s "`$deps/node_modules" "`$WT/node_modules"
  fi
fi
PLANNER_JS=`$(cat <<'NODE'
import fs from "fs";
import { createRequire } from "module";
const require = createRequire(process.cwd() + "/package.json");
// Dynamic import of planner via tsx entry is done by spawning tsx below.
NODE
)
if [[ "`$TSX_ENTRY" == *.mjs ]] || [[ "`$TSX_ENTRY" == *.js ]]; then
  "`$NODE_BIN" "`$TSX_ENTRY" -e '
import fs from "fs";
import { selectNextGateForAutoDispatch } from "./src/lib/rick-discord-human-gate/auto-dispatch-gates.ts";
const idPath = process.env.HERMES_HOME + "/DISCORD_RICK_IDENTITY.json";
let identity = null;
try { identity = JSON.parse(fs.readFileSync(idPath, "utf8")); } catch {}
const d = await selectNextGateForAutoDispatch({ identity });
console.log(JSON.stringify(d));
'
else
  "`$TSX_ENTRY" -e '
import fs from "fs";
import { selectNextGateForAutoDispatch } from "./src/lib/rick-discord-human-gate/auto-dispatch-gates.ts";
const idPath = process.env.HERMES_HOME + "/DISCORD_RICK_IDENTITY.json";
let identity = null;
try { identity = JSON.parse(fs.readFileSync(idPath, "utf8")); } catch {}
const d = await selectNextGateForAutoDispatch({ identity });
console.log(JSON.stringify(d));
'
fi
"@

if ($LASTEXITCODE -ne 0) {
  Write-Output "AUTO_DISPATCH=FAIL"
  Write-Output "BLOCKER=PLANNER_FAILED"
  Write-Output $planJson
  exit 2
}

# Planner prints debug lines on stderr; JSON is last stdout line that parses.
$jsonLine = $null
foreach ($line in ($planJson -split "`n")) {
  $t = $line.Trim()
  if ($t.StartsWith("{") -and $t.EndsWith("}")) { $jsonLine = $t }
}
if (-not $jsonLine) {
  Write-Output "AUTO_DISPATCH=FAIL"
  Write-Output "BLOCKER=PLANNER_JSON_MISSING"
  Write-Output $planJson
  exit 2
}

$decision = $jsonLine | ConvertFrom-Json
if (-not $decision.ok) {
  $reason = [string]$decision.reason
  if (
    $reason -eq "NO_PENDING_GATE_READY" -or
    [string]$decision.action -eq "SKIP" -or
    [string]$decision.action -eq "QUEUE_QUIET_HOURS"
  ) {
    Write-Output "AUTO_DISPATCH=PASS_NOTHING_PENDING"
    Write-Output ("AUTO_DISPATCH_DETAIL=" + $reason)
    if ([string]$decision.action -eq "REPORT") {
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
  Write-Output "HINT=same-kind batch ready; use single-gate path or wire batch live-dispatch"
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
TSX=`$(ls "`$WT/node_modules/tsx/dist/cli.mjs" 2>/dev/null || ls "`$WT/node_modules/.bin/tsx" 2>/dev/null || true)
if [ -z "`$TSX" ]; then exit 0; fi
if [[ "`$TSX" == *.mjs ]]; then
  "`$NODE_BIN" "`$TSX" -e '
import { writeAutoDispatchReceipt } from "./src/lib/rick-discord-human-gate/auto-dispatch-gates.ts";
await writeAutoDispatchReceipt({
  gate_id: process.argv[1],
  gate_sha256: process.argv[2],
  discord_message_id: null,
  outcome: "FAILED",
  reason: "LIVE_DISPATCH_FAILED",
});
' '$($decision.gate_id)' '$($decision.gate_sha256)'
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
if [ -n "`$TSX" ]; then
  "`$NODE_BIN" "`$TSX" -e '
import { writeAutoDispatchReceipt } from "./src/lib/rick-discord-human-gate/auto-dispatch-gates.ts";
await writeAutoDispatchReceipt({
  gate_id: process.argv[1],
  gate_sha256: process.argv[2],
  discord_message_id: process.argv[3] === "null" ? null : process.argv[3],
  outcome: "POSTED",
  reason: "AUTO_DISPATCH_POSTED",
});
' '$($decision.gate_id)' '$($decision.gate_sha256)' '$(if ($msgId) { $msgId } else { "null" })'
fi
"@

Write-Output "AUTO_DISPATCH=PASS"
Write-Output ("DISCORD_MESSAGE_ID=" + $(if ($msgId) { $msgId } else { "unknown" }))
Write-Output "MERGE_AUTHORIZED=NO"
exit 0
