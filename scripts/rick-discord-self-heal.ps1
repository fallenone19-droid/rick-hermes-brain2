#Requires -Version 5.1
<#
.SYNOPSIS
  If Discord identity is INSTALLED_PENDING_VERIFICATION, re-activate using
  RICK_INSTALLED_COMMIT (the merge commit sync installed), never a PR bound_head.

  No merge. No approve. Posts once per distinct failure or successful heal.
#>
param(
  [string]$HermesHome = $(Join-Path $env:LOCALAPPDATA "hermes"),
  [string]$DesktopRoot = "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain",
  [string]$OriginMainSha = "",
  [switch]$DryRun
)

$ErrorActionPreference = "Stop"
Write-Output "RICK_DISCORD_SELF_HEAL_V1=YES"
Write-Output "MERGE_AUTHORIZED=NO"
Write-Output "APPROVE_AUTHORIZED=NO"

$lib = Join-Path $PSScriptRoot "rick-discord-status-report.ps1"
if (-not (Test-Path -LiteralPath $lib)) {
  $lib = Join-Path (Split-Path -Parent $PSScriptRoot) "scripts\rick-discord-status-report.ps1"
}
if (Test-Path -LiteralPath $lib) { . $lib }

function Read-ShaFile([string]$Path) {
  if (-not (Test-Path -LiteralPath $Path)) { return $null }
  $raw = ((Get-Content -LiteralPath $Path -Raw) -replace '\s', '').ToLowerInvariant()
  if ($raw -match '^[0-9a-f]{40}$') { return $raw }
  return $null
}

$installed = Read-ShaFile (Join-Path $HermesHome "RICK_INSTALLED_COMMIT.txt")
if (-not $installed) {
  $installed = Read-ShaFile (Join-Path $env:LOCALAPPDATA "Rick\RICK_LAST_SYNC_COMMIT.txt")
}
$identityPath = Join-Path $HermesHome "DISCORD_RICK_IDENTITY.json"
if (-not (Test-Path -LiteralPath $identityPath)) {
  Write-Output "SELF_HEAL=FAIL"
  Write-Output "BLOCKER=DISCORD_IDENTITY_MISSING"
  exit 2
}
$id = Get-Content -LiteralPath $identityPath -Raw -Encoding UTF8 | ConvertFrom-Json
$state = [string]$id.activationState
$installedOnIdentity = ""
if ($id.installedCommit) { $installedOnIdentity = ([string]$id.installedCommit).Trim().ToLowerInvariant() }
if (-not $installed -and $installedOnIdentity -match '^[0-9a-f]{40}$') { $installed = $installedOnIdentity }
Write-Output ("DISCORD_STATE=" + $state)
Write-Output ("RICK_INSTALLED_COMMIT=" + $(if ($installed) { $installed } else { "MISSING" }))

if (-not $installed) {
  Write-Output "SELF_HEAL=FAIL"
  Write-Output "BLOCKER=RICK_INSTALLED_COMMIT_MISSING"
  exit 2
}
function Get-RickOriginMainSha {
  if ($OriginMainSha -and ($OriginMainSha.Trim().ToLowerInvariant() -match '^[0-9a-f]{40}$')) {
    return $OriginMainSha.Trim().ToLowerInvariant()
  }
  $prev = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    & wsl.exe -d Ubuntu -e git -C /home/omni/rick-hermes-brain2 fetch origin main 2>$null | Out-Null
    $raw = & wsl.exe -d Ubuntu -e git -C /home/omni/rick-hermes-brain2 rev-parse origin/main 2>$null
    if ($raw) { return (($raw | Out-String).Trim().ToLowerInvariant()) }
  } catch { }
  finally { $ErrorActionPreference = $prev }
  return ""
}

function Set-RickInstalledStamp([string]$Sha) {
  $targets = @(
    (Join-Path $HermesHome "RICK_INSTALLED_COMMIT.txt"),
    (Join-Path $env:LOCALAPPDATA "Rick\RICK_LAST_SYNC_COMMIT.txt")
  )
  foreach ($stampPath in $targets) {
    $dir = Split-Path -Parent $stampPath
    if (-not (Test-Path -LiteralPath $dir)) {
      New-Item -ItemType Directory -Force -Path $dir | Out-Null
    }
    Set-Content -LiteralPath $stampPath -Value $Sha -Encoding ASCII -NoNewline
  }
}

