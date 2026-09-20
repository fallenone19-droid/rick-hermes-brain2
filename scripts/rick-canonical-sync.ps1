#Requires -Version 5.1
# Rick permanent canonical sync bootstrapper (Slice A2 anti-stale core).
# Authorization: APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A2_ANTI_STALE_CORE
#
# Stable install path (recommended):
#   %LOCALAPPDATA%\Rick\rick-canonical-sync.ps1
#
#   powershell -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\Rick\rick-canonical-sync.ps1"
#
# This entrypoint does NOT treat the Desktop folder as a Git source.
# It: fetch/verify configured WSL repo -> resolve origin/main SHA ->
# git archive export to Windows staging -> verify -> run staged sync-hermes.ps1.

$ErrorActionPreference = "Stop"
$SyncToolVersion = "2.0.0-a2"

function Write-RickBlocked {
  param([string]$Reason, [string]$Detail = "")
  Write-Host "ERROR: BLOCKED - $Reason"
  if ($Detail) { Write-Host "    $Detail" }
  Write-Host "    SYNC_RESULT = BLOCKED (no success manifest written)"
  exit 1
}

function Get-RickLocalAppRickDir {
  $dir = Join-Path $env:LOCALAPPDATA "Rick"
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
  return $dir
}

function Get-RickCanonicalConfig {
  $rickDir = Get-RickLocalAppRickDir
  $cfgPath = Join-Path $rickDir "RICK_CANONICAL_SYNC.json"
  $defaults = @{
    canonicalLinuxRepo = "/home/omni/rick-hermes-brain2"
    wslDistro          = "Ubuntu"
    windowsRuntime     = "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
    expectedRemoteSubstrings = @("rick-hermes-brain2", "michael-hall")
  }
  if ($env:RICK_CANONICAL_LINUX_REPO) {
    $defaults.canonicalLinuxRepo = $env:RICK_CANONICAL_LINUX_REPO
  }
  if ($env:RICK_WINDOWS_RUNTIME) {
    $defaults.windowsRuntime = $env:RICK_WINDOWS_RUNTIME
  }
  if (Test-Path -LiteralPath $cfgPath) {
    try {
      $raw = Get-Content -LiteralPath $cfgPath -Raw -ErrorAction Stop
      $j = $raw | ConvertFrom-Json
      if ($j.canonicalLinuxRepo) { $defaults.canonicalLinuxRepo = [string]$j.canonicalLinuxRepo }
      if ($j.wslDistro) { $defaults.wslDistro = [string]$j.wslDistro }
      if ($j.windowsRuntime) { $defaults.windowsRuntime = [string]$j.windowsRuntime }
    } catch { }
  }
  if (-not (Test-Path -LiteralPath $cfgPath)) {
    $seed = @{
      canonicalLinuxRepo = $defaults.canonicalLinuxRepo
      wslDistro          = $defaults.wslDistro
      windowsRuntime     = $defaults.windowsRuntime
      gitPullAllowedInWindowsRuntime = $false
      note = "Desktop Windows runtime is DESTINATION only. origin/main is source of truth."
    } | ConvertTo-Json -Depth 4
    Set-Content -LiteralPath $cfgPath -Value $seed -Encoding ASCII
  }
  return $defaults
}

function Invoke-WslBashLc {
  param([string]$Distro, [string]$Lc)
  $out = & wsl -d $Distro -e bash -lc $Lc 2>&1
  return @{ ExitCode = $LASTEXITCODE; Output = ($out | Out-String).Trim() }
}

Write-Host "==> Rick canonical sync bootstrap ($SyncToolVersion)"
Write-Host "    GIT_PULL_ALLOWED_IN_WINDOWS_RUNTIME = NO"

$cfg = Get-RickCanonicalConfig
$Distro = $cfg.wslDistro
$LinuxRepo = $cfg.canonicalLinuxRepo
$WindowsRuntime = $cfg.windowsRuntime
$RickDir = Get-RickLocalAppRickDir

Write-Host "    canonicalLinuxRepo: $LinuxRepo"
Write-Host "    windowsRuntime(dest): $WindowsRuntime"

