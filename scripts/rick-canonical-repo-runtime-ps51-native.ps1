#Requires -Version 5.1
# Slice A3 - Windows PowerShell 5.1 native parse/CI probe.
# Authorization: APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A3_ANTI_STALE_STATUS_CI
#
# Runs on windows-latest (or Michael's host). Parses critical scripts with the
# real PS 5.1 parser. Does NOT execute bootstrapper sync. Does NOT touch Discord.

$ErrorActionPreference = "Stop"

Write-Host "==> Rick PS5.1 native parse probe (Slice A3)"
Write-Host ("    PS version: {0}" -f $PSVersionTable.PSVersion.ToString())
Write-Host ("    Edition:    {0}" -f $PSVersionTable.PSEdition)

$repoRoot = $PSScriptRoot
if ($repoRoot) {
  $repoRoot = Split-Path -Parent $repoRoot
} else {
  $repoRoot = (Get-Location).Path
}

$targets = @(
  (Join-Path $repoRoot "scripts\rick-canonical-sync.ps1"),
  (Join-Path $repoRoot "scripts\sync-hermes.ps1"),
  (Join-Path $repoRoot "scripts\rick-status.ps1"),
  (Join-Path $repoRoot "scripts\rick-canonical-repo-runtime-ps51-native.ps1")
)

$failed = 0
foreach ($path in $targets) {
  if (-not (Test-Path -LiteralPath $path)) {
    Write-Host ("FAIL missing: {0}" -f $path)
    $failed++
    continue
  }
  $tokens = $null
  $errors = $null
  [void][System.Management.Automation.Language.Parser]::ParseFile(
    $path,
    [ref]$tokens,
    [ref]$errors
  )
  if ($errors -and $errors.Count -gt 0) {
    Write-Host ("FAIL parse: {0}" -f $path)
    foreach ($e in $errors) {
      Write-Host ("    {0}" -f $e.ToString())
    }
    $failed++
  } else {
    Write-Host ("PASS parse: {0}" -f $path)
  }
}

# Soft marker checks in rick-status (anti-stale STATUS display)
$statusPath = Join-Path $repoRoot "scripts\rick-status.ps1"
$statusSrc = Get-Content -LiteralPath $statusPath -Raw -ErrorAction Stop
$markers = @(
  "RUNTIME_STATUS",
  "STALE_RUNTIME",
  "RICK_RUNTIME_SYNC_MANIFEST",
  "APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A3_ANTI_STALE_STATUS_CI",
  "RICK_STATUS_CANONICAL_IDENTITY_SOURCE = RUNTIME_SYNC_MANIFEST",
  "STALE_WSL_WORKTREE_HEAD_CAN_OVERRIDE_MANIFEST = NO",
  "ACTIVE_PHASE_MANIFEST_FALLBACK = YES",
  "RICK_STATUS_ASCII_SAFE = YES"
)
foreach ($m in $markers) {
  if ($statusSrc -notlike "*$m*") {
    Write-Host ("FAIL marker missing in rick-status.ps1: {0}" -f $m)
    $failed++
  } else {
    Write-Host ("PASS marker: {0}" -f $m)
  }
}

if ($failed -gt 0) {
  Write-Host ("WINDOWS_PS51_NATIVE_EXECUTION_AVAILABLE = YES")
  Write-Host ("WINDOWS_PS51_NATIVE_PARSE_STATUS = FAIL ({0})" -f $failed)
  Write-Host ("SLICE_A3_PS51_NATIVE_CI_STATUS = FAIL")
  exit 1
}

Write-Host "WINDOWS_PS51_NATIVE_EXECUTION_AVAILABLE = YES"
Write-Host "WINDOWS_PS51_NATIVE_PARSE_STATUS = PASS"
Write-Host "SLICE_A3_PS51_NATIVE_CI_STATUS = PASS"
Write-Host "DISCORD_AUTO_UPDATE = NO"
Write-Host "BUSINESS_OPERATIONS_GATE = CLOSED"
exit 0
