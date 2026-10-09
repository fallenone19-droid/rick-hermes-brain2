#Requires -Version 5.1
<#
.SYNOPSIS
  Rick auto-dispatch: post PENDING gates to #ricks-approvals (dispatch only).

.DESCRIPTION
  Picks up newly published gates from the Hermes gate store, verifies bind +
  SHA256 + Supervisor + channel + Discord identity ACTIVE_VERIFIED_CURRENT,
  then invokes rick-discord-human-gate-live-dispatch.ps1 once per gate.
  Never merges. Never approves. STALE / verify-fail → no post (reported).
#>
param(
  [string]$HermesHome = $(Join-Path $env:LOCALAPPDATA "hermes"),
  [string]$CanonicalLinuxRepo = "/home/omni/rick-hermes-brain2",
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

# Planner runs in WSL against synced repo (Node/tsx).
$wslHermes = (& wsl -d $Distro -e wslpath -a $HermesHome 2>$null)
if (-not $wslHermes) { $wslHermes = $HermesHome -replace '\\', '/' -replace '^C:', '/mnt/c' }

$planJson = & wsl -d $Distro -e bash -lc @"
set -euo pipefail
cd '$CanonicalLinuxRepo'
export RICK_DISCORD_HUMAN_GATE_DIR='$wslHermes/rick-discord-human-gates'
export RICK_GATE_AUTO_DISPATCH_DIR='$wslHermes/rick-gate-auto-dispatch'
export HERMES_HOME='$wslHermes'
node --import tsx -e '
import fs from "fs";
import { selectNextGateForAutoDispatch } from "./src/lib/rick-discord-human-gate/auto-dispatch-gates.ts";
const idPath = process.env.HERMES_HOME + "/DISCORD_RICK_IDENTITY.json";
let identity = null;
try { identity = JSON.parse(fs.readFileSync(idPath, "utf8")); } catch {}
const d = await selectNextGateForAutoDispatch({ identity });
console.log(JSON.stringify(d));
'
"@
if ($LASTEXITCODE -ne 0) {
  Write-Output "AUTO_DISPATCH=FAIL"
  Write-Output "BLOCKER=PLANNER_FAILED"
  Write-Output $planJson
  exit 2
}

$decision = $planJson | ConvertFrom-Json
if (-not $decision.ok) {
  Write-Output ("AUTO_DISPATCH=SKIP reason=" + [string]$decision.reason)
  if ([string]$decision.action -eq "REPORT") {
    Write-Output ("CONTROL_CENTER_REPORT=" + [string]$decision.reason)
  }
  exit 0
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
cd '$CanonicalLinuxRepo'
export RICK_GATE_AUTO_DISPATCH_DIR='$wslHermes/rick-gate-auto-dispatch'
node --import tsx -e '
import { writeAutoDispatchReceipt } from "./src/lib/rick-discord-human-gate/auto-dispatch-gates.ts";
await writeAutoDispatchReceipt({
  gate_id: process.argv[1],
  gate_sha256: process.argv[2],
  discord_message_id: null,
  outcome: "FAILED",
  reason: "LIVE_DISPATCH_FAILED",
});
' '$($decision.gate_id)' '$($decision.gate_sha256)'
"@
  Write-Output "CONTROL_CENTER_REPORT=auto_dispatch_live_dispatch_failed"
  exit $LASTEXITCODE
}

# Record once-only receipt (message id attached by live-dispatch into gate file)
$msgId = $null
$gatePath = Join-Path (Join-Path $HermesHome "rick-discord-human-gates") ([string]$g.gate_id + ".json")
if (Test-Path -LiteralPath $gatePath) {
  try {
    $gAfter = Get-Content -LiteralPath $gatePath -Raw -Encoding UTF8 | ConvertFrom-Json
    $msgId = [string]$gAfter.discord_message_id
  } catch { }
}
& wsl -d $Distro -e bash -lc @"
cd '$CanonicalLinuxRepo'
export RICK_GATE_AUTO_DISPATCH_DIR='$wslHermes/rick-gate-auto-dispatch'
node --import tsx -e '
import { writeAutoDispatchReceipt } from "./src/lib/rick-discord-human-gate/auto-dispatch-gates.ts";
await writeAutoDispatchReceipt({
  gate_id: process.argv[1],
  gate_sha256: process.argv[2],
  discord_message_id: process.argv[3] === "null" ? null : process.argv[3],
  outcome: "POSTED",
  reason: "AUTO_DISPATCH_POSTED",
});
' '$($decision.gate_id)' '$($decision.gate_sha256)' '$(if ($msgId) { $msgId } else { "null" })'
"@

Write-Output "AUTO_DISPATCH=PASS"
Write-Output ("DISCORD_MESSAGE_ID=" + $(if ($msgId) { $msgId } else { "unknown" }))
Write-Output "MERGE_AUTHORIZED=NO"
exit 0