if (-not $LinuxRepo -or $LinuxRepo -match '\\\\wsl\$') {
  Write-RickBlocked -Reason "INVALID_CANONICAL_REPO" -Detail "Configure RICK_CANONICAL_LINUX_REPO to a Linux path (e.g. /home/omni/rick-hermes-brain2), not a \\\\wsl`$ UNC path."
}

# A. Verify repo exists (single configured path - no alternate worktree scan)
$existsLc = 'REPO=' + "'" + $LinuxRepo + "'" + '; test -d "$REPO/.git" || exit 11; printf ok'
$exists = Invoke-WslBashLc -Distro $Distro -Lc $existsLc
if ($exists.ExitCode -ne 0) {
  Write-RickBlocked -Reason "CANONICAL_REPO_MISSING" -Detail $LinuxRepo
}

# B. fetch origin main + resolve exact SHA + verify remote identity
$resolveLc = 'REPO=' + "'" + $LinuxRepo + "'" + '; cd "$REPO" || exit 11; git fetch origin main >/dev/null 2>&1 || exit 12; SHA=$(git rev-parse origin/main 2>/dev/null || true); if [ -z "$SHA" ]; then SHA=$(git rev-parse refs/remotes/origin/main 2>/dev/null || true); fi; test -n "$SHA" || exit 13; REMOTE=$(git remote get-url origin 2>/dev/null || true); printf "%s\n%s\n" "$SHA" "$REMOTE"'
$resolved = Invoke-WslBashLc -Distro $Distro -Lc $resolveLc
if ($resolved.ExitCode -ne 0 -or -not $resolved.Output) {
  Write-RickBlocked -Reason "ORIGIN_MAIN_RESOLVE_FAILED" -Detail "git fetch/rev-parse origin/main failed in $LinuxRepo"
}
$lines = @($resolved.Output -split "`n" | ForEach-Object { $_.Trim() } | Where-Object { $_ })
$CanonicalCommit = $lines[0]
$RemoteUrl = ""
if ($lines.Count -gt 1) { $RemoteUrl = $lines[1] }
if (-not $CanonicalCommit -or $CanonicalCommit.Length -lt 7) {
  Write-RickBlocked -Reason "ORIGIN_MAIN_SHA_UNRESOLVED"
}
$remoteOk = $false
foreach ($needle in @("rick-hermes-brain2", "michael-hall")) {
  if ($RemoteUrl -and ($RemoteUrl.ToLower().Contains($needle.ToLower()))) { $remoteOk = $true }
}
if ($RemoteUrl -and -not $remoteOk) {
  Write-RickBlocked -Reason "CANONICAL_REPO_REMOTE_MISMATCH" -Detail $RemoteUrl
}

Write-Host "    canonicalCommit: $CanonicalCommit"
Write-Host "    origin remote:   $RemoteUrl"

