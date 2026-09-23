#Requires -Version 5.1
# Rick runtime installer (Slice A2 anti-stale core).
# Authorization: APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A2_ANTI_STALE_CORE
#
# Preferred entrypoint (permanent):
#   powershell -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\Rick\rick-canonical-sync.ps1"
#
# When RICK_SYNC_STAGING + RICK_CANONICAL_COMMIT are set, this script installs
# FROM staging INTO Hermes + Windows Desktop runtime (destination only).
# It does NOT browse \\\\wsl`$ worktrees as canonical source.
# GIT_PULL_ALLOWED_IN_WINDOWS_RUNTIME = NO

$ErrorActionPreference = "Stop"
$SyncToolVersion = "2.0.0-a2"

function Write-RickBlocked {
  param([string]$Reason, [string]$Detail = "")
  Write-Host "ERROR: BLOCKED - $Reason"
  if ($Detail) { Write-Host "    $Detail" }
  Write-Host "    SYNC_RESULT = BLOCKED (no success manifest written)"
  Write-Host "    GIT_PULL_ALLOWED_IN_WINDOWS_RUNTIME = NO"
  exit 1
}

function Normalize-RickPath {
  param([string]$PathValue)
  if (-not $PathValue) { return "" }
  $p = $PathValue.Trim()
  if ($p -match '::(.+)$') { $p = $Matches[1] }
  try {
    if (Test-Path -LiteralPath $p) {
      $p = (Resolve-Path -LiteralPath $p).ProviderPath
    }
  } catch { }
  $p = $p -replace '/', '\'
  if ($p.StartsWith('\\')) {
    $rest = $p.Substring(2) -replace '\\+', '\'
    $p = '\\' + $rest
  } else {
    $p = $p -replace '\\+', '\'
  }
  if ($p.Length -gt 3 -and ($p.EndsWith('\') -or $p.EndsWith('/'))) {
    $p = $p.TrimEnd('\', '/')
  }
  return $p.ToLowerInvariant()
}

function Test-SameRickPath {
  param([string]$Left, [string]$Right)
  $a = Normalize-RickPath $Left
  $b = Normalize-RickPath $Right
  if (-not $a -or -not $b) { return $false }
  return ($a -eq $b)
}

function Backup-RickFileIfChanged {
  param([string]$Src, [string]$Dst)
  if (-not (Test-Path -LiteralPath $Src)) { return $false }
  if (-not (Test-Path -LiteralPath $Dst)) {
    $dir = Split-Path -Parent $Dst
    if ($dir) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
    Copy-Item -LiteralPath $Src -Destination $Dst -Force
    return $true
  }
  $srcHash = (Get-FileHash -LiteralPath $Src -Algorithm SHA256).Hash
  $dstHash = (Get-FileHash -LiteralPath $Dst -Algorithm SHA256).Hash
  if ($srcHash -eq $dstHash) { return $false }
  $stamp = Get-Date -Format "yyyyMMddHHmmss"
  Copy-Item -LiteralPath $Dst -Destination ($Dst + ".bak." + $stamp) -Force
  Copy-Item -LiteralPath $Src -Destination $Dst -Force
  return $true
}

# ---------------------------------------------------------------------------
# Gate: require staging from permanent bootstrapper (anti-stale core)
# ---------------------------------------------------------------------------
$StagingRoot = $env:RICK_SYNC_STAGING
$CanonicalCommit = $env:RICK_CANONICAL_COMMIT
$CanonicalRepo = $env:RICK_CANONICAL_LINUX_REPO
if (-not $CanonicalRepo) { $CanonicalRepo = "/home/omni/rick-hermes-brain2" }

if (-not $StagingRoot -or -not $CanonicalCommit) {
  $boot = Join-Path $env:LOCALAPPDATA "Rick\rick-canonical-sync.ps1"
  if (Test-Path -LiteralPath $boot) {
    Write-Host "==> Desktop/local sync-hermes is not canonical source."
    Write-Host "    Delegating to permanent bootstrapper: $boot"
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $boot
    exit $LASTEXITCODE
  }
  Write-RickBlocked -Reason "STAGING_REQUIRED" -Detail ("Install/run permanent bootstrapper once: powershell -ExecutionPolicy Bypass -File `"" + $boot + "`" (after copying scripts/rick-canonical-sync.ps1 to that path from a verified export). Do not git pull in Desktop. Do not use \\\\wsl`$ as source.")
}

if (-not (Test-Path -LiteralPath $StagingRoot)) {
  Write-RickBlocked -Reason "STAGING_ROOT_MISSING" -Detail $StagingRoot
}

$exportStamp = Join-Path $StagingRoot "RICK_EXPORT_COMMIT.txt"
if (Test-Path -LiteralPath $exportStamp) {
  $stamped = (Get-Content -LiteralPath $exportStamp -Raw).Trim()
  if ($stamped.ToLower() -ne $CanonicalCommit.ToLower()) {
    Write-RickBlocked -Reason "STAGING_COMMIT_MISMATCH" -Detail "env=$CanonicalCommit stamp=$stamped"
  }
}

$Root = $StagingRoot
$HermesHome = Join-Path $env:LOCALAPPDATA "hermes"
$WindowsRuntime = if ($env:RICK_WINDOWS_RUNTIME) {
  $env:RICK_WINDOWS_RUNTIME
} else {
  "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
}
$SkillsSrc = Join-Path $Root ".hermes\skills"
$SoulSrc = Join-Path $Root "rick\SOUL.md"
$DotEnvExample = Join-Path $Root "hermes\.env.example"
if ($env:RICK_SYNC_TOOL_VERSION) { $SyncToolVersion = $env:RICK_SYNC_TOOL_VERSION }

Write-Host "==> Rick sync install from staging ($SyncToolVersion)"
Write-Host "    staging:  $Root"
Write-Host "    commit:   $CanonicalCommit"
Write-Host "    canonicalRepo: $CanonicalRepo"
Write-Host "    hermes:   $HermesHome"
Write-Host "    windowsRuntime(dest): $WindowsRuntime"
Write-Host "    GIT_PULL_ALLOWED_IN_WINDOWS_RUNTIME = NO"
Write-Host "Night Shift session (canonical + Hermes mirror):"
Write-Host "  canonical: rick\reviews\night-shift\RICK_NIGHT_SHIFT_SESSION.json"
Write-Host "  hermes mirror (repo): .hermes\development\night-shift\RICK_NIGHT_SHIFT_SESSION.json"
Write-Host "  syncHermesSessionMirror / saveSessionFile keeps the hermes mirror updated (NS-P67)."
Write-Host "  Do NOT treat Desktop sync folder as Git source checkout."

# Desktop must never be treated as canonical source
if (Test-SameRickPath -Left $Root -Right $WindowsRuntime) {
  Write-RickBlocked -Reason "DESKTOP_CANNOT_BE_CANONICAL_SOURCE" -Detail "Staging equals Windows runtime destination"
}

if (-not (Test-Path $HermesHome)) {
  Write-RickBlocked -Reason "HERMES_HOME_MISSING" -Detail $HermesHome
}
if (-not (Test-Path $SoulSrc)) {
  Write-RickBlocked -Reason "STAGING_SOUL_MISSING" -Detail $SoulSrc
}

# Verify payload hashes if present
$payloadHashes = @{}
$hashFile = $env:RICK_PAYLOAD_HASHES_JSON
if (-not $hashFile) { $hashFile = Join-Path $Root "RICK_PAYLOAD_HASHES.json" }
if (Test-Path -LiteralPath $hashFile) {
  try {
    $hj = Get-Content -LiteralPath $hashFile -Raw | ConvertFrom-Json
    foreach ($prop in $hj.PSObject.Properties) {
      $rel = [string]$prop.Name
      $exp = [string]$prop.Value
      $path = Join-Path $Root ($rel -replace '/', '\')
      if (-not (Test-Path -LiteralPath $path)) {
        Write-RickBlocked -Reason "PAYLOAD_HASH_FILE_MISSING" -Detail $rel
      }
      $act = (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash
      if ($act.ToLower() -ne $exp.ToLower()) {
        Write-RickBlocked -Reason "PAYLOAD_HASH_MISMATCH" -Detail $rel
      }
      $payloadHashes[$rel] = $act
    }
    Write-Host "==> Payload hashes verified"
  } catch {
    Write-RickBlocked -Reason "PAYLOAD_HASH_VERIFY_FAILED" -Detail "$_"
  }
}

New-Item -ItemType Directory -Force -Path (Join-Path $HermesHome "skills") | Out-Null
New-Item -ItemType Directory -Force -Path $WindowsRuntime | Out-Null

# ---------------------------------------------------------------------------
# Install SOUL / docs / skills into Hermes (backup on change)
# ---------------------------------------------------------------------------
$SoulDst = Join-Path $HermesHome "SOUL.md"
if (Backup-RickFileIfChanged -Src $SoulSrc -Dst $SoulDst) {
  Write-Host "==> Installed Rick SOUL.md"
} else {
  Write-Host "==> SOUL.md unchanged (skip copy)"
}

$extraDocs = @(
  @{ Src = "rick\CHARTER.md"; Dst = "CHARTER.md" },
  @{ Src = "rick\HUMAN-MODEL.md"; Dst = "HUMAN-MODEL.md" },
  @{ Src = "rick\MEMORY-POLICY.md"; Dst = "MEMORY-POLICY.md" }
)
foreach ($doc in $extraDocs) {
  $srcPath = Join-Path $Root $doc.Src
  $dstPath = Join-Path $HermesHome $doc.Dst
  if (Test-Path $srcPath) {
    Copy-Item $srcPath $dstPath -Force
    Write-Host "==> Installed $($doc.Dst)"
  } else {
    Write-Host "==> No $($doc.Src) (skip)"
  }
}

$LiveSkills = Join-Path $HermesHome "skills"
if (Test-Path $SkillsSrc) {
  Get-ChildItem $SkillsSrc -Directory | ForEach-Object {
    $target = Join-Path $LiveSkills $_.Name
    New-Item -ItemType Directory -Force -Path $target | Out-Null
    Copy-Item -Path (Join-Path $_.FullName "*") -Destination $target -Recurse -Force
    Write-Host "==> Synced skill $($_.Name)"
  }
} else {
  Write-Host "==> No repo skills at $SkillsSrc"
}

Write-Host "==> Left config.yaml unchanged (SOUL + skills copied)"

# Ensure .env has cloud base URL; never overwrite an existing key
$DotEnvPath = Join-Path $HermesHome ".env"
if (-not (Test-Path $DotEnvPath)) {
  if (Test-Path $DotEnvExample) {
    Copy-Item $DotEnvExample $DotEnvPath
    Write-Host "==> Created .env from example - set OLLAMA_API_KEY"
  } else {
    Write-Host "==> No .env example found; skipping .env create"
  }
} else {
  $envText = Get-Content $DotEnvPath -Raw
  if ($envText -notmatch "OLLAMA_BASE_URL\s*=") {
    Add-Content -Path $DotEnvPath -Value ""
    Add-Content -Path $DotEnvPath -Value "OLLAMA_BASE_URL=https://ollama.com/v1"
    Write-Host "==> Added OLLAMA_BASE_URL to .env"
  }
  Write-Host "==> Keeping existing .env (keys untouched)"
}

# ---------------------------------------------------------------------------
# Discord Rick identity - INSTALLED_PENDING_VERIFICATION only (NOT CURRENT).
# Atomic write + prior backup. Never restarts gateway. Never touches tokens.
# ---------------------------------------------------------------------------
function Write-DiscordRickIdentityInstalledAtomic {
  param(
    [Parameter(Mandatory = $true)][string]$HermesHomePath,
    [Parameter(Mandatory = $true)][string]$InstalledCommit
  )
  $idPath = Join-Path $HermesHomePath "DISCORD_RICK_IDENTITY.json"
  $stamp = Get-Date -Format "yyyyMMddHHmmss"
  $backupPath = $null
  if (Test-Path -LiteralPath $idPath) {
    $backupPath = "$idPath.bak.$stamp"
    Copy-Item -LiteralPath $idPath -Destination $backupPath -Force
  }
  $now = (Get-Date).ToUniversalTime().ToString("o")
  $identity = [ordered]@{
    schemaVersion = 2
    kind = "discord_rick_identity"
    installedCommit = $InstalledCommit
    commit = $InstalledCommit
    installedAt = $now
    identityRoot = $HermesHomePath
    model = "glm-5.3"
    provider = "ollama-cloud"
    activationState = "INSTALLED_PENDING_VERIFICATION"
    verifiedCommit = $null
    verifiedAt = $null
    gatewayVerification = $null
    source = "sync_hermes_install"
    autoUpdateAttempted = $false
    priorIdentityBackupPath = $backupPath
    updatedAt = $now
  }
  $json = ($identity | ConvertTo-Json -Depth 6)
  $tmp = "$idPath.tmp.$PID.$stamp"
  try {
    Set-Content -LiteralPath $tmp -Value $json -Encoding UTF8
    Move-Item -LiteralPath $tmp -Destination $idPath -Force
  } catch {
    if (Test-Path -LiteralPath $tmp) {
      Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue
    }
    throw $_
  }
  return [pscustomobject]@{
    Path = $idPath
    BackupPath = $backupPath
    ActivationState = "INSTALLED_PENDING_VERIFICATION"
    InstalledCommit = $InstalledCommit
  }
}

$DiscordIdentityPath = Join-Path $HermesHome "DISCORD_RICK_IDENTITY.json"
$DiscordIdentityWrite = $null
try {
  $DiscordIdentityWrite = Write-DiscordRickIdentityInstalledAtomic -HermesHomePath $HermesHome -InstalledCommit $CanonicalCommit
  Write-Host "==> Discord identity installed PENDING (NOT CURRENT) -> $($DiscordIdentityWrite.Path)"
  Write-Host "    activationState = INSTALLED_PENDING_VERIFICATION"
  Write-Host "    SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES = NO"
  Write-Host "    AUTO_GATEWAY_RESTART = NO"
} catch {
  Write-RickBlocked -Reason "DISCORD_IDENTITY_WRITE_FAILED" -Detail "$_"
}

# ---------------------------------------------------------------------------
# Control Center + scripts -> Windows runtime (destination only)
# Same-path fail-safe preserved: never copy staging onto itself as dest.
# ---------------------------------------------------------------------------
function Sync-ControlCenterFromStaging {
  param([string]$SourceRoot, [string]$DestRuntime)

  if (Test-SameRickPath -Left $SourceRoot -Right $DestRuntime) {
    Write-RickBlocked -Reason "SAME_PATH_COPY_REFUSED" -Detail "source equals destination"
  }

  $srcCc = Join-Path $SourceRoot "control-center"
  $dstCc = Join-Path $DestRuntime "control-center"
  $srcServer = Join-Path $srcCc "server.js"
  if (-not (Test-Path $srcServer)) {
    Write-RickBlocked -Reason "CONTROL_CENTER_SOURCE_MISSING" -Detail $srcServer
  }

  New-Item -ItemType Directory -Force -Path $dstCc | Out-Null
  New-Item -ItemType Directory -Force -Path (Join-Path $DestRuntime "scripts") | Out-Null

  foreach ($name in @("server.js", "package.json", "README.md", "SECURITY.md", ".gitignore")) {
    $s = Join-Path $srcCc $name
    if (Test-Path $s) {
      $d = Join-Path $dstCc $name
      if (Test-Path $d) {
        $stamp = Get-Date -Format "yyyyMMddHHmmss"
        Copy-Item $d ($d + ".bak." + $stamp) -Force -ErrorAction SilentlyContinue
      }
      Copy-Item $s $d -Force
    }
  }

  foreach ($dirName in @("lib", "migrations", "public")) {
    $sDir = Join-Path $srcCc $dirName
    $dDir = Join-Path $dstCc $dirName
    if (-not (Test-Path $sDir)) { continue }
    if (Test-Path $dDir) {
      Remove-Item -Path $dDir -Recurse -Force
    }
    Copy-Item -Path $sDir -Destination $dDir -Recurse -Force
  }

  $dstData = Join-Path $dstCc "data"
  New-Item -ItemType Directory -Force -Path $dstData | Out-Null

  $dstScripts = Join-Path $DestRuntime "scripts"
  foreach ($scriptName in @(
      "sync-hermes.ps1",
      "rick-canonical-sync.ps1",
      "start-control-center.ps1",
      "rick-status.ps1",
      "verify-ollama.ps1"
    )) {
    $sScript = Join-Path $SourceRoot "scripts\$scriptName"
    if (Test-Path $sScript) {
      $dScript = Join-Path $dstScripts $scriptName
      if (Test-SameRickPath -Left $sScript -Right $dScript) { continue }
      Copy-Item $sScript $dScript -Force
      Write-Host "==> Synced scripts\$scriptName -> Windows runtime"
    }
  }

  # Discord Windows verifier is REQUIRED. Prefer scripts/ (if archived later);
  # fall back to control-center/lib/ which is already in the A2 git archive allowlist.
  # Do not silently skip. Do not advertise install before existence check passes.
  $verifierDest = Join-Path $dstScripts "rick-discord-version-verify.ps1"
  $verifierCandidates = @(
    (Join-Path $SourceRoot "scripts\rick-discord-version-verify.ps1"),
    (Join-Path $SourceRoot "control-center\lib\rick-discord-version-verify.ps1")
  )
  $verifierSrc = $null
  foreach ($cand in $verifierCandidates) {
    if (Test-Path -LiteralPath $cand) {
      $verifierSrc = $cand
      break
    }
  }
  if (-not $verifierSrc) {
    Write-RickBlocked -Reason "DISCORD_VERIFIER_PACKAGING_MISSING" -Detail "rick-discord-version-verify.ps1 absent from staging (scripts/ and control-center/lib/). FALSE_VERIFIER_INSTALL_SUCCESS_ALLOWED = NO"
  }
  if (-not (Test-SameRickPath -Left $verifierSrc -Right $verifierDest)) {
    Copy-Item -LiteralPath $verifierSrc -Destination $verifierDest -Force
  }
  if (-not (Test-Path -LiteralPath $verifierDest)) {
    Write-RickBlocked -Reason "DISCORD_VERIFIER_INSTALL_FAILED" -Detail ("missing after copy: " + $verifierDest)
  }
  $verifierRaw = Get-Content -LiteralPath $verifierDest -Raw -ErrorAction Stop
  if ($verifierRaw -notmatch 'REQUIRES_GIT_CHECKOUT = NO' -or $verifierRaw -notmatch 'REQUIRES_TOKEN = NO' -or $verifierRaw -notmatch 'NETWORK_REQUIRED = NO') {
    Write-RickBlocked -Reason "DISCORD_VERIFIER_INSTALL_INVALID" -Detail $verifierDest
  }
  Write-Host "==> Synced scripts\rick-discord-version-verify.ps1 -> Windows runtime"
  Write-Host "    WINDOWS_DISCORD_VERIFIER_INSTALLED = YES"
  Write-Host "    VERIFIER_INSTALL_EXISTENCE_CHECK = YES"
  Write-Host "    verifierSource = $verifierSrc"
  Write-Host "    verifierPath = $verifierDest"
  $script:DiscordVerifierInstalledPath = $verifierDest

  # Discord live activation tool is REQUIRED (Windows-safe promote path).
  $activateDest = Join-Path $dstScripts "rick-discord-live-activate.ps1"
  $activateCandidates = @(
    (Join-Path $SourceRoot "scripts\rick-discord-live-activate.ps1"),
    (Join-Path $SourceRoot "control-center\lib\rick-discord-live-activate.ps1")
  )
  $activateSrc = $null
  foreach ($cand in $activateCandidates) {
    if (Test-Path -LiteralPath $cand) {
      $activateSrc = $cand
      break
    }
  }
  if (-not $activateSrc) {
    Write-RickBlocked -Reason "DISCORD_LIVE_ACTIVATION_TOOL_PACKAGING_MISSING" -Detail "rick-discord-live-activate.ps1 absent from staging (scripts/ and control-center/lib/)"
  }
  if (-not (Test-SameRickPath -Left $activateSrc -Right $activateDest)) {
    Copy-Item -LiteralPath $activateSrc -Destination $activateDest -Force
  }
  if (-not (Test-Path -LiteralPath $activateDest)) {
    Write-RickBlocked -Reason "DISCORD_LIVE_ACTIVATION_TOOL_INSTALL_FAILED" -Detail ("missing after copy: " + $activateDest)
  }
  $activateRaw = Get-Content -LiteralPath $activateDest -Raw -ErrorAction Stop
  if ($activateRaw -notmatch 'REQUIRES_GIT = NO' -or $activateRaw -notmatch 'REQUIRES_TOKEN = NO' -or $activateRaw -notmatch 'SENDS_MESSAGES = NO' -or $activateRaw -notmatch 'hermes gateway restart' -or $activateRaw -notmatch 'RAW_PROCESS_KILL_NORMAL_PATH = NO') {
    Write-RickBlocked -Reason "DISCORD_LIVE_ACTIVATION_TOOL_INSTALL_INVALID" -Detail $activateDest
  }
  Write-Host "==> Synced scripts\rick-discord-live-activate.ps1 -> Windows runtime"
  Write-Host "    WINDOWS_LIVE_ACTIVATION_TOOL_INSTALLED = YES"
  Write-Host "    LIVE_ACTIVATION_TOOL_EXISTENCE_CHECK = YES"
  Write-Host "    activateSource = $activateSrc"
  Write-Host "    activatePath = $activateDest"
  $script:DiscordLiveActivateInstalledPath = $activateDest

  Write-Host "==> Control Center runtime synced -> $dstCc"
  Write-Host "    (preserved data\; skipped secrets, node_modules, tests, logs)"
  return $true
}

$ControlCenterSynced = $false
$ControlCenterSamePathSkip = $false
try {
  Sync-ControlCenterFromStaging -SourceRoot $Root -DestRuntime $WindowsRuntime | Out-Null
  $ControlCenterSynced = $true
  Write-Host "==> WINDOWS_CONTROL_CENTER_PATH = $(Join-Path $WindowsRuntime 'control-center')"
} catch {
  Write-RickBlocked -Reason "CONTROL_CENTER_SYNC_FAILED" -Detail "$_"
}

# Post-install hash check for CC server.js
$dstServer = Join-Path $WindowsRuntime "control-center\server.js"
$srcServer2 = Join-Path $Root "control-center\server.js"
if ((Test-Path $dstServer) -and (Test-Path $srcServer2)) {
  $h1 = (Get-FileHash -LiteralPath $srcServer2 -Algorithm SHA256).Hash
  $h2 = (Get-FileHash -LiteralPath $dstServer -Algorithm SHA256).Hash
  if ($h1 -ne $h2) {
    Write-RickBlocked -Reason "POST_INSTALL_HASH_MISMATCH" -Detail "control-center/server.js"
  }
}

# ---------------------------------------------------------------------------
# Runtime sync manifest v2 LAST (only after verification)
# ---------------------------------------------------------------------------
function Get-ActivePhaseCurrentLine {
  param([string]$RepoRoot)
  $phasePath = Join-Path $RepoRoot "rick\ACTIVE-PHASE.md"
  if (-not (Test-Path $phasePath)) { return "unknown" }
  $hit = Select-String -Path $phasePath -Pattern '^\*\*Current:' | Select-Object -First 1
  if ($hit) { return $hit.Line.Trim() }
  return "unknown"
}

$ActivePhaseLine = Get-ActivePhaseCurrentLine -RepoRoot $Root
$soulOk = [bool](Test-Path (Join-Path $HermesHome "SOUL.md"))
$ccOk = [bool](Test-Path (Join-Path $WindowsRuntime "control-center\server.js"))

# Immutable Stage 605 certification snapshot (display-only; no re-ACCEPT).
# Prefer source snapshot shipped under control-center/lib (already in sync payload).
$TenantCert = $null
$tenantSnapCandidates = @(
  (Join-Path $Root "control-center\lib\tenant-isolation-cert-snapshot.json"),
  (Join-Path $Root "rick\reviews\rick-tenant-isolation-verification-stage1\GAP_04_TENANT_ISOLATION_ACCEPTANCE_STATE.json")
)
foreach ($snapCand in $tenantSnapCandidates) {
  if (-not (Test-Path -LiteralPath $snapCand)) { continue }
  try {
    $rawSnap = Get-Content -LiteralPath $snapCand -Raw -Encoding UTF8
    if ($rawSnap.Length -gt 0 -and [int][char]$rawSnap[0] -eq 0xFEFF) {
      $rawSnap = $rawSnap.Substring(1)
    }
    $parsedSnap = $rawSnap | ConvertFrom-Json
    $okSnap = $false
    if ($parsedSnap.schemaVersion -eq 1 -and $parsedSnap.tenantIsolationVerified -eq "YES" -and $parsedSnap.acceptStatus -eq "APPROVED" -and $parsedSnap.finalAcceptance -eq "ISSUED") {
      $okSnap = $true
    }
    if ($okSnap) {
      $TenantCert = [ordered]@{
        schemaVersion = 1
        kind = "tenant_isolation_certification_snapshot"
        sourcePath = "rick/reviews/rick-tenant-isolation-verification-stage1/GAP_04_TENANT_ISOLATION_ACCEPTANCE_STATE.json"
        tenantIsolationVerified = "YES"
        acceptStatus = "APPROVED"
        finalAcceptance = "ISSUED"
        walls = @{
          BUSINESS_OPERATIONS_GATE = "CLOSED"
          LIVE_AUTHORITY_DECISION_D = "NOT_AUTHORIZED"
          MULTI_AGENT_SYSTEM_COMPLETION_STARTED = "NO"
          AUTHORITY_EXPANSION = "NO"
          LIVE_SECRET_ROTATION = "NO"
        }
        TENANT_ISOLATION_ACCEPT_REEXECUTED = "NO"
        TENANT_ISOLATION_CERTIFICATION_MUTATION = "NO"
      }
      Write-Host "==> Embedded tenant isolation certification snapshot into runtime sync manifest"
      break
    }
  } catch {
    Write-Host "WARN: could not read tenant isolation certification candidate $snapCand : $_"
  }
}

$compCurrent = "YES"
$Manifest = [ordered]@{
  schemaVersion        = 2
  stage                = "CANONICAL_REPO_RUNTIME_INTEGRATION"
  syncedAt             = (Get-Date).ToUniversalTime().ToString("o")
  syncToolVersion      = $SyncToolVersion
  canonicalRepo        = $CanonicalRepo
  canonicalCommit      = $CanonicalCommit
  brainHead            = $CanonicalCommit
  repoRoot             = $Root
  hermesHome           = $HermesHome
  windowsRuntime       = $WindowsRuntime
  controlCenterSynced  = $ControlCenterSynced
  controlCenterSamePathSkip = $ControlCenterSamePathSkip
  activePhaseLine      = $ActivePhaseLine
  soulInstalled        = $soulOk
  payloadHashes        = $payloadHashes
  windowsRuntimeStatus = @{ commit = $CanonicalCommit; current = $compCurrent; path = $WindowsRuntime }
  hermesStatus         = @{ commit = $CanonicalCommit; current = $compCurrent; path = $HermesHome }
  controlCenterStatus  = @{ commit = $CanonicalCommit; current = $(if ($ccOk) { "YES" } else { "NO" }); path = (Join-Path $WindowsRuntime "control-center") }
  # Discord: installed commit may be known; current stays UNKNOWN until live gateway verification.
  discordStatus        = @{
    commit = $(if ($DiscordIdentityWrite) { $DiscordIdentityWrite.InstalledCommit } else { "UNKNOWN" })
    current = "UNKNOWN"
    path = $DiscordIdentityPath
    reason = "INSTALLED_PENDING_GATEWAY_VERIFICATION"
    activationState = "INSTALLED_PENDING_VERIFICATION"
  }
  tenantIsolationCertificationRef = "rick/reviews/rick-tenant-isolation-verification-stage1"
  walls = @{
    BUSINESS_OPERATIONS_GATE = "CLOSED"
    LIVE_AUTHORITY_DECISION_D = "NOT_AUTHORIZED"
    MULTI_AGENT_SYSTEM_COMPLETION_STARTED = "NO"
    AUTHORITY_EXPANSION = "NO"
    LIVE_SECRET_ROTATION = "NO"
  }
  gitPullAllowedInWindowsRuntime = $false
}
if ($null -ne $TenantCert) {
  $Manifest["tenantIsolationCertification"] = $TenantCert
}
$ManifestJson = ($Manifest | ConvertTo-Json -Depth 6)
foreach ($manifestDest in @($WindowsRuntime, $HermesHome)) {
  try {
    New-Item -ItemType Directory -Force -Path $manifestDest | Out-Null
    $manifestPath = Join-Path $manifestDest "RICK_RUNTIME_SYNC_MANIFEST.json"
    Set-Content -Path $manifestPath -Value $ManifestJson -Encoding UTF8
    Write-Host "==> Wrote runtime sync manifest -> $manifestPath"
  } catch {
    Write-Host "WARN: could not write runtime sync manifest to $manifestDest : $_"
  }
}

# Mirror the SAME schema-v2 manifest into the WSL canonical runtime so Control
# Center (RICK_ROOT=/home/omni/rick-canonical-runtime) can read it without
# LOCALAPPDATA / RICK_WINDOWS_RUNTIME. Do not invent a separate schema.
$WslCanonicalRuntime = if ($env:RICK_WSL_CANONICAL_RUNTIME) {
  $env:RICK_WSL_CANONICAL_RUNTIME
} else {
  "/home/omni/rick-canonical-runtime"
}
$WslDistro = if ($env:RICK_WSL_DISTRO) { $env:RICK_WSL_DISTRO } else { "Ubuntu" }
$WinManifestForWsl = Join-Path $WindowsRuntime "RICK_RUNTIME_SYNC_MANIFEST.json"
if (Test-Path -LiteralPath $WinManifestForWsl) {
  try {
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    $wslSrc = $null
    $wslPathProbe = & wsl.exe -d $WslDistro -e wslpath -a $WinManifestForWsl 2>$null
    $wslPathCode = $LASTEXITCODE
    if ($null -eq $wslPathCode) { $wslPathCode = -1 } else { $wslPathCode = [int]$wslPathCode }
    if ($wslPathCode -eq 0 -and $wslPathProbe) {
      $wslSrc = ([string]$wslPathProbe).Trim()
    }
    if ($wslSrc) {
      & wsl.exe -d $WslDistro -e mkdir -p $WslCanonicalRuntime | Out-Null
      $wslManifestPath = ($WslCanonicalRuntime.TrimEnd('/') + "/RICK_RUNTIME_SYNC_MANIFEST.json")
      & wsl.exe -d $WslDistro -e cp -f $wslSrc $wslManifestPath | Out-Null
      $cpCode = $LASTEXITCODE
      if ($null -eq $cpCode) { $cpCode = -1 } else { $cpCode = [int]$cpCode }
      if ($cpCode -eq 0) {
        Write-Host "==> Wrote runtime sync manifest -> $wslManifestPath (WSL canonical runtime mirror)"
      } else {
        Write-Host "WARN: could not mirror runtime sync manifest to WSL path $wslManifestPath (cp exit=$cpCode)"
      }
    } else {
      Write-Host "WARN: could not resolve Windows manifest path via wslpath for WSL mirror"
    }
  } catch {
    Write-Host "WARN: could not mirror runtime sync manifest to WSL canonical runtime: $_"
  } finally {
    if ($null -ne $prevEap) { $ErrorActionPreference = $prevEap }
  }
}

$DiscordVerifierPath = Join-Path $WindowsRuntime "scripts\rick-discord-version-verify.ps1"
if (-not (Test-Path -LiteralPath $DiscordVerifierPath)) {
  Write-RickBlocked -Reason "DISCORD_VERIFIER_INSTALL_FAILED" -Detail ("post-sync existence check failed: " + $DiscordVerifierPath + " MISSING_REQUIRED_VERIFIER_FAILS_SYNC = YES")
}
$DiscordLiveActivatePath = Join-Path $WindowsRuntime "scripts\rick-discord-live-activate.ps1"
if (-not (Test-Path -LiteralPath $DiscordLiveActivatePath)) {
  Write-RickBlocked -Reason "DISCORD_LIVE_ACTIVATION_TOOL_INSTALL_FAILED" -Detail ("post-sync existence check failed: " + $DiscordLiveActivatePath)
}

Write-Host ""
Write-Host "SYNC_RESULT = PASS"
Write-Host "CANONICAL_COMMIT = $CanonicalCommit"
Write-Host "Done. Desktop folder is DESTINATION only - not a Git checkout (do not git pull there)."
Write-Host "Future syncs: powershell -ExecutionPolicy Bypass -File `"$env:LOCALAPPDATA\Rick\rick-canonical-sync.ps1`""
Write-Host ""
Write-Host "Discord Rick identity: INSTALLED_PENDING_VERIFICATION (NOT CURRENT)"
Write-Host "Discord Rick version verify (fail-closed; no auto-update): PENDING != CURRENT"
Write-Host "Discord auto-update = NO | gateway restart = NO | live activation = NOT_THIS_RUN"
Write-Host "WINDOWS_DISCORD_VERIFIER_INSTALLED = YES"
Write-Host "VERIFIER_INSTALL_EXISTENCE_CHECK = YES"
Write-Host "FALSE_VERIFIER_INSTALL_SUCCESS_ALLOWED = NO"
Write-Host "WINDOWS_LIVE_ACTIVATION_TOOL_INSTALLED = YES"
Write-Host "Windows-safe verifier (no git checkout required; file verified present):"
Write-Host "  powershell -ExecutionPolicy Bypass -File `"$DiscordVerifierPath`""
Write-Host "  reads manifest expected commit + Hermes identity (no token / no network)"
Write-Host "Windows live activation (SEPARATE authorization; do not run unless authorized):"
Write-Host "  powershell -ExecutionPolicy Bypass -File `"$DiscordLiveActivatePath`""
Write-Host "  controlled hermes gateway restart + evidence-backed CURRENT promotion (no Discord messages)"
