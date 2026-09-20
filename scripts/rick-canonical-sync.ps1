#Requires -Version 5.1
# Rick permanent canonical sync bootstrapper (Slice A2 anti-stale + repo-detection repair).
# Authorization: APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A2_ANTI_STALE_CORE
#
# Stable install path:
#   %LOCALAPPDATA%\Rick\rick-canonical-sync.ps1
#
# A2 fixes preserved: separate SHA/remote WSL calls; strict ^[0-9a-f]{40}$;
# git archive|tar entirely inside WSL (never through PowerShell text capture).
#
# Detection repair (2.0.2-a2): repo / phase probes gate on EXIT CODE only.
# Magic stdout tokens (e.g. "ok") must NOT prove existence.
# WORKTREE_HEAD_REQUIRED_TO_MATCH_ORIGIN_MAIN = NO
# EXPORT_SOURCE = VERIFIED_ORIGIN_MAIN_SHA

$ErrorActionPreference = "Stop"
$SyncToolVersion = "2.0.2-a2"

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

# Text WSL helper. NEVER use for git-archive/tar binary streams.
# Captures stdout (stderr discarded) to avoid ErrorRecord pollution under PS 5.1.
# Existence / status probes MUST gate on ExitCode only - Output is informational.
function Invoke-WslText {
  param(
    [string]$Distro,
    [string]$Lc
  )
  $prevEap = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  $stdoutFile = [System.IO.Path]::GetTempFileName()
  $stderrFile = [System.IO.Path]::GetTempFileName()
  try {
    $p = Start-Process -FilePath "wsl.exe" `
      -ArgumentList @("-d", $Distro, "-e", "bash", "-lc", $Lc) `
      -NoNewWindow -Wait -PassThru `
      -RedirectStandardOutput $stdoutFile `
      -RedirectStandardError $stderrFile
    # Null ExitCode under PS 5.1 is fail-closed (treat as -1), never as success.
    $code = if ($null -eq $p.ExitCode) { -1 } else { [int]$p.ExitCode }
    $text = ""
    if (Test-Path -LiteralPath $stdoutFile) {
      $text = [System.IO.File]::ReadAllText($stdoutFile).Trim()
    }
    return @{ ExitCode = $code; Output = $text }
  } finally {
    $ErrorActionPreference = $prevEap
    Remove-Item -LiteralPath $stdoutFile -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $stderrFile -Force -ErrorAction SilentlyContinue
  }
}

function Test-RickExactCommitSha {
  param([string]$Sha)
  if (-not $Sha) { return $false }
  return [bool]($Sha -match '^[0-9a-f]{40}$')
}

Write-Host "==> Rick canonical sync bootstrap ($SyncToolVersion)"
Write-Host "    GIT_PULL_ALLOWED_IN_WINDOWS_RUNTIME = NO"
Write-Host "    WORKTREE_HEAD_REQUIRED_TO_MATCH_ORIGIN_MAIN = NO"
Write-Host "    EXPORT_SOURCE = VERIFIED_ORIGIN_MAIN_SHA"
Write-Host "    REPO_PROBE_USES_EXIT_CODE = YES"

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

# ---------------------------------------------------------------------------
# Phased verification - each phase fail-closed with its OWN error code.
# Existence phases gate on ExitCode ONLY (no magic stdout token).
# ---------------------------------------------------------------------------

# A. PATH EXISTS (exit status only; stdout CR/LF/noise ignored)
$pathLc = 'set -e; REPO=' + "'" + $LinuxRepo + "'" + '; test -e "$REPO"'
$pathProbe = Invoke-WslText -Distro $Distro -Lc $pathLc
if ($pathProbe.ExitCode -ne 0) {
  Write-RickBlocked -Reason "CANONICAL_REPO_MISSING" -Detail ("path probe exit=" + $pathProbe.ExitCode + " path=" + $LinuxRepo)
}

# A2. GIT WORKTREE (cd + .git + rev-parse; exit status only)
# Preferred contract: set -e; cd REPO; test -d .git; git rev-parse --is-inside-work-tree >/dev/null
$gitLc = 'set -e; REPO=' + "'" + $LinuxRepo + "'" + '; cd "$REPO"; test -d .git; git rev-parse --is-inside-work-tree >/dev/null'
$gitProbe = Invoke-WslText -Distro $Distro -Lc $gitLc
if ($gitProbe.ExitCode -ne 0) {
  Write-RickBlocked -Reason "CANONICAL_REPO_NOT_GIT" -Detail ("git probe exit=" + $gitProbe.ExitCode + " path=" + $LinuxRepo)
}

