#Requires -Version 5.1
<#
.SYNOPSIS
  Read-only Discord Rick version verify for Windows destination runtime.
  No git checkout required. No Discord token. No network. No gateway restart.

.DESCRIPTION
  Reads RICK_RUNTIME_SYNC_MANIFEST.json for expected canonicalCommit and
  DISCORD_RICK_IDENTITY.json under Hermes home. Reports state without
  promoting CURRENT.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\scripts\rick-discord-version-verify.ps1
#>
param(
  [string]$HermesHome = $(Join-Path $env:LOCALAPPDATA "hermes"),
  [string]$WindowsRuntime = "",
  [string]$ExpectedCommit = "",
  [string]$IdentityPath = ""
)

$ErrorActionPreference = "Stop"

function Get-JsonFile {
  param([string]$Path)
  if (-not (Test-Path -LiteralPath $Path)) { return $null }
  $raw = Get-Content -LiteralPath $Path -Raw -Encoding UTF8
  if ($raw.Length -gt 0 -and [int][char]$raw[0] -eq 0xFEFF) {
    $raw = $raw.Substring(1)
  }
  return ($raw | ConvertFrom-Json)
}

if (-not $IdentityPath) {
  $IdentityPath = Join-Path $HermesHome "DISCORD_RICK_IDENTITY.json"
}

$manifestCandidates = @()
if ($WindowsRuntime) {
  $manifestCandidates += (Join-Path $WindowsRuntime "RICK_RUNTIME_SYNC_MANIFEST.json")
}
$manifestCandidates += (Join-Path $HermesHome "RICK_RUNTIME_SYNC_MANIFEST.json")
if ($PSScriptRoot) {
  $parent = Split-Path -Parent $PSScriptRoot
  $manifestCandidates += (Join-Path $parent "RICK_RUNTIME_SYNC_MANIFEST.json")
}

$expected = $ExpectedCommit.Trim().ToLower()
$manifestPathUsed = $null
if (-not $expected) {
  foreach ($mp in $manifestCandidates) {
    if (-not (Test-Path -LiteralPath $mp)) { continue }
    try {
      $m = Get-JsonFile -Path $mp
      if ($m.canonicalCommit) {
        $expected = ([string]$m.canonicalCommit).Trim().ToLower()
        $manifestPathUsed = $mp
        break
      }
    } catch { }
  }
}

Write-Host "DISCORD_VERSION_VERIFIER = rick-discord-version-verify.ps1"
Write-Host "HERMES_HOME = $HermesHome"
Write-Host "IDENTITY_PATH = $IdentityPath"
Write-Host "MANIFEST_PATH = $(if ($manifestPathUsed) { $manifestPathUsed } else { 'n/a' })"
Write-Host "EXPECTED_COMMIT = $(if ($expected) { $expected } else { 'UNRESOLVED' })"
Write-Host "REQUIRES_GIT_CHECKOUT = NO"
Write-Host "REQUIRES_TOKEN = NO"
Write-Host "NETWORK_REQUIRED = NO"
Write-Host "AUTO_UPDATE = NO"

$result = [ordered]@{
  ok = $false
  status = "FAIL_CLOSED"
  state = "UNKNOWN"
  reason = "EXPECTED_COMMIT_UNRESOLVED"
  expectedCommit = $(if ($expected) { $expected } else { $null })
  observedCommit = $null
  installedCommit = $null
  verifiedCommit = $null
  activationState = $null
  identityPath = $IdentityPath
  autoUpdateAttempted = $false
  isCurrent = $false
}

if (-not $expected) {
  $result | ConvertTo-Json -Depth 6
  exit 2
}

if (-not (Test-Path -LiteralPath $IdentityPath)) {
  $result.state = "MISSING_IDENTITY"
  $result.reason = "IDENTITY_ABSENT_OR_INVALID"
  $result | ConvertTo-Json -Depth 6
  exit 2
}

try {
  $id = Get-JsonFile -Path $IdentityPath
} catch {
  $result.state = "INVALID_IDENTITY"
  $result.reason = "IDENTITY_ABSENT_OR_INVALID"
  $result | ConvertTo-Json -Depth 6
  exit 2
}

$installed = $null
if ($id.installedCommit) { $installed = ([string]$id.installedCommit).Trim().ToLower() }
elseif ($id.commit) { $installed = ([string]$id.commit).Trim().ToLower() }

if (-not $installed -or $installed -notmatch '^[0-9a-f]{7,40}$') {
  $result.state = "INVALID_IDENTITY"
  $result.reason = "IDENTITY_ABSENT_OR_INVALID"
  $result | ConvertTo-Json -Depth 6
  exit 2
}

$result.installedCommit = $installed
$result.observedCommit = $installed
$result.activationState = [string]$id.activationState
if ($id.verifiedCommit) { $result.verifiedCommit = ([string]$id.verifiedCommit).Trim().ToLower() }

function Test-CommitMatch([string]$a, [string]$b) {
  $n = [Math]::Min([Math]::Min($a.Length, $b.Length), 40)
  if ($n -lt 7) { return $false }
  return ($a.Substring(0, $n) -eq $b.Substring(0, $n)) -or $a.StartsWith($b) -or $b.StartsWith($a)
}

if (-not (Test-CommitMatch $expected $installed)) {
  $result.state = "STALE"
  $result.reason = "COMMIT_MISMATCH"
  $result.status = "FAIL_CLOSED"
  $result | ConvertTo-Json -Depth 6
  exit 2
}

$act = [string]$id.activationState
if ($act -eq "ACTIVE_VERIFIED_CURRENT" -and $result.verifiedCommit -and (Test-CommitMatch $expected $result.verifiedCommit) -and $null -ne $id.gatewayVerification) {
  $result.ok = $true
  $result.status = "PASS"
  $result.state = "CURRENT"
  $result.reason = "ACTIVE_VERIFIED_CURRENT"
  $result.isCurrent = $true
  $result | ConvertTo-Json -Depth 6
  exit 0
}

$result.ok = $false
$result.status = "PENDING"
$result.state = "INSTALLED_PENDING_VERIFICATION"
$result.reason = "INSTALLED_PENDING_GATEWAY_VERIFICATION"
$result.isCurrent = $false
$result.activationState = "INSTALLED_PENDING_VERIFICATION"
$result | ConvertTo-Json -Depth 6
exit 3
