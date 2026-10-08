#Requires -Version 5.1
<#
.SYNOPSIS
  Post-approve auto-sync: canonical sync + gate reconcile + Discord live-activate + wake verify.

.DESCRIPTION
  Goal: Michael never pastes a post-land block after Discord APPROVE+land.
  Invoked by wake-once after successful authorized merge when
  RICK_POST_APPROVE_AUTO_SYNC=1 (default ON for Windows live consumer).

  Walls:
    LIVE_A_G_RUN_AUTHORIZED = NO
    CONTINUOUS_AUTONOMY_CLAIMED = NO
    REAL_AI_CODING_WORKER_AUTOLAUNCH = NOT_YET_PROVEN
    NO_HOST_OVERLAY = YES
    MERGE_AUTHORIZED = NO (merge already completed; this is sync only)
    REQUIRES_TOKEN = NO for sync; live-activate uses local Hermes only

  Markers:
    RICK_POST_APPROVE_AUTO_SYNC_V1 = YES
    POST_APPROVE_AUTO_SYNC = PASS|FAIL
#>
param(
  [string]$ExpectedCommit = "",
  [string]$DesktopRoot = "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain",
  [string]$HermesHome = $(Join-Path $env:LOCALAPPDATA "hermes"),
  [string]$Distro = "Ubuntu",
  [string]$CanonicalLinuxRepo = "/home/omni/rick-hermes-brain2",
  [switch]$SkipLiveActivate,
  [switch]$SkipWakeVerify
)

$ErrorActionPreference = "Stop"

$assertDesktopGit = Join-Path $PSScriptRoot "rick-assert-not-desktop-git-repo.ps1"
if (-not (Test-Path -LiteralPath $assertDesktopGit)) {
  $assertDesktopGit = Join-Path (Join-Path (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent) "scripts") "rick-assert-not-desktop-git-repo.ps1"
}
if (Test-Path -LiteralPath $assertDesktopGit) {
  . $assertDesktopGit
  Assert-RickNotDesktopGitRepo -Path $CanonicalLinuxRepo
} else {
  $deskProbe = $CanonicalLinuxRepo.Trim().ToLowerInvariant() -replace '\\', '/'
  if (
    $deskProbe -eq '/mnt/c/users/falle/onedrive/desktop/rick-hermes-brain' -or
    $deskProbe -match 'onedrive/desktop/rick-hermes-brain'
  ) {
    throw "DESKTOP_PATH_NOT_GIT_REPO path=$CanonicalLinuxRepo"
  }
}

Write-Output "RICK_POST_APPROVE_AUTO_SYNC_V1=YES"
Write-Output "POST_APPROVE_AUTO_SYNC=START"
Write-Output "NO_HOST_OVERLAY=YES"
Write-Output "LIVE_A_G_RUN_AUTHORIZED=NO"
Write-Output "CONTINUOUS_AUTONOMY_CLAIMED=NO"
Write-Output "REAL_AI_CODING_WORKER_AUTOLAUNCH=NOT_YET_PROVEN"
Write-Output "MERGE_AUTHORIZED=NO"

function Fail([string]$Reason) {
  Write-Output ("POST_APPROVE_AUTO_SYNC=FAIL")
  Write-Output ("POST_APPROVE_AUTO_SYNC_FAIL=" + $Reason)
  Write-Output "LIVE_A_G_RUN_AUTHORIZED=NO"
  Write-Output "CONTINUOUS_AUTONOMY_CLAIMED=NO"
  Write-Output "REAL_AI_CODING_WORKER_AUTOLAUNCH=NOT_YET_PROVEN"
  try { Post-RickAutoSyncDiscordReport -Pass:$false -Detail $Reason } catch { }
  throw $Reason
}

function Get-RickDiscordBotToken {
  $envFile = Join-Path $HermesHome ".env"
  if (-not (Test-Path -LiteralPath $envFile)) { return $null }
  foreach ($line in Get-Content -LiteralPath $envFile) {
    if ($line -match '^\s*DISCORD_BOT_TOKEN\s*=\s*(.+)\s*$') {
      return $Matches[1].Trim().Trim('"').Trim("'")
    }
  }
  return $null
}

