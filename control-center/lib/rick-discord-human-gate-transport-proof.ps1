# Bounded LIVE Discord transport proof → #ricks-approvals only.
# Uses Windows Hermes DISCORD_BOT_TOKEN (never printed).
# TEST ONLY — NO ACTION AUTHORIZED. No merge/spend/publish/credentials.
# Packaging / sync identity markers (parsed by sync-hermes.ps1 — do not remove)
# REQUIRES_GIT = NO
# REQUIRES_TOKEN = YES (Hermes .env only; never print)
# TRANSPORT_TEST_ONLY = YES
# AUTHORIZES_ACTIONS = NO
# SENDS_TEST_MESSAGE = YES
# ORCH_WEBHOOK_FORBIDDEN = YES
# FALSE_TRANSPORT_INSTALL_SUCCESS_ALLOWED = NO

param(
  [string]$ChannelId = "1555002829209600060",
  [string]$ExpectedName = "ricks-approvals",
  [string]$GateId = ""
)

$ErrorActionPreference = "Stop"
Write-Output "RICK HUMAN GATE TRANSPORT TEST (Windows Hermes)"
Write-Output "THIS IS A TEST ONLY."
Write-Output "NO ACTION IS AUTHORIZED."

$hermesEnv = Join-Path $env:LOCALAPPDATA "hermes\.env"
if (-not (Test-Path $hermesEnv)) {
  Write-Output "DISCORD_TRANSPORT_TEST=BLOCKED"
  Write-Output "MESSAGE_DELIVERY=BLOCKED"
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
  Write-Output "DISCORD_TRANSPORT_TEST=BLOCKED"
  Write-Output "MESSAGE_DELIVERY=BLOCKED"
  Write-Output "BLOCKER=DISCORD_BOT_TOKEN_ABSENT"
  exit 2
}

$headers = @{
  Authorization = "Bot $token"
  "User-Agent"  = "RickHermesBrain-HumanGateTransportProof-PS/1.0"
  "Content-Type" = "application/json"
}

# Read-only reconfirm name→ID (no create/rename)
try {
  $ch = Invoke-RestMethod -Method GET -Uri "https://discord.com/api/v10/channels/$ChannelId" -Headers $headers
} catch {
  Write-Output "CHANNEL_RESOLUTION=FAIL"
  Write-Output "DISCORD_TRANSPORT_TEST=FAIL"
  Write-Output "MESSAGE_DELIVERY=FAIL"
  Write-Output "BLOCKER=DISCORD_CHANNEL_RESOLVE_ERROR"
  exit 2
}
$name = ([string]$ch.name).Trim().TrimStart('#').ToLowerInvariant()
if ($name -ne $ExpectedName.ToLowerInvariant()) {
  Write-Output "CHANNEL_RESOLUTION=FAIL"
  Write-Output "CHANNEL_ID_VERIFIED=NO"
  Write-Output "DISCORD_TRANSPORT_TEST=FAIL"
  Write-Output "BLOCKER=DISCORD_CHANNEL_NAME_MISMATCH"
  Write-Output "GOT_NAME=#$name"
  exit 2
}
Write-Output "CHANNEL_RESOLUTION=PASS"
Write-Output "CHANNEL_NAME=#ricks-approvals"
Write-Output "CHANNEL_ID=$ChannelId"
Write-Output "CHANNEL_ID_VERIFIED=YES"
Write-Output "HUMAN_GATE_CHANNEL_VERIFIED=YES"

if ([string]::IsNullOrWhiteSpace($GateId)) {
  $GateId = "dhg_win_" + [guid]::NewGuid().ToString("N").Substring(0, 16)
}

$content = @"
RICK HUMAN GATE TRANSPORT TEST

THIS IS A TEST ONLY.
NO ACTION IS AUTHORIZED.
NO MERGE / DEPLOY / SPEND / PUBLISH / CREDENTIAL / SECURITY ACTION MAY OCCUR FROM THIS MESSAGE.

gate_id=$GateId
channel=#ricks-approvals
channel_id=$ChannelId
gate_type=DISCORD_TRANSPORT_TEST
requested_action=NO_ACTION_TEST_ONLY
scope=HUMAN_GATE_TRANSPORT_VERIFICATION_ONLY

DETAILS / DENY / APPROVE on this message do not authorize real work until mapped to a durable gate and revalidated by the controller.
"@

$body = @{ content = $content } | ConvertTo-Json
try {
  if ($env:RICK_DISCORD_ENABLED -ne "1") {
    Write-Output "TRANSPORT_PROOF=SKIPPED_DISCORD_RETIRED"
    exit 0
  }
  $msg = Invoke-RestMethod -Method POST -Uri "https://discord.com/api/v10/channels/$ChannelId/messages" -Headers $headers -Body $body
} catch {
  Write-Output "MESSAGE_DELIVERY=FAIL"
  Write-Output "DISCORD_TRANSPORT_TEST=FAIL"
  Write-Output "LIVE_AUTHORITY_EXECUTED=NO"
  Write-Output "BLOCKER=DISCORD_MESSAGE_SEND_FAILED"
  exit 2
}

Write-Output "MESSAGE_DELIVERY=PASS"
Write-Output "MESSAGE_ID=$($msg.id)"
Write-Output "GATE_ID=$GateId"
Write-Output "LIVE_AUTHORITY_EXECUTED=NO"
Write-Output "ORCH_WEBHOOK_USED=NO"
Write-Output "DISCORD_TRANSPORT_TEST=PASS"
Write-Output "LIVE_GATE_DISPATCH_STATUS=READY_AFTER_CLOUD_DURABLE_LINKAGE_CONFIRM"
Write-Output "NOTE=Cloud durable linkage suite must still PASS; this script proves delivery only."
exit 0
