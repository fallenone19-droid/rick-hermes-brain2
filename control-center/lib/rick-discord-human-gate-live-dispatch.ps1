# Live Discord human-gate DISPATCH → #ricks-approvals only.
# Uses Windows Hermes DISCORD_BOT_TOKEN (never printed).
# Durable gate must already exist. Discord is transport only — NOT authority.
# Packaging / sync identity markers (parsed by sync-hermes.ps1 — do not remove)
# REQUIRES_GIT = NO
# REQUIRES_TOKEN = YES (Hermes .env only; never print)
# TRANSPORT_TEST_ONLY = NO
# AUTHORIZES_ACTIONS = NO
# SENDS_GATE_MESSAGE = YES
# ORCH_WEBHOOK_FORBIDDEN = YES
# FALSE_TRANSPORT_INSTALL_SUCCESS_ALLOWED = NO
# MERGE_AUTHORIZED = NO

param(
  [Parameter(Mandatory = $true)][string]$GateId,
  [Parameter(Mandatory = $true)][string]$RunId,
  [Parameter(Mandatory = $true)][string]$StageId,
  [Parameter(Mandatory = $true)][int]$PrNumber,
  [Parameter(Mandatory = $true)][string]$Branch,
  [Parameter(Mandatory = $true)][string]$BoundHead,
  [Parameter(Mandatory = $true)][string]$CompleteDiffSha256,
  [Parameter(Mandatory = $true)][string]$SupervisorReviewId,
  [string]$RoadmapItem = "AUTONOMOUS_ROADMAP_EXECUTION_MVP_PLUS_DISCORD_HUMAN_GATE",
  [string]$RequestedAction = "MERGE_APPROVED_PR",
  [string]$SupervisorVerdict = "APPROVE",
  [string]$ChannelId = "1555002829209600060",
  [string]$ExpectedName = "ricks-approvals"
)

$ErrorActionPreference = "Stop"
Write-Output "RICK HUMAN GATE LIVE DISPATCH (Windows Hermes)"
Write-Output "Discord is transport only. Durable gate is authority."
Write-Output "MERGE_AUTHORIZED=NO until exact revalidate + consume."

if ($GateId -notmatch '^dhg_[a-f0-9]+$') {
  Write-Output "LIVE_GATE_DISPATCH=FAIL"
  Write-Output "BLOCKER=GATE_ID_MALFORMED"
  exit 2
}
if ($BoundHead -notmatch '^[0-9a-f]{40}$') {
  Write-Output "LIVE_GATE_DISPATCH=FAIL"
  Write-Output "BLOCKER=BOUND_HEAD_INVALID"
  exit 2
}
if ($CompleteDiffSha256 -notmatch '^[0-9a-f]{64}$') {
  Write-Output "LIVE_GATE_DISPATCH=FAIL"
  Write-Output "BLOCKER=COMPLETE_DIFF_SHA256_INVALID"
  exit 2
}
if ($SupervisorVerdict.ToUpperInvariant() -ne "APPROVE") {
  Write-Output "LIVE_GATE_DISPATCH=FAIL"
  Write-Output "BLOCKER=SUPERVISOR_VERDICT_NOT_APPROVE"
  exit 2
}

$hermesEnv = Join-Path $env:LOCALAPPDATA "hermes\.env"
if (-not (Test-Path $hermesEnv)) {
  Write-Output "LIVE_GATE_DISPATCH=BLOCKED"
  Write-Output "BLOCKER=HERMES_ENV_ABSENT"
  exit 2
}

$token = $null
Get-Content -LiteralPath $hermesEnv | ForEach-Object {
  if ($_ -match '^\s*DISCORD_BOT_TOKEN\s*=\s*(.+)\s*$') {
    $token = $Matches[1].Trim().Trim('"').Trim("'")
  }
}
if ([string]::IsNullOrWhiteSpace($token)) {
  Write-Output "LIVE_GATE_DISPATCH=BLOCKED"
  Write-Output "BLOCKER=DISCORD_BOT_TOKEN_ABSENT"
  exit 2
}