function Post-RickAutoSyncDiscordReport {
  param(
    [bool]$Pass,
    [string]$Detail = ""
  )
  if ($env:RICK_CLOUD_LAND_DISCORD_REPORT -eq "0") {
    Write-Output "DISCORD_AUTO_SYNC_REPORT=SKIPPED_BY_ENV"
    return
  }
  $token = Get-RickDiscordBotToken
  if (-not $token) {
    Write-Output "DISCORD_AUTO_SYNC_REPORT=FAIL_NO_TOKEN"
    return
  }
  $channelId = "1555002829209600060"
  $status = if ($Pass) { "PASS" } else { "FAIL" }
  $commit = if ($ExpectedCommit) { $ExpectedCommit } else { "n/a" }
  $bodyObj = @{
    content = @(
      "**RICK POST-APPROVE AUTO-SYNC $status**",
      "",
      "ExpectedCommit: ``$commit``",
      "Detail: $($Detail.Substring(0, [Math]::Min(400, $Detail.Length)))",
      "",
      "Channel: #ricks-approvals",
      "Authority: sync-only (already-merged code). No merge. No BOG open.",
      "MICHAEL_POST_LAND_BLOCK_REQUIRED=NO"
    ) -join "`n"
  }
  $json = $bodyObj | ConvertTo-Json -Compress
  try {
    Invoke-RestMethod -Method POST `
      -Uri "https://discord.com/api/v10/channels/$channelId/messages" `
      -Headers @{ Authorization = "Bot $token"; "Content-Type" = "application/json" } `
      -Body $json | Out-Null
    Write-Output ("DISCORD_AUTO_SYNC_REPORT=" + $status)
  } catch {
    Write-Output "DISCORD_AUTO_SYNC_REPORT=POST_FAIL"
  }
}

$RickDir = Join-Path $env:LOCALAPPDATA "Rick"
$Boot = Join-Path $RickDir "rick-canonical-sync.ps1"
if (-not (Test-Path -LiteralPath $Boot)) {
  Fail "CANONICAL_SYNC_BOOTSTRAP_MISSING"
}

Write-Output "==> STEP1 canonical sync (includes gate runtime reconcile)"
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File $Boot
if ($LASTEXITCODE -ne 0) { Fail ("CANONICAL_SYNC_FAILED exit=" + $LASTEXITCODE) }
Write-Output "CANONICAL_SYNC=PASS"

$Reconcile = Join-Path $DesktopRoot "scripts\rick-discord-human-gate-runtime-reconcile.ps1"
if (Test-Path -LiteralPath $Reconcile) {
  Write-Output "==> STEP2 gate runtime status reconcile"
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $Reconcile `
    -HermesHome $HermesHome `
    -WindowsRuntime $DesktopRoot `
    -DesktopRoot $DesktopRoot `
    -CanonicalLinuxRepo $CanonicalLinuxRepo `
    -Distro $Distro
  if ($LASTEXITCODE -ne 0) { Fail ("GATE_RUNTIME_RECONCILE_FAILED exit=" + $LASTEXITCODE) }
  Write-Output "GATE_RUNTIME_RECONCILE=PASS"
} else {
  Write-Output "GATE_RUNTIME_RECONCILE=SKIP_TOOL_MISSING"
}

if (-not $SkipLiveActivate) {
  Write-Output "==> STEP3 Discord live activation → ACTIVE_VERIFIED_CURRENT"
  $Activate = Join-Path $DesktopRoot "scripts\rick-discord-live-activate.ps1"
  if (-not (Test-Path -LiteralPath $Activate)) {
    Fail "DISCORD_LIVE_ACTIVATE_TOOL_MISSING"
  }
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $Activate
  if ($LASTEXITCODE -ne 0) { Fail ("DISCORD_LIVE_ACTIVATE_FAILED exit=" + $LASTEXITCODE) }
  $IdentityPath = Join-Path $HermesHome "DISCORD_RICK_IDENTITY.json"
  if (-not (Test-Path -LiteralPath $IdentityPath)) {
    Fail "DISCORD_IDENTITY_MISSING_AFTER_ACTIVATE"
  }
  $id = Get-Content -LiteralPath $IdentityPath -Raw -Encoding UTF8 | ConvertFrom-Json
  $actState = [string]$id.activationState
  $verified = [string]$id.verifiedCommit
  Write-Output ("DISCORD_ACTIVATION_STATE=" + $actState)
  Write-Output ("DISCORD_VERIFIED_COMMIT=" + $(if ($verified) { $verified } else { "null" }))
  if ($actState -ne "ACTIVE_VERIFIED_CURRENT") {
    Fail ("DISCORD_NOT_ACTIVE_VERIFIED_CURRENT state=" + $actState)
  }
  if (-not $verified) { Fail "DISCORD_VERIFIED_COMMIT_NULL" }
  if ($ExpectedCommit -and ($verified.ToLowerInvariant() -ne $ExpectedCommit.ToLowerInvariant())) {
    Fail ("DISCORD_VERIFIED_COMMIT_MISMATCH expected=" + $ExpectedCommit + " actual=" + $verified)
  }
  Write-Output "DISCORD_IDENTITY=ACTIVE_VERIFIED_CURRENT"
} else {
  Write-Output "DISCORD_LIVE_ACTIVATE=SKIPPED"
}

if (-not $SkipWakeVerify) {
  Write-Output "==> STEP4 live wake startup verify"
  $Verify = Join-Path $DesktopRoot "scripts\rick-live-wake-startup-verify.ps1"
  if (-not (Test-Path -LiteralPath $Verify)) {
    Fail "LIVE_WAKE_VERIFY_TOOL_MISSING"
  }
  if ($ExpectedCommit) {
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $Verify -ExpectedCommit $ExpectedCommit
  } else {
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $Verify
  }
  if ($LASTEXITCODE -ne 0) { Fail ("LIVE_WAKE_VERIFY_FAILED exit=" + $LASTEXITCODE) }
  Write-Output "LIVE_WAKE_VERIFY=PASS"
} else {
  Write-Output "LIVE_WAKE_VERIFY=SKIPPED"
}

Write-Output "POST_APPROVE_AUTO_SYNC=PASS"
Write-Output "MICHAEL_POST_LAND_BLOCK_REQUIRED=NO"
Write-Output "LIVE_A_G_RUN_AUTHORIZED=NO"
Write-Output "CONTINUOUS_AUTONOMY_CLAIMED=NO"
Write-Output "REAL_AI_CODING_WORKER_AUTOLAUNCH=NOT_YET_PROVEN"
exit 0