function Send-RickHealUnfixedAlert([string]$Why, [string]$Commit, [string]$DiscordState) {
  $dir = Join-Path $HermesHome "rick-discord-status"
  if (-not (Test-Path -LiteralPath $dir)) {
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
  }
  $safe = ($Why -replace '[^a-zA-Z0-9._-]', '_').Substring(0, [Math]::Min(80, ($Why -replace '[^a-zA-Z0-9._-]', '_').Length))
  $firstPath = Join-Path $dir ("unfixed-since-" + $safe + ".txt")
  $now = [DateTime]::UtcNow
  if (-not (Test-Path -LiteralPath $firstPath)) {
    Set-Content -LiteralPath $firstPath -Value $now.ToString("o") -Encoding ASCII
    Write-Output "HEAL_UNFIXED_TIMER_STARTED=YES"
    return
  }
  $started = $null
  try { $started = [DateTime]::Parse((Get-Content -LiteralPath $firstPath -Raw).Trim()).ToUniversalTime() } catch { return }
  if (($now - $started).TotalMinutes -lt 15) {
    Write-Output "HEAL_ALERT=WAITING_15M"
    return
  }
  $key = "alert|" + $safe
  if ((Get-Command Test-RickStatusDedup -ErrorAction SilentlyContinue) -and (Test-RickStatusDedup -HermesHome $HermesHome -Key $key)) {
    Write-Output "HEAL_ALERT=DEDUPED"
    return
  }
  $body = @(
    "**Rick needs you**",
    "",
    "Self-heal could not fix this within 15 minutes.",
    ("Why: " + $Why),
    ("Installed stamp: ``$Commit``"),
    ("Discord: $DiscordState"),
    "",
    "One alert for this problem. No merge. No approve."
  ) -join "`n"
  if ((Get-Command Send-RickStatusMessage -ErrorAction SilentlyContinue) -and -not $DryRun) {
    Send-RickStatusMessage -HermesHome $HermesHome -Content $body
    Add-RickStatusEvent -HermesHome $HermesHome -Kind "heal_alert" -Detail $Why -Commit $Commit -DiscordState $DiscordState
    Set-RickStatusDedup -HermesHome $HermesHome -Key $key
    Write-Output "HEAL_ALERT=POSTED"
  } else {
    Write-Output "HEAL_ALERT=WOULD_POST"
  }
}

if ($installedOnIdentity -and $installedOnIdentity -ne $installed) {
  $originMain = Get-RickOriginMainSha
  Write-Output ("ORIGIN_MAIN=" + $(if ($originMain) { $originMain } else { "MISSING" }))
  if ($originMain -eq $installedOnIdentity) {
    if ($DryRun) {
      Write-Output "INSTALLED_COMMIT_RESTAMPED=WOULD"
    } else {
      Set-RickInstalledStamp $installedOnIdentity
      Write-Output "INSTALLED_COMMIT_RESTAMPED=YES"
    }
    $installed = $installedOnIdentity
    Write-Output ("RICK_INSTALLED_COMMIT=" + $installed)
  } else {
    Write-Output "SELF_HEAL=FAIL"
    Write-Output ("BLOCKER=INSTALLED_COMMIT_DIVERGED file=" + $installed + " identity=" + $installedOnIdentity)
    Send-RickHealUnfixedAlert -Why ("INSTALLED_COMMIT_DIVERGED file=" + $installed + " identity=" + $installedOnIdentity) -Commit $installed -DiscordState $state
    exit 2
  }
}

$verified = ""
if ($id.verifiedCommit) { $verified = ([string]$id.verifiedCommit).Trim().ToLowerInvariant() }
if ($state -eq "ACTIVE_VERIFIED_CURRENT" -and $verified -eq $installed) {
  Write-Output "SELF_HEAL=NOT_NEEDED"
  Write-Output "ACTIVATION_COMMIT_SOURCE=RICK_INSTALLED_COMMIT"
  exit 0
}

if ($state -ne "INSTALLED_PENDING_VERIFICATION") {
  $why = "IDENTITY_NOT_HEALABLE state=" + $state + " verified=" + $(if ($verified) { $verified } else { "null" })
  Write-Output "SELF_HEAL=FAIL"
  Write-Output ("BLOCKER=" + $why)
  $key = "fail|" + $state + "|" + $installed + "|" + $why
  if (-not $DryRun -and (Get-Command Test-RickStatusDedup -ErrorAction SilentlyContinue) -and (Test-RickStatusDedup -HermesHome $HermesHome -Key $key)) {
    Write-Output "DISCORD_HEAL_REPORT=DEDUPED"
    exit 2
  }
  $body = @(
    "**RICK DISCORD HEAL FAILED**",
    "",
    ("Why: " + $why),
    ("Installed: ``$installed``"),
    ("Discord: $state"),
    "",
    "No merge. No approve."
  ) -join "`n"
  if (Get-Command Send-RickStatusMessage -ErrorAction SilentlyContinue) {
    Send-RickStatusMessage -HermesHome $HermesHome -Content $body -DryRun:$DryRun
    if (-not $DryRun) {
      Add-RickStatusEvent -HermesHome $HermesHome -Kind "heal_failed" -Detail $why -Commit $installed -DiscordState $state
      Set-RickStatusDedup -HermesHome $HermesHome -Key $key
    }
  }
  exit 2
}