$headers = @{
  Authorization = "Bot $token"
  "User-Agent"  = "RickHermesBrain-HumanGateLiveDispatch-PS/1.0"
  "Content-Type" = "application/json"
}

try {
  $ch = Invoke-RestMethod -Method GET -Uri "https://discord.com/api/v10/channels/$ChannelId" -Headers $headers
} catch {
  Write-Output "LIVE_GATE_DISPATCH=FAIL"
  Write-Output "BLOCKER=DISCORD_CHANNEL_RESOLVE_ERROR"
  exit 2
}
$name = ([string]$ch.name).Trim().TrimStart('#').ToLowerInvariant()
if ($name -ne $ExpectedName.ToLowerInvariant()) {
  Write-Output "LIVE_GATE_DISPATCH=FAIL"
  Write-Output "BLOCKER=DISCORD_CHANNEL_NAME_MISMATCH"
  Write-Output "GOT_NAME=#$name"
  exit 2
}
Write-Output "CHANNEL_RESOLUTION=PASS"
Write-Output "CHANNEL_NAME=#ricks-approvals"
Write-Output "CHANNEL_ID=$ChannelId"
Write-Output "HUMAN_GATE_CHANNEL_VERIFIED=YES"

$shortHead = $BoundHead.Substring(0, 12)
$shortSha = $CompleteDiffSha256.Substring(0, 16)
$content = @"
**RICK HUMAN MERGE GATE**

Roadmap/task: $RoadmapItem
Stage: $StageId
PR: $PrNumber
Action: $RequestedAction
Branch: $Branch
HEAD: ``$shortHead``
COMPLETE SHA256: ``$shortSha…``
Supervisor: $SupervisorVerdict ($SupervisorReviewId)
gate_id=``$GateId``
run_id=``$RunId``

You are approving the exact bound merge above — not a free-form action.
DETAILS never authorizes. DENY blocks. APPROVE only transitions this durable gate.
Rick revalidates exact PR/HEAD/COMPLETE SHA before any merge.
"@

# Discord button custom_id must match encodeGateCustomId: rick_hg:<gate_id>:<ACTION>
$components = @(
  @{
    type = 1
    components = @(
      @{ type = 2; style = 3; label = "APPROVE"; custom_id = "rick_hg:${GateId}:APPROVE" },
      @{ type = 2; style = 4; label = "DENY"; custom_id = "rick_hg:${GateId}:DENY" },
      @{ type = 2; style = 2; label = "DETAILS"; custom_id = "rick_hg:${GateId}:DETAILS" }
    )
  }
)

$bodyObj = @{
  content = $content
  components = $components
}
$body = $bodyObj | ConvertTo-Json -Depth 6

try {
  $msg = Invoke-RestMethod -Method POST -Uri "https://discord.com/api/v10/channels/$ChannelId/messages" -Headers $headers -Body $body
} catch {
  Write-Output "LIVE_GATE_DISPATCH=FAIL"
  Write-Output "BLOCKER=DISCORD_MESSAGE_SEND_FAILED"
  Write-Output "LIVE_AUTHORITY_EXECUTED=NO"
  exit 2
}

Write-Output "LIVE_GATE_DISPATCH=PASS"
Write-Output "MESSAGE_DELIVERY=PASS"
Write-Output "MESSAGE_ID=$($msg.id)"
Write-Output "GATE_ID=$GateId"
Write-Output "BOUND_HEAD=$BoundHead"
Write-Output "COMPLETE_DIFF_SHA256=$CompleteDiffSha256"
Write-Output "SUPERVISOR_REVIEW_ID=$SupervisorReviewId"
Write-Output "PR_NUMBER=$PrNumber"
Write-Output "LIVE_AUTHORITY_EXECUTED=NO"
Write-Output "MERGE_AUTHORIZED=NO"
Write-Output "ORCH_WEBHOOK_USED=NO"
Write-Output "NOTE=Attach MESSAGE_ID to durable gate (attachDiscordMessageId) before mapping interactions."
exit 0