# C. Staging root (Windows-accessible)
$StagingRoot = Join-Path $RickDir ("canonical-staging\" + $CanonicalCommit.Substring(0, 12))
if (Test-Path -LiteralPath $StagingRoot) {
  Remove-Item -LiteralPath $StagingRoot -Recurse -Force -ErrorAction SilentlyContinue
}
New-Item -ItemType Directory -Force -Path $StagingRoot | Out-Null

$wslStaging = $null
try {
  $wslStaging = (& wsl -d $Distro -e wslpath -a $StagingRoot 2>$null | Out-String).Trim()
} catch { }
if (-not $wslStaging) {
  Write-RickBlocked -Reason "WSLPATH_STAGING_FAILED" -Detail $StagingRoot
}

# D. git archive exact commit into staging (NOT worktree cp; NOT \\\\wsl`$ browse)
$archiveLc = 'REPO=' + "'" + $LinuxRepo + "'" + '; SHA=' + "'" + $CanonicalCommit + "'" + '; DEST=' + "'" + $wslStaging + "'" + '; cd "$REPO" || exit 11; rm -rf "$DEST"; mkdir -p "$DEST"; git archive "$SHA" rick/SOUL.md rick/CHARTER.md rick/HUMAN-MODEL.md rick/MEMORY-POLICY.md rick/ACTIVE-PHASE.md hermes/.env.example .hermes/skills control-center/server.js control-center/package.json control-center/README.md control-center/SECURITY.md control-center/.gitignore control-center/lib control-center/migrations control-center/public scripts/sync-hermes.ps1 scripts/rick-canonical-sync.ps1 scripts/start-control-center.ps1 scripts/rick-status.ps1 scripts/verify-ollama.ps1 rick/runtime/RICK_CANONICAL_SYNC.defaults.json 2>/dev/null | tar -x -C "$DEST" || exit 14; test -f "$DEST/rick/SOUL.md" || exit 15; test -f "$DEST/control-center/server.js" || exit 16; test -f "$DEST/scripts/sync-hermes.ps1" || exit 17; printf %s "$SHA" > "$DEST/RICK_EXPORT_COMMIT.txt"; printf ok'
$archived = Invoke-WslBashLc -Distro $Distro -Lc $archiveLc
if ($archived.ExitCode -ne 0) {
  Write-RickBlocked -Reason "GIT_ARCHIVE_EXPORT_FAILED" -Detail "exact commit export failed for $CanonicalCommit"
}

$exportCommitFile = Join-Path $StagingRoot "RICK_EXPORT_COMMIT.txt"
if (-not (Test-Path -LiteralPath $exportCommitFile)) {
  Write-RickBlocked -Reason "EXPORT_COMMIT_STAMP_MISSING"
}
$exportCommit = (Get-Content -LiteralPath $exportCommitFile -Raw).Trim()
if ($exportCommit.ToLower() -ne $CanonicalCommit.ToLower()) {
  Write-RickBlocked -Reason "EXPORT_COMMIT_MISMATCH" -Detail "selected=$CanonicalCommit export=$exportCommit"
}

# E. Required files + payload hashes
$required = @(
  "rick\SOUL.md",
  "control-center\server.js",
  "scripts\sync-hermes.ps1",
  "scripts\rick-canonical-sync.ps1"
)
$payloadHashes = @{}
foreach ($rel in $required) {
  $p = Join-Path $StagingRoot $rel
  if (-not (Test-Path -LiteralPath $p)) {
    Write-RickBlocked -Reason "STAGING_REQUIRED_FILE_MISSING" -Detail $rel
  }
  $payloadHashes[$rel.Replace('\', '/')] = (Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash
}
$hashManifest = Join-Path $StagingRoot "RICK_PAYLOAD_HASHES.json"
($payloadHashes | ConvertTo-Json -Depth 4) | Set-Content -LiteralPath $hashManifest -Encoding ASCII

Write-Host "==> Staging verified at $StagingRoot"

# F. Refresh permanent bootstrapper from staged exact commit (solves stale sync script)
$bootSrc = Join-Path $StagingRoot "scripts\rick-canonical-sync.ps1"
$bootDst = Join-Path $RickDir "rick-canonical-sync.ps1"
if (Test-Path -LiteralPath $bootSrc) {
  Copy-Item -LiteralPath $bootSrc -Destination $bootDst -Force
  Write-Host "==> Refreshed permanent bootstrapper -> $bootDst"
}

# G. Invoke staged sync installer (Desktop is destination only)
$stagedSync = Join-Path $StagingRoot "scripts\sync-hermes.ps1"
if (-not (Test-Path -LiteralPath $stagedSync)) {
  Write-RickBlocked -Reason "STAGED_SYNC_MISSING"
}

$env:RICK_SYNC_STAGING = $StagingRoot
$env:RICK_CANONICAL_COMMIT = $CanonicalCommit
$env:RICK_CANONICAL_LINUX_REPO = $LinuxRepo
$env:RICK_WINDOWS_RUNTIME = $WindowsRuntime
$env:RICK_SYNC_TOOL_VERSION = $SyncToolVersion
$env:RICK_PAYLOAD_HASHES_JSON = $hashManifest

Write-Host "==> Invoking staged sync-hermes.ps1 (destination install)"
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File $stagedSync
$syncCode = $LASTEXITCODE
if ($syncCode -ne 0) {
  Write-RickBlocked -Reason "STAGED_SYNC_FAILED" -Detail "exit=$syncCode"
}

Write-Host ""
Write-Host "SYNC_RESULT = PASS"
Write-Host "CANONICAL_COMMIT = $CanonicalCommit"
Write-Host "STABLE_BOOTSTRAP = $bootDst"
Write-Host "Done. Use the stable bootstrapper for future syncs (no manual one-file Desktop replace)."
exit 0