$activateCandidates = @(
  (Join-Path $HermesHome "scripts\rick-discord-live-activate.ps1"),
  (Join-Path $DesktopRoot "scripts\rick-discord-live-activate.ps1"),
  (Join-Path $PSScriptRoot "rick-discord-live-activate.ps1")
)
$activate = $null
foreach ($c in $activateCandidates) {
  if (Test-Path -LiteralPath $c) { $activate = $c; break }
}
if (-not $activate) {
  Write-Output "SELF_HEAL=FAIL"
  Write-Output "BLOCKER=LIVE_ACTIVATE_TOOL_MISSING"
  exit 2
}
Write-Output ("SELF_HEAL_ACTIVATE_TOOL=" + $activate)
Write-Output ("ACTIVATION_COMMIT=" + $installed)
Write-Output "ACTIVATION_COMMIT_SOURCE=RICK_INSTALLED_COMMIT"
Write-Output "BOUND_HEAD_NOT_ACTIVATION_COMMIT=YES"

if ($DryRun) {
  Write-Output "SELF_HEAL=WOULD_ACTIVATE"
  $body = @(
    "**RICK DISCORD HEAL (dry run)**",
    "",
    ("Would activate installed ``$installed``"),
    ("Discord now: $state")
  ) -join "`n"
  if (Get-Command Send-RickStatusMessage -ErrorAction SilentlyContinue) {
    Send-RickStatusMessage -HermesHome $HermesHome -Content $body -DryRun
  }
  exit 0
}

$prev = $ErrorActionPreference
$ErrorActionPreference = "Continue"
try {
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $activate -ExpectedCommit $installed
  $ec = $LASTEXITCODE
} finally {
  $ErrorActionPreference = $prev
}
Write-Output ("SELF_HEAL_ACTIVATE_EXIT=" + $ec)
$id2 = Get-Content -LiteralPath $identityPath -Raw -Encoding UTF8 | ConvertFrom-Json
$state2 = [string]$id2.activationState
$ver2 = ""
if ($id2.verifiedCommit) { $ver2 = ([string]$id2.verifiedCommit).Trim().ToLowerInvariant() }
Write-Output ("DISCORD_STATE_AFTER=" + $state2)
Write-Output ("DISCORD_VERIFIED_COMMIT_AFTER=" + $(if ($ver2) { $ver2 } else { "null" }))

if ($state2 -eq "ACTIVE_VERIFIED_CURRENT" -and $ver2 -eq $installed) {
  $healKind = "healed"
  if ($ec -ne 0) {
    Write-Output "SELF_HEAL=RECOVERED"
    $healKind = "recovered"
  } else {
    Write-Output "SELF_HEAL=PASS"
  }
  $body = @(
    "**RICK DISCORD HEALED**",
    "",
    ("Installed: ``$installed``"),
    "Discord: ACTIVE_VERIFIED_CURRENT",
    "",
    "Activation used the installed merge commit, not a PR branch head.",
    "No merge. No approve."
  ) -join "`n"
  if (Get-Command Send-RickStatusMessage -ErrorAction SilentlyContinue) {
    Send-RickStatusMessage -HermesHome $HermesHome -Content $body
    Add-RickStatusEvent -HermesHome $HermesHome -Kind $healKind -Detail "ACTIVE_VERIFIED_CURRENT" -Commit $installed -DiscordState $state2
    Set-RickStatusDedup -HermesHome $HermesHome -Key ("healed|" + $installed)
  }
  exit 0
}

$why = "ACTIVATE_FAILED exit=" + $ec + " state=" + $state2 + " verified=" + $(if ($ver2) { $ver2 } else { "null" }) + " expected=" + $installed
Write-Output "SELF_HEAL=FAIL"
Write-Output ("BLOCKER=" + $why)
$key = "fail|activate|" + $installed + "|" + $state2
if ((Get-Command Test-RickStatusDedup -ErrorAction SilentlyContinue) -and (Test-RickStatusDedup -HermesHome $HermesHome -Key $key)) {
  Write-Output "DISCORD_HEAL_REPORT=DEDUPED"
  exit 2
}
$body = @(
  "**RICK DISCORD HEAL FAILED**",
  "",
  ("Why: " + $why),
  ("Installed: ``$installed``"),
  ("Discord: $state2"),
  "",
  "No merge. No approve."
) -join "`n"
if (Get-Command Send-RickStatusMessage -ErrorAction SilentlyContinue) {
  Send-RickStatusMessage -HermesHome $HermesHome -Content $body
  Add-RickStatusEvent -HermesHome $HermesHome -Kind "heal_failed" -Detail $why -Commit $installed -DiscordState $state2
  Set-RickStatusDedup -HermesHome $HermesHome -Key $key
}
exit 2