# B. REMOTE IDENTITY VALID (separate call; content needed for URL check)
$remoteLc = 'set -e; REPO=' + "'" + $LinuxRepo + "'" + '; cd "$REPO"; REMOTE=$(git remote get-url origin); test -n "$REMOTE"; printf %s "$REMOTE"'
$remoteRes = Invoke-WslText -Distro $Distro -Lc $remoteLc
$RemoteUrl = ($remoteRes.Output -replace '[\r\n]', '').Trim()
if ($remoteRes.ExitCode -ne 0 -or -not $RemoteUrl) {
  Write-RickBlocked -Reason "CANONICAL_REMOTE_INVALID" -Detail ("exit=" + $remoteRes.ExitCode + " remote empty or unreachable")
}
$remoteOk = $false
foreach ($needle in @("rick-hermes-brain2", "michael-hall")) {
  if ($RemoteUrl.ToLower().Contains($needle.ToLower())) { $remoteOk = $true }
}
if (-not $remoteOk) {
  Write-RickBlocked -Reason "CANONICAL_REMOTE_INVALID" -Detail $RemoteUrl
}

# C. git fetch origin main (exit status only; harmless stderr discarded by helper)
$fetchLc = 'set -e; REPO=' + "'" + $LinuxRepo + "'" + '; cd "$REPO"; git fetch origin main >/dev/null'
$fetched = Invoke-WslText -Distro $Distro -Lc $fetchLc
if ($fetched.ExitCode -ne 0) {
  Write-RickBlocked -Reason "CANONICAL_FETCH_FAILED" -Detail ("fetch exit=" + $fetched.ExitCode + " repo=" + $LinuxRepo)
}

# D+E. exact origin/main SHA (NEVER worktree HEAD) + ^[0-9a-f]{40}$
# Worktree HEAD may lag origin/main; that is NOT a blocker.
$shaLc = 'set -e; REPO=' + "'" + $LinuxRepo + "'" + '; cd "$REPO"; SHA=$(git rev-parse origin/main 2>/dev/null || git rev-parse refs/remotes/origin/main); test -n "$SHA"; printf %s "$SHA"'
$shaRes = Invoke-WslText -Distro $Distro -Lc $shaLc
$CanonicalCommit = ($shaRes.Output -replace '\s', '').ToLowerInvariant()
if ($shaRes.ExitCode -ne 0 -or -not (Test-RickExactCommitSha -Sha $CanonicalCommit)) {
  Write-RickBlocked -Reason "CANONICAL_COMMIT_INVALID" -Detail ("got=[" + $shaRes.Output + "] exit=" + $shaRes.ExitCode + " require ^[0-9a-f]{40}$ from origin/main")
}

Write-Host "    CANONICAL_COMMIT = $CanonicalCommit"
Write-Host "    ORIGIN_REMOTE    = $RemoteUrl"

