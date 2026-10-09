#Requires -Version 5.1
<#
.SYNOPSIS
  Once per UTC day, post what landed, what failed and why, and Discord state.
  No merge. No approve.
#>
param(
  [string]$HermesHome = $(Join-Path $env:LOCALAPPDATA "hermes"),
  [switch]$DryRun,
  [switch]$Force
)

$ErrorActionPreference = "Stop"
Write-Output "RICK_DISCORD_DAILY_SUMMARY_V1=YES"
Write-Output "MERGE_AUTHORIZED=NO"
Write-Output "APPROVE_AUTHORIZED=NO"

$lib = Join-Path $PSScriptRoot "rick-discord-status-report.ps1"
if (-not (Test-Path -LiteralPath $lib)) {
  $lib = Join-Path (Split-Path -Parent $PSScriptRoot) "scripts\rick-discord-status-report.ps1"
}
if (Test-Path -LiteralPath $lib) { . $lib }

$dir = Join-Path $HermesHome "rick-discord-status"
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$markerPath = Join-Path $dir "LAST_DAILY.json"
$today = (Get-Date).ToUniversalTime().ToString("yyyy-MM-dd")
$since = (Get-Date).ToUniversalTime().AddHours(-24).ToString("o")
if ((Test-Path -LiteralPath $markerPath) -and -not $Force -and -not $DryRun) {
  try {
    $prev = Get-Content -LiteralPath $markerPath -Raw -Encoding UTF8 | ConvertFrom-Json
    if ([string]$prev.utc_date -eq $today) {
      Write-Output "DAILY_SUMMARY=SKIP_ALREADY_POSTED"
      Write-Output ("DAILY_SUMMARY_DATE=" + $today)
      exit 0
    }
    if ($prev.posted_at) { $since = [string]$prev.posted_at }
  } catch { }
}

$state = "MISSING"
$verified = "null"
$idPath = Join-Path $HermesHome "DISCORD_RICK_IDENTITY.json"
if (Test-Path -LiteralPath $idPath) {
  try {
    $id = Get-Content -LiteralPath $idPath -Raw -Encoding UTF8 | ConvertFrom-Json
    $state = [string]$id.activationState
    if ($id.verifiedCommit) { $verified = ([string]$id.verifiedCommit).Trim().ToLowerInvariant() }
  } catch {
    $state = "MALFORMED"
  }
}
$installed = "missing"
$instPath = Join-Path $HermesHome "RICK_INSTALLED_COMMIT.txt"
if (Test-Path -LiteralPath $instPath) {
  $installed = ((Get-Content -LiteralPath $instPath -Raw) -replace '\s', '').ToLowerInvariant()
}

$landed = New-Object System.Collections.Generic.List[string]
$failed = New-Object System.Collections.Generic.List[string]
$healed = New-Object System.Collections.Generic.List[string]
$eventsPath = Join-Path $dir "events.jsonl"
if (Test-Path -LiteralPath $eventsPath) {
  foreach ($line in Get-Content -LiteralPath $eventsPath) {
    if (-not $line.Trim()) { continue }
    try { $ev = $line | ConvertFrom-Json } catch { continue }
    $at = [string]$ev.at
    if ($at -and $at -lt $since) { continue }
    $pr = [string]$ev.pr
    $gate = [string]$ev.gate_id
    $commit = [string]$ev.commit
    $detail = [string]$ev.detail
    if ($detail.Length -gt 180) { $detail = $detail.Substring(0, 180) }
    $row = ("PR " + $(if ($pr) { $pr } else { "n/a" }) + " ``" + $(if ($commit) { $commit.Substring(0, [Math]::Min(12, $commit.Length)) } else { "n/a" }) + "``")
    if ($gate) { $row = $row + " gate " + $gate }
    switch ([string]$ev.kind) {
      "landed" { [void]$landed.Add($row) }
      "failed" { [void]$failed.Add($row + " - " + $detail) }
      "healed" { [void]$healed.Add($row) }
      "heal_failed" { [void]$failed.Add("heal " + $detail) }
    }
  }
}

$pending = 0
$gateDir = Join-Path $HermesHome "rick-discord-human-gates"
if (Test-Path -LiteralPath $gateDir) {
  Get-ChildItem -LiteralPath $gateDir -Filter "dhg_*.json" -ErrorAction SilentlyContinue | ForEach-Object {
    try {
      $g = Get-Content -LiteralPath $_.FullName -Raw -Encoding UTF8 | ConvertFrom-Json
      if ([string]$g.status -eq "PENDING") { $pending++ }
    } catch { }
  }
}

function Join-OrNone([System.Collections.Generic.List[string]]$Items) {
  if ($Items.Count -eq 0) { return "none" }
  return ($Items -join "`n")
}

$body = @(
  "**RICK DAILY**",
  "",
  ("Date: " + $today + " UTC"),
  ("Discord: " + $state + " commit " + $verified),
  ("Installed: ``" + $installed + "``"),
  "",
  "Landed:",
  (Join-OrNone $landed),
  "",
  "Failed:",
  (Join-OrNone $failed),
  "",
  "Healed:",
  (Join-OrNone $healed),
  "",
  ("Open PENDING gates: " + $pending),
  "No merge. No approve."
) -join "`n"

Write-Output ("DAILY_SUMMARY_DATE=" + $today)
Write-Output ("DAILY_SUMMARY_LANDED=" + $landed.Count)
Write-Output ("DAILY_SUMMARY_FAILED=" + $failed.Count)
Write-Output ("DAILY_SUMMARY_DISCORD=" + $state)

if (Get-Command Send-RickStatusMessage -ErrorAction SilentlyContinue) {
  Send-RickStatusMessage -HermesHome $HermesHome -Content $body -DryRun:$DryRun
} else {
  Write-Output "---- DISCORD_STATUS_BODY ----"
  Write-Output $body
  Write-Output "---- END_DISCORD_STATUS_BODY ----"
}

if (-not $DryRun) {
  $marker = [ordered]@{
    utc_date = $today
    posted_at = (Get-Date).ToUniversalTime().ToString("o")
    landed = $landed.Count
    failed = $failed.Count
  }
  $json = ($marker | ConvertTo-Json -Compress) + "`n"
  $utf8 = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($markerPath, $json, $utf8)
  Write-Output "DAILY_SUMMARY=POSTED"
} else {
  Write-Output "DAILY_SUMMARY=DRY_RUN"
}
exit 0