# F. Staging root under LocalAppData\Rick (Windows-accessible via /mnt/c)
$StagingRoot = Join-Path $RickDir ("canonical-staging\" + $CanonicalCommit.Substring(0, 12))
if (Test-Path -LiteralPath $StagingRoot) {
  Remove-Item -LiteralPath $StagingRoot -Recurse -Force -ErrorAction SilentlyContinue
}
New-Item -ItemType Directory -Force -Path $StagingRoot | Out-Null

$wslStaging = $null
$wslPathLc = 'printf %s "$(wslpath -a ' + "'" + $StagingRoot + "'" + ')"'
$wslPathRes = Invoke-WslText -Distro $Distro -Lc $wslPathLc
if ($wslPathRes.ExitCode -eq 0 -and $wslPathRes.Output) {
  $wslStaging = $wslPathRes.Output.Trim()
}
if (-not $wslStaging) {
  Write-RickBlocked -Reason "CANONICAL_EXPORT_FAILED" -Detail ("WSLPATH_STAGING_FAILED " + $StagingRoot)
}

# BINARY-SAFE export: git archive | tar entirely inside WSL into DEST.
# PowerShell gates on ExitCode only (no magic stdout required for success).
# Do NOT use 2>&1 text capture of archive streams.
$archiveLc = 'set -e; REPO=' + "'" + $LinuxRepo + "'" + '; SHA=' + "'" + $CanonicalCommit + "'" + '; DEST=' + "'" + $wslStaging + "'" + '; cd "$REPO"; echo "$SHA" | grep -E "^[0-9a-f]{40}$" >/dev/null; rm -rf "$DEST"; mkdir -p "$DEST"; git -c core.quotepath=false archive --format=tar "$SHA" rick/SOUL.md rick/CHARTER.md rick/HUMAN-MODEL.md rick/MEMORY-POLICY.md rick/ACTIVE-PHASE.md hermes/.env.example .hermes/skills control-center/server.js control-center/package.json control-center/README.md control-center/SECURITY.md control-center/.gitignore control-center/lib control-center/migrations control-center/public scripts/sync-hermes.ps1 scripts/rick-canonical-sync.ps1 scripts/start-control-center.ps1 scripts/rick-status.ps1 scripts/verify-ollama.ps1 rick/runtime/RICK_CANONICAL_SYNC.defaults.json | tar -xf - -C "$DEST"; test -f "$DEST/rick/SOUL.md"; test -f "$DEST/control-center/server.js"; test -f "$DEST/scripts/sync-hermes.ps1"; test -f "$DEST/scripts/rick-canonical-sync.ps1"; printf %s "$SHA" > "$DEST/RICK_EXPORT_COMMIT.txt"'

$archived = Invoke-WslText -Distro $Distro -Lc $archiveLc
if ($archived.ExitCode -ne 0) {
  Write-RickBlocked -Reason "CANONICAL_EXPORT_FAILED" -Detail ("exact commit export failed for " + $CanonicalCommit + " exit=" + $archived.ExitCode)
}

$exportCommitFile = Join-Path $StagingRoot "RICK_EXPORT_COMMIT.txt"
if (-not (Test-Path -LiteralPath $exportCommitFile)) {
  Write-RickBlocked -Reason "CANONICAL_EXPORT_FAILED" -Detail "EXPORT_COMMIT_STAMP_MISSING"
}
$exportCommit = ((Get-Content -LiteralPath $exportCommitFile -Raw) -replace '\s', '').ToLowerInvariant()
if (-not (Test-RickExactCommitSha -Sha $exportCommit)) {
  Write-RickBlocked -Reason "CANONICAL_COMMIT_INVALID" -Detail ("export stamp " + $exportCommit)
}
if ($exportCommit -ne $CanonicalCommit) {
  Write-RickBlocked -Reason "CANONICAL_EXPORT_FAILED" -Detail ("selected=" + $CanonicalCommit + " export=" + $exportCommit)
}

# Required files + payload hashes (Windows-side verify after WSL extract)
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
    Write-RickBlocked -Reason "CANONICAL_EXPORT_FAILED" -Detail ("STAGING_REQUIRED_FILE_MISSING " + $rel)
  }
  $payloadHashes[$rel.Replace('\', '/')] = (Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash
}
$hashManifest = Join-Path $StagingRoot "RICK_PAYLOAD_HASHES.json"
($payloadHashes | ConvertTo-Json -Depth 4) | Set-Content -LiteralPath $hashManifest -Encoding ASCII

Write-Host "==> Staging verified at $StagingRoot"

# Refresh permanent bootstrapper from staged exact commit
$bootSrc = Join-Path $StagingRoot "scripts\rick-canonical-sync.ps1"
$bootDst = Join-Path $RickDir "rick-canonical-sync.ps1"
if (Test-Path -LiteralPath $bootSrc) {
  Copy-Item -LiteralPath $bootSrc -Destination $bootDst -Force
  Write-Host "==> Refreshed permanent bootstrapper -> $bootDst"
}

# Invoke staged sync installer (Desktop is destination only)
$stagedSync = Join-Path $StagingRoot "scripts\sync-hermes.ps1"
if (-not (Test-Path -LiteralPath $stagedSync)) {
  Write-RickBlocked -Reason "CANONICAL_EXPORT_FAILED" -Detail "STAGED_SYNC_MISSING"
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
  Write-RickBlocked -Reason "STAGED_SYNC_FAILED" -Detail ("exit=" + $syncCode)
}

Write-Host ""
Write-Host "SYNC_RESULT = PASS"
Write-Host "CANONICAL_COMMIT = $CanonicalCommit"
Write-Host "ORIGIN_REMOTE = $RemoteUrl"
Write-Host "STABLE_BOOTSTRAP = $bootDst"
Write-Host "Done. Use the stable bootstrapper for future syncs (no manual one-file Desktop replace)."
exit 0
