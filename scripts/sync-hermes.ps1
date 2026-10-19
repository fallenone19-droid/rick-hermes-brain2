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

# PS 5.1 Set-Content -Encoding UTF8 writes a BOM. Electron / Node JSON.parse
# rejects BOM unless stripped. App-read JSON must be UTF-8 no BOM.
function Write-RickUtf8NoBomFile {
  param(
    [Parameter(Mandatory = $true)][string]$LiteralPath,
    [Parameter(Mandatory = $true)][string]$Content
  )
  $dir = Split-Path -Parent $LiteralPath
  if ($dir -and -not (Test-Path -LiteralPath $dir)) {
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
  }
  $text = [string]$Content
  if (-not $text.EndsWith("`n")) { $text = $text + "`n" }
  $utf8 = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($LiteralPath, $text, $utf8)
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
$assertDesktopGit = Join-Path $PSScriptRoot "rick-assert-not-desktop-git-repo.ps1"
if (Test-Path -LiteralPath $assertDesktopGit) {
  . $assertDesktopGit
  try {
    Assert-RickNotDesktopGitRepo -Path $CanonicalRepo
  } catch {
    Write-RickBlocked -Reason "DESKTOP_PATH_NOT_GIT_REPO" -Detail ("RICK_CANONICAL_LINUX_REPO must not be Desktop runtime: " + $CanonicalRepo)
  }
} else {
  $deskProbe = $CanonicalRepo.Trim().ToLowerInvariant() -replace '\\', '/'
  if (
    $deskProbe -eq '/mnt/c/users/falle/onedrive/desktop/rick-hermes-brain' -or
    $deskProbe -match 'onedrive/desktop/rick-hermes-brain'
  ) {
    Write-RickBlocked -Reason "DESKTOP_PATH_NOT_GIT_REPO" -Detail ("RICK_CANONICAL_LINUX_REPO must not be Desktop runtime: " + $CanonicalRepo)
  }
}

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
$LastGood = Join-Path $HermesHome "rick-last-good-scripts"
if (Test-Path -LiteralPath (Join-Path $HermesHome "scripts")) {
  if (Test-Path -LiteralPath $LastGood) { Remove-Item -LiteralPath $LastGood -Recurse -Force }
  Copy-Item -LiteralPath (Join-Path $HermesHome "scripts") -Destination $LastGood -Recurse -Force
}
$WindowsRuntime = if ($env:RICK_WINDOWS_RUNTIME) {
  $env:RICK_WINDOWS_RUNTIME
} else {
  "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
}
$SkillsSrc = Join-Path $Root ".hermes\skills"
$PluginsSrc = Join-Path $Root ".hermes\plugins"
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

# Hermes plugins (loaded by hermes gateway restart) - Rick human-gate Discord component handler.
# Candidate order matters for bootstrap chicken-egg: permanent AppData rick-canonical-sync.ps1
# may still be an older allowlist that exports control-center/lib but not .hermes/plugins.
# Prefer staged .hermes/plugins; fall back to control-center/lib twin (always on A2 allowlist).
$LivePlugins = Join-Path $HermesHome "plugins"
New-Item -ItemType Directory -Force -Path $LivePlugins | Out-Null
$RickHgPluginDst = Join-Path $LivePlugins "rick-human-gate-discord"
$RickHgPluginCandidates = @(
  (Join-Path $PluginsSrc "rick-human-gate-discord"),
  (Join-Path $Root "control-center\lib\rick-human-gate-discord")
)
$RickHgPluginSrc = $null
foreach ($cand in $RickHgPluginCandidates) {
  if (Test-Path -LiteralPath $cand) {
    $RickHgPluginSrc = $cand
    break
  }
}
if (-not $RickHgPluginSrc) {
  Write-RickBlocked -Reason "RICK_HUMAN_GATE_DISCORD_PLUGIN_PACKAGING_MISSING" -Detail ("absent from staging candidates: " + ($RickHgPluginCandidates -join " | "))
}
New-Item -ItemType Directory -Force -Path $RickHgPluginDst | Out-Null
Copy-Item -Path (Join-Path $RickHgPluginSrc "*") -Destination $RickHgPluginDst -Recurse -Force
$handlerPy = Join-Path $RickHgPluginDst "handler.py"
$initPy = Join-Path $RickHgPluginDst "__init__.py"
$manifest = Join-Path $RickHgPluginDst "plugin.yaml"
if (-not (Test-Path $handlerPy) -or -not (Test-Path $initPy) -or -not (Test-Path $manifest)) {
  Write-RickBlocked -Reason "RICK_HUMAN_GATE_DISCORD_PLUGIN_INSTALL_INVALID" -Detail $RickHgPluginDst
}
$handlerRaw = Get-Content -LiteralPath $handlerPy -Raw -ErrorAction Stop
if ($handlerRaw -notmatch 'RICK_HUMAN_GATE_DISCORD_COMPONENT_HANDLER_V1' -or $handlerRaw -notmatch 'on_interaction' -or $handlerRaw -notmatch 'rick_hg:') {
  Write-RickBlocked -Reason "RICK_HUMAN_GATE_DISCORD_PLUGIN_HANDLER_MARKERS_MISSING" -Detail $handlerPy
}
Write-Host "==> Synced Hermes plugin rick-human-gate-discord"
Write-Host "    WINDOWS_HUMAN_GATE_DISCORD_PLUGIN_INSTALLED = YES"
Write-Host "    HANDLER_SOURCE_FILE = handler.py"
Write-Host "    HANDLER_PACKAGED = YES"
# WC-B07: install-time copy is NOT proof the running gateway loaded the handler
Write-Host "    HANDLER_INSTALLED_PENDING_GATEWAY_LOAD = YES"
Write-Host "    HANDLER_REGISTERED_IN_RUNNING_GATEWAY_PATH = NO (requires hermes gateway restart + activate probe)"
Write-Host "    pluginSource = $RickHgPluginSrc"
Write-Host "    WINDOWS_INSTALL_PAYLOAD_CONTAINS_PLUGIN = YES"

# Durable human-gate store directory only.
# Unverified bulk gate copy REMOVED - dynamic gates materialize via live-dispatch
# pre-dispatch path (RICK_RUNTIME_GATE_MATERIALIZER_V2) with source provenance + atomic write.
# NO_GENERIC_FILE_WRITE_AUTHORITY / SOURCE_PATH_ALLOWLIST_ENFORCED
$GateStoreDst = Join-Path $HermesHome "rick-discord-human-gates"
New-Item -ItemType Directory -Force -Path $GateStoreDst | Out-Null
$gateCopyCount = 0
Write-Host "==> Ensured rick-discord-human-gates store at $GateStoreDst"
Write-Host "    WINDOWS_RUNTIME_GATE_STORE_MATERIALIZED_COUNT = $gateCopyCount"
Write-Host "    WINDOWS_RUNTIME_GATE_STORE_BULK_COPY = DISABLED"
Write-Host "    WINDOWS_RUNTIME_GATE_MATERIALIZE_DEFERRED_TO_PRE_DISPATCH = YES"
Write-Host "    PRE_DISPATCH_REQUIRES_RUNTIME_GATE = YES"

# Status reconcile ONLY: push CONSUMED/STALE/DENIED/CANCELLED from trusted source
# onto existing Windows runtime copies. Never bulk-mint PENDING gates.
$GateReconcileCandidates = @(
  (Join-Path $Root "scripts\rick-discord-human-gate-runtime-reconcile.ps1"),
  (Join-Path $Root "control-center\lib\rick-discord-human-gate-runtime-reconcile.ps1")
)
$GateReconcilePs1 = $null
foreach ($cand in $GateReconcileCandidates) {
  if (Test-Path -LiteralPath $cand) { $GateReconcilePs1 = $cand; break }
}
if (-not $GateReconcilePs1) {
  Write-RickBlocked -Reason "GATE_RUNTIME_RECONCILE_PACKAGING_MISSING" -Detail ("absent from staging: " + ($GateReconcileCandidates -join " | "))
}
$reconcileDest = Join-Path (Join-Path $WindowsRuntime "scripts") "rick-discord-human-gate-runtime-reconcile.ps1"
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $reconcileDest) | Out-Null
if (-not (Test-SameRickPath -Left $GateReconcilePs1 -Right $reconcileDest)) {
  Copy-Item -LiteralPath $GateReconcilePs1 -Destination $reconcileDest -Force
}
if (-not (Test-Path -LiteralPath $reconcileDest)) {
  Write-RickBlocked -Reason "GATE_RUNTIME_RECONCILE_INSTALL_FAILED" -Detail ("missing after copy: " + $reconcileDest)
}
Write-Host "==> Reconciling Windows runtime gate terminal status (no bulk copy)"
$WslDistroForGates = if ($env:RICK_WSL_DISTRO) { $env:RICK_WSL_DISTRO } else { "Ubuntu" }
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File $reconcileDest `
  -HermesHome $HermesHome `
  -WindowsRuntime $WindowsRuntime `
  -DesktopRoot $WindowsRuntime `
  -SourceRoot $Root `
  -CanonicalLinuxRepo $CanonicalRepo `
  -Distro $WslDistroForGates
if ($LASTEXITCODE -ne 0) {
  Write-RickBlocked -Reason "GATE_RUNTIME_RECONCILE_FAILED" -Detail ("exit=" + $LASTEXITCODE + " script=" + $reconcileDest)
}
Write-Host "    WINDOWS_RUNTIME_GATE_STATUS_RECONCILE = PASS"
Write-Host "    WINDOWS_RUNTIME_GATE_STORE_BULK_COPY = DISABLED"

# ---------------------------------------------------------------------------
# Surgical Hermes plugin enablement (plugins.enabled opt-in allow-list).
# Schema: plugins.enabled: [<name>]  (YAML list; deny-list plugins.disabled wins).
# Install copies plugin files under %LOCALAPPDATA%\hermes\plugins\ but Hermes
# will not load general plugins until explicitly enabled in config.yaml.
# Does NOT restart gateway. Does NOT set Discord CURRENT. Activation only.
# ---------------------------------------------------------------------------
$ConfigYamlPath = Join-Path $HermesHome "config.yaml"
$EnablePluginCandidates = @(
  (Join-Path $Root "scripts\rick-hermes-enable-user-plugin.py"),
  (Join-Path $Root "control-center\lib\rick-hermes-enable-user-plugin.py")
)
$EnablePluginPy = $null
foreach ($cand in $EnablePluginCandidates) {
  if (Test-Path -LiteralPath $cand) {
    $EnablePluginPy = $cand
    break
  }
}
if (-not $EnablePluginPy) {
  Write-RickBlocked -Reason "PLUGIN_ENABLEMENT_HELPER_PACKAGING_MISSING" -Detail ("absent from staging candidates: " + ($EnablePluginCandidates -join " | "))
}
if (-not (Test-Path -LiteralPath $ConfigYamlPath)) {
  Write-RickBlocked -Reason "HERMES_CONFIG_YAML_MISSING" -Detail $ConfigYamlPath
}

function Resolve-RickPythonForPluginEnablement {
  $cands = New-Object System.Collections.Generic.List[string]
  if ($env:HERMES_PYTHON -and (Test-Path -LiteralPath $env:HERMES_PYTHON)) {
    [void]$cands.Add($env:HERMES_PYTHON)
  }
  $hermesVenv = Join-Path $HermesHome "venv\Scripts\python.exe"
  if (Test-Path -LiteralPath $hermesVenv) { [void]$cands.Add($hermesVenv) }
  foreach ($p in @(
      "C:\hermes\hermes-agent\venv\Scripts\python.exe",
      "C:\hermes\hermes-agent\.venv\Scripts\python.exe"
    )) {
    if (Test-Path -LiteralPath $p) { [void]$cands.Add($p) }
  }
  foreach ($name in @("py", "python", "python3")) {
    $cmd = Get-Command $name -ErrorAction SilentlyContinue
    if ($cmd -and $cmd.Source) { [void]$cands.Add($cmd.Source) }
  }
  foreach ($c in $cands) {
    if (-not $c) { continue }
    try {
      if ($c -match '(?i)[\\/]py\.exe$') {
        $probe = & $c -3 -c "import yaml; print('OK')" 2>$null
      } else {
        $probe = & $c -c "import yaml; print('OK')" 2>$null
      }
      if ($LASTEXITCODE -eq 0 -and ("$probe" -match 'OK')) {
        return $c
      }
    } catch { }
  }
  return $null
}

$pyForEnable = Resolve-RickPythonForPluginEnablement
if (-not $pyForEnable) {
  Write-RickBlocked -Reason "PYTHON_PYYAML_FOR_PLUGIN_ENABLEMENT_MISSING" -Detail "Need Python with PyYAML to surgically update plugins.enabled"
}

$enableArgList = New-Object System.Collections.Generic.List[string]
if ($pyForEnable -match '(?i)[\\/]py\.exe$') {
  [void]$enableArgList.Add("-3")
}
[void]$enableArgList.Add($EnablePluginPy)
[void]$enableArgList.Add("--config")
[void]$enableArgList.Add($ConfigYamlPath)
[void]$enableArgList.Add("--plugin")
[void]$enableArgList.Add("rick-human-gate-discord")

$prevEap = $ErrorActionPreference
$ErrorActionPreference = "Continue"
$enableOut = & $pyForEnable @($enableArgList.ToArray()) 2>&1
$enableExit = $LASTEXITCODE
$ErrorActionPreference = $prevEap
$enableText = (($enableOut | ForEach-Object { "$_" }) -join "`n")
if ($enableText) {
  Write-Host $enableText
}
if ($enableExit -ne 0) {
  Write-RickBlocked -Reason "PLUGIN_ENABLEMENT_CONFIG_UPDATE_FAILED" -Detail ("exit=$enableExit helper=$EnablePluginPy config=$ConfigYamlPath")
}
if ($enableText -notmatch 'CONFIG_SCHEMA=plugins\.enabled' -or $enableText -notmatch 'SECRETS_UNTOUCHED=YES' -or $enableText -notmatch 'POST_WRITE_VERIFY=PASS') {
  Write-RickBlocked -Reason "PLUGIN_ENABLEMENT_CONFIG_UPDATE_INVALID" -Detail $enableText
}
Write-Host "==> Ensured plugins.enabled contains rick-human-gate-discord (surgical config update)"
Write-Host "    CONFIG_SCHEMA = plugins.enabled"
Write-Host "    CONFIG_FILE_TARGET = $ConfigYamlPath"
Write-Host "    PLUGIN_NAME = rick-human-gate-discord"
Write-Host "    PLUGIN_PATH = %LOCALAPPDATA%\hermes\plugins\rick-human-gate-discord"
Write-Host "    UNRELATED_CONFIG_PRESERVED = YES"
Write-Host "    SECRETS_UNTOUCHED = YES"
Write-Host "    SYNC_SETS_DISCORD_CURRENT = NO"
Write-Host "    SYNC_RESTARTS_GATEWAY = NO"
Write-Host "    WHOLESALE_CONFIG_TEMPLATE_OVERWRITE = NO"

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
    Write-RickUtf8NoBomFile -LiteralPath $tmp -Content $json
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
  # RICK_INSTALLED_COMMIT.txt is written only after SYNC_RESULT=PASS (end of this script).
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

  # Post-approve auto-sync (Michael never pastes post-land blocks).
  $autoSyncDest = Join-Path $dstScripts "rick-post-approve-auto-sync.ps1"
  $autoSyncCandidates = @(
    (Join-Path $SourceRoot "scripts\rick-post-approve-auto-sync.ps1"),
    (Join-Path $SourceRoot "control-center\lib\rick-post-approve-auto-sync.ps1")
  )
  $autoSyncSrc = $null
  foreach ($cand in $autoSyncCandidates) {
    if (Test-Path -LiteralPath $cand) { $autoSyncSrc = $cand; break }
  }
  if (-not $autoSyncSrc) {
    Write-RickBlocked -Reason "POST_APPROVE_AUTO_SYNC_PACKAGING_MISSING" -Detail "rick-post-approve-auto-sync.ps1 absent from staging"
  }
  if (-not (Test-SameRickPath -Left $autoSyncSrc -Right $autoSyncDest)) {
    Copy-Item -LiteralPath $autoSyncSrc -Destination $autoSyncDest -Force
  }
  if (-not (Test-Path -LiteralPath $autoSyncDest)) {
    Write-RickBlocked -Reason "POST_APPROVE_AUTO_SYNC_INSTALL_FAILED" -Detail ("missing after copy: " + $autoSyncDest)
  }
  $autoSyncRaw = Get-Content -LiteralPath $autoSyncDest -Raw -ErrorAction Stop
  if ($autoSyncRaw -notmatch 'RICK_POST_APPROVE_AUTO_SYNC_V1' -or $autoSyncRaw -notmatch 'MICHAEL_POST_LAND_BLOCK_REQUIRED=NO' -or $autoSyncRaw -notmatch 'NO_HOST_OVERLAY' -or $autoSyncRaw -notmatch 'ACTIVATION_COMMIT_SOURCE=RICK_INSTALLED_COMMIT_AFTER_SYNC' -or $autoSyncRaw -notmatch 'EXPECTED_COMMIT_IGNORED_NOT_INSTALLED') {
    Write-RickBlocked -Reason "POST_APPROVE_AUTO_SYNC_INSTALL_INVALID" -Detail $autoSyncDest
  }
  Write-Host "==> Synced scripts\rick-post-approve-auto-sync.ps1 -> Windows runtime"
  Write-Host "    WINDOWS_POST_APPROVE_AUTO_SYNC_INSTALLED = YES"
  Write-Host "    RICK_POST_APPROVE_AUTO_SYNC_V1 = YES"

  # Rick auto-dispatch (dispatch only — never merge/approve).
  $autoDispatchDest = Join-Path $dstScripts "rick-discord-auto-dispatch-gates.ps1"
  $autoDispatchCandidates = @(
    (Join-Path $SourceRoot "scripts\rick-discord-auto-dispatch-gates.ps1"),
    (Join-Path $SourceRoot "control-center\lib\rick-discord-auto-dispatch-gates.ps1")
  )
  $autoDispatchSrc = $null
  foreach ($cand in $autoDispatchCandidates) {
    if (Test-Path -LiteralPath $cand) { $autoDispatchSrc = $cand; break }
  }
  if ($autoDispatchSrc) {
    if (-not (Test-SameRickPath -Left $autoDispatchSrc -Right $autoDispatchDest)) {
      Copy-Item -LiteralPath $autoDispatchSrc -Destination $autoDispatchDest -Force
    }
    Write-Host "==> Synced scripts\rick-discord-auto-dispatch-gates.ps1 -> Windows runtime"
    Write-Host "    WINDOWS_GATE_AUTO_DISPATCH_INSTALLED = YES"
  } else {
    Write-Host "    WINDOWS_GATE_AUTO_DISPATCH_INSTALLED = NO (optional until tip synced)"
  }

  # Auto-dispatch planner WSL helper (RESULT JSON single-file capture).
  $plannerWslDest = Join-Path $dstScripts "rick-discord-auto-dispatch-planner-wsl.sh"
  $plannerWslCandidates = @(
    (Join-Path $SourceRoot "scripts\rick-discord-auto-dispatch-planner-wsl.sh"),
    (Join-Path $SourceRoot "control-center\lib\rick-discord-auto-dispatch-planner-wsl.sh")
  )
  $plannerWslSrc = $null
  foreach ($cand in $plannerWslCandidates) {
    if (Test-Path -LiteralPath $cand) { $plannerWslSrc = $cand; break }
  }
  if ($plannerWslSrc) {
    if (-not (Test-SameRickPath -Left $plannerWslSrc -Right $plannerWslDest)) {
      Copy-Item -LiteralPath $plannerWslSrc -Destination $plannerWslDest -Force
    }
    Write-Host "==> Synced scripts\rick-discord-auto-dispatch-planner-wsl.sh -> Windows runtime"
    Write-Host "    WINDOWS_GATE_AUTO_DISPATCH_PLANNER_WSL_INSTALLED = YES"
  } else {
    Write-Host "    WINDOWS_GATE_AUTO_DISPATCH_PLANNER_WSL_INSTALLED = NO (optional until tip synced)"
  }

  # Gates git-ref poll (1-minute schtasks; notification/dispatch only).
  $gatesRefPollDest = Join-Path $dstScripts "rick-gates-ref-poll.ps1"
  $gatesRefPollCandidates = @(
    (Join-Path $SourceRoot "scripts\rick-gates-ref-poll.ps1"),
    (Join-Path $SourceRoot "control-center\lib\rick-gates-ref-poll.ps1")
  )
  $gatesRefPollSrc = $null
  foreach ($cand in $gatesRefPollCandidates) {
    if (Test-Path -LiteralPath $cand) { $gatesRefPollSrc = $cand; break }
  }
  if ($gatesRefPollSrc) {
    if (-not (Test-SameRickPath -Left $gatesRefPollSrc -Right $gatesRefPollDest)) {
      Copy-Item -LiteralPath $gatesRefPollSrc -Destination $gatesRefPollDest -Force
    }
    Write-Host "==> Synced scripts\rick-gates-ref-poll.ps1 -> Windows runtime"
    Write-Host "    WINDOWS_GATES_REF_POLL_INSTALLED = YES"
  } else {
    Write-Host "    WINDOWS_GATES_REF_POLL_INSTALLED = NO (optional until tip synced)"
  }

  # Nightly backup (Hermes + CC app.db + training dataset; 14-day retention).
  $nightlyBackupDest = Join-Path $dstScripts "rick-nightly-backup.ps1"
  $nightlyBackupCandidates = @(
    (Join-Path $SourceRoot "scripts\rick-nightly-backup.ps1"),
    (Join-Path $SourceRoot "control-center\lib\rick-nightly-backup.ps1")
  )
  $nightlyBackupSrc = $null
  foreach ($cand in $nightlyBackupCandidates) {
    if ($cand -match '[\\/]backups[\\/]' -or $cand -match '[\\/]rick-nightly-backup[\\/]') { continue }
    if (Test-Path -LiteralPath $cand) { $nightlyBackupSrc = $cand; break }
  }
  if ($nightlyBackupSrc) {
    if (-not (Test-SameRickPath -Left $nightlyBackupSrc -Right $nightlyBackupDest)) {
      Copy-Item -LiteralPath $nightlyBackupSrc -Destination $nightlyBackupDest -Force
    }
    $hermesNightlyScripts = Join-Path $env:LOCALAPPDATA "hermes\scripts"
    New-Item -ItemType Directory -Force -Path $hermesNightlyScripts | Out-Null
    $hermesNightlyDest = Join-Path $hermesNightlyScripts "rick-nightly-backup.ps1"
    if (-not (Test-SameRickPath -Left $nightlyBackupSrc -Right $hermesNightlyDest)) {
      Copy-Item -LiteralPath $nightlyBackupSrc -Destination $hermesNightlyDest -Force
    }
    New-Item -ItemType Directory -Force -Path (Join-Path $env:LOCALAPPDATA "hermes\rick-nightly-backup-logs") | Out-Null
    Write-Host "==> Synced scripts\rick-nightly-backup.ps1 -> Windows runtime + Hermes scripts"
    Write-Host "    WINDOWS_NIGHTLY_BACKUP_INSTALLED = YES"
    $backupInstall = Join-Path $hermesNightlyScripts "rick-nightly-backup.ps1"
    & powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $backupInstall -InstallSchedule
    if ($LASTEXITCODE -ne 0) {
      Write-Host "    NIGHTLY_BACKUP_SCHEDULE_FAILED=CONTINUE"
    } else {
      Write-Host "    NIGHTLY_BACKUP_SCHEDULE=DAILY@02:30"
    }
  } else {
    Write-Host "    WINDOWS_NIGHTLY_BACKUP_INSTALLED = NO (optional until tip synced)"
  }

  foreach ($scheduleName in @("rick-sentinel.ps1", "rick-permanent-watchdog.ps1")) {
    $scheduleSrc = Join-Path $SourceRoot ("scripts\" + $scheduleName)
    if (-not (Test-Path -LiteralPath $scheduleSrc)) { continue }
    & powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $scheduleSrc -InstallSchedule
    if ($LASTEXITCODE -ne 0) {
      Write-Host ("    SCHEDULE_INSTALL_FAILED=CONTINUE " + $scheduleName)
    } else {
      Write-Host ("    SCHEDULE_INSTALL=YES " + $scheduleName)
    }
  }

  # HermesHome\scripts pack for scheduled RickGatesRefPoll launcher.
  # The schtasks VBS/CMD runs %LOCALAPPDATA%\hermes\scripts\rick-gates-ref-poll.ps1
  # — Desktop-only packaging left AUTO_DISPATCH_TOOL_MISSING / SKIP_TOOL_MISSING.
  $hermesScriptsDir = Join-Path $env:LOCALAPPDATA "hermes\scripts"
  New-Item -ItemType Directory -Force -Path $hermesScriptsDir | Out-Null
  New-Item -ItemType Directory -Force -Path (Join-Path $env:LOCALAPPDATA "hermes\rick-gates-ref-poll-logs") | Out-Null
  $hermesPollPack = @(
    "rick-gates-ref-poll.ps1",
    "rick-nightly-backup.ps1",
    "rick-discord-auto-dispatch-gates.ps1",
    "rick-discord-auto-dispatch-planner-wsl.sh",
    "rick-discord-human-gate-live-dispatch.ps1",
    "rick-discord-self-heal.ps1",
    "rick-discord-daily-summary.ps1",
    "rick-discord-status-report.ps1",
    "rick-vault-journal.ps1",
    "set-cursor-key.ps1",
    "set-youtube-key.ps1",
    "set-etsy-key.ps1",
    "rick-market-report.mts",
    "set-ntfy.ps1",
    "ntfy-push.mjs",
    "rick-ntfy-watch.mjs",
    "rick-app-alerts.mjs",
    "rick-phone-alerts.mjs",
    "rick-phone-alert-watch.mjs",
    "rick-morning-summary-watch.mjs",
    "set-healthchecks.ps1",
    "healthchecks-ping.mjs",
    "rick-permanent-watchdog.ps1",
    "rick-watchdog-pass.sh",
    "rick-survive-reboots.ps1",
    "rick-close-landed-jobs.mts",
    "rick-reconcile-workers.mts",
    "rick-health-fix-workers.ps1",
    "rick-bak-cleanup.ps1",
    "rick-bak-cleanup.mjs",
    "rick-land-cursor-loop.mts",
    "rick-loop-doctor.ps1",
    "rick-loop-doctor.mts",
    "rick-core-health.mts",
    "rick-control-center-keepalive.ps1",
    "set-cc-password.ps1",
    "set-cc-password.mjs",
    "rick-discord-live-activate.ps1",
    "rick-discord-version-verify.ps1",
    "rick-controller-wake-once.ps1"
  )
  # The install list also comes from the commit being installed: every script named in
  # scripts\RICK_INSTRUCTION_SCRIPTS.txt is copied too, so a new entry there can never be "listed but not
  # installed" (560 added rick-income-experiment-check.mts to that file only, and the install was BLOCKED).
  $instructionListForPack = Join-Path $SourceRoot "scripts\RICK_INSTRUCTION_SCRIPTS.txt"
  if (Test-Path -LiteralPath $instructionListForPack) {
    foreach ($packLine in @(Get-Content -LiteralPath $instructionListForPack)) {
      $packExtra = ([string]$packLine).Trim()
      if ($packExtra -and -not $packExtra.StartsWith("#") -and $packExtra -match '^[A-Za-z0-9][A-Za-z0-9._-]*$' -and $hermesPollPack -notcontains $packExtra) {
        $hermesPollPack += $packExtra
      }
    }
  }
  # Always refresh from the canonical source. A file already sitting in the
  # Desktop runtime or Hermes scripts must not keep an older status report.
  Write-Host "    HERMES_POLL_PACK_REFRESH_FROM_SOURCE=YES"
  $hermesPackMissing = @()
  foreach ($packName in $hermesPollPack) {
    $packSrc = $null
    foreach ($cand in @(
      (Join-Path $SourceRoot ("scripts\" + $packName)),
      (Join-Path $SourceRoot ("control-center\lib\" + $packName))
    )) {
      if ($cand -match '[\\/]backups[\\/]' -or $cand -match '[\\/]rick-nightly-backup[\\/]') { continue }
      if (Test-Path -LiteralPath $cand) { $packSrc = $cand; break }
    }
    if (-not $packSrc) {
      $hermesPackMissing += $packName
      Write-Host ("    HERMES_SCRIPTS_POLL_PACK_MISSING=" + $packName)
      continue
    }
    $packDestDesktop = Join-Path $dstScripts $packName
    $packDest = Join-Path $hermesScriptsDir $packName
    if (-not (Test-SameRickPath -Left $packSrc -Right $packDestDesktop)) {
      Copy-Item -LiteralPath $packSrc -Destination $packDestDesktop -Force
    }
    if (-not (Test-SameRickPath -Left $packSrc -Right $packDest)) {
      Copy-Item -LiteralPath $packSrc -Destination $packDest -Force
    }
    Write-Host ("    HERMES_SCRIPTS_POLL_PACK=" + $packName)
  }
  if ($hermesPackMissing.Count -gt 0) {
    Write-RickBlocked -Reason "HERMES_POLL_SCRIPTS_MISSING" -Detail ($hermesPackMissing -join ",")
  }
  # Scripts named in instructions must exist on Desktop and in Hermes scripts.
  # A passing sync that omits one of them is a failed install.
  $instructionList = Join-Path $SourceRoot "scripts\RICK_INSTRUCTION_SCRIPTS.txt"
  if (-not (Test-Path -LiteralPath $instructionList)) {
    Write-RickBlocked -Reason "INSTRUCTION_SCRIPT_LIST_MISSING" -Detail $instructionList
  }
  $instructionMissing = @()
  foreach ($rawName in @(Get-Content -LiteralPath $instructionList)) {
    $instrName = ([string]$rawName).Trim()
    if (-not $instrName -or $instrName.StartsWith("#")) { continue }
    $instrSrc = Join-Path $SourceRoot ("scripts\" + $instrName)
    $instrDesktop = Join-Path $dstScripts $instrName
    $instrHermes = Join-Path $hermesScriptsDir $instrName
    if (-not (Test-Path -LiteralPath $instrSrc) -or -not (Test-Path -LiteralPath $instrDesktop) -or -not (Test-Path -LiteralPath $instrHermes)) {
      $instructionMissing += $instrName
      Write-Host ("    INSTRUCTION_SCRIPT_NOT_INSTALLED=" + $instrName)
    }
  }
  if ($instructionMissing.Count -gt 0) {
    Write-RickBlocked -Reason "INSTRUCTION_SCRIPT_NOT_INSTALLED" -Detail ($instructionMissing -join ",")
  }
  $calledMissing = New-Object System.Collections.Generic.List[string]
  foreach ($callerRel in @("scripts\rick-permanent-watchdog.ps1", "scripts\rick-gates-ref-poll.ps1")) {
    $callerPath = Join-Path $SourceRoot $callerRel
    if (-not (Test-Path -LiteralPath $callerPath)) { continue }
    $callerText = [System.IO.File]::ReadAllText($callerPath)
    foreach ($match in [regex]::Matches($callerText, '[A-Za-z0-9_.-]+\.(?:ps1|mjs|mts|sh)')) {
      $calledName = $match.Value
      $calledSrc = Join-Path $SourceRoot ("scripts\" + $calledName)
      if (-not (Test-Path -LiteralPath $calledSrc)) { continue }
      if ($hermesPollPack -notcontains $calledName -and -not $calledMissing.Contains($calledName)) {
        $calledMissing.Add($calledName)
        Write-Host ("    CALLED_TOOL_NOT_IN_SYNC_PACK=" + $calledName)
      }
    }
  }
  if ($calledMissing.Count -gt 0) {
    Write-RickBlocked -Reason "CALLED_TOOL_NOT_IN_SYNC_PACK" -Detail (($calledMissing.ToArray()) -join ",")
  }
  Write-Host "    CALLED_TOOLS_PACKED=YES"
  Write-Host "    INSTRUCTION_SCRIPTS_INSTALLED=YES"
  Write-Host "    HERMES_GATES_REF_POLL_SCRIPTS_PACKAGED = YES"
  Write-Host "    HERMES_SCRIPTS_STARTUP_CHECK=PASS"
  Write-Host "    RICK_GATES_REF_POLL_LOGS_DIR = YES"

  # Refresh scheduled launcher CMD so stdout/stderr roll into rick-gates-ref-poll-logs,
  # and recreate RickGatesRefPoll at /SC MINUTE /MO 1 so an existing 5-minute task
  # picks up the interval on land/auto-sync.
  $hermesHomeForLaunch = Join-Path $env:LOCALAPPDATA "hermes"
  $launchCmdPath = Join-Path $hermesHomeForLaunch "rick-gates-ref-poll-launch.cmd"
  $launchVbsPath = Join-Path $hermesHomeForLaunch "rick-gates-ref-poll-launch.vbs"
  $canonRepoForLaunch = if ($CanonicalRepo) { $CanonicalRepo } else { "/home/omni/rick-hermes-brain2" }
  $winRtForLaunch = $DestRuntime
  $launchCmdBody = @"
@echo off
set "HERMES=%~dp0"
set "HERMES=%HERMES:~0,-1%"
set "LOGDIR=%HERMES%\rick-gates-ref-poll-logs"
if not exist "%LOGDIR%" mkdir "%LOGDIR%"
for /f %%I in ('powershell.exe -NoProfile -Command "Get-Date -Format yyyyMMddHHmmss"') do set "STAMP=%%I"
set "LOG=%LOGDIR%\poll-%STAMP%.log"
powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "%HERMES%\scripts\rick-gates-ref-poll.ps1" -HermesHome "%HERMES%" -WindowsRuntime "$winRtForLaunch" -CanonicalLinuxRepo "$canonRepoForLaunch" -Distro "Ubuntu" > "%LOG%" 2>&1
set "EC=%ERRORLEVEL%"
copy /Y "%LOG%" "%LOGDIR%\LATEST.log" >nul 2>&1
exit /b %EC%
"@
  $launchNormalized = ($launchCmdBody -replace "`r`n", "`n") -replace "`r", "`n"
  if (-not $launchNormalized.EndsWith("`n")) { $launchNormalized = $launchNormalized + "`n" }
  $utf8NoBom = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($launchCmdPath, $launchNormalized, $utf8NoBom)
  if (-not (Test-Path -LiteralPath $launchVbsPath)) {
    $launchVbsBody = @"
Set sh = CreateObject("Wscript.Shell")
sh.Run "cmd.exe /c """ & CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName) & "\rick-gates-ref-poll-launch.cmd""", 0, False
"@
    $vbsNorm = ($launchVbsBody -replace "`r`n", "`n") -replace "`r", "`n"
    if (-not $vbsNorm.EndsWith("`n")) { $vbsNorm = $vbsNorm + "`n" }
    [System.IO.File]::WriteAllText($launchVbsPath, $vbsNorm, $utf8NoBom)
  }
  Write-Host "    HERMES_GATES_REF_POLL_LAUNCHER_REFRESHED = YES"
  Write-Host ("    launchCmdPath = " + $launchCmdPath)

  $pollTaskName = "RickGatesRefPoll"
  $pollTr = "wscript.exe //B `"$launchVbsPath`""
  Write-Host ("    SCHTASKS_TR_LEN=" + $pollTr.Length)
  if ($pollTr.Length -gt 261) {
    Write-RickBlocked -Reason "SCHTASKS_TR_TOO_LONG" -Detail $pollTr
  }
  $pollCreatePrev = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    $pollCreate = & schtasks.exe /Create /TN $pollTaskName /TR $pollTr /SC MINUTE /MO 1 /F /RL LIMITED 2>&1
    $pollCreateEc = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $pollCreatePrev
  }
  Write-Host ("    SCHTASKS_CREATE_EXIT=" + $pollCreateEc)
  Write-Host "    SCHTASKS_SCHEDULE=MINUTE"
  Write-Host "    SCHTASKS_MO=1"
  if ($pollCreateEc -ne 0) {
    Write-RickBlocked -Reason "SCHTASKS_CREATE_FAILED" -Detail (($pollCreate | Out-String).Trim())
  }
  Write-Host "    RICK_GATES_REF_POLL_SCHEDULE_REFRESHED = YES"

  # Logon recovery: Rick, keepalive, gate poll, and Discord. Does not change Windows Update.
  $surviveScript = Join-Path $hermesScriptsDir "rick-survive-reboots.ps1"
  if (-not (Test-Path -LiteralPath $surviveScript)) {
    Write-RickBlocked -Reason "SURVIVE_REBOOTS_SCRIPT_MISSING" -Detail $surviveScript
  }
  $survivePrev = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    $surviveOut = & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $surviveScript -InstallSchedule 2>&1
    $surviveEc = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $survivePrev
  }
  foreach ($surviveLine in @($surviveOut)) { Write-Host ("    " + $surviveLine) }
  if ($surviveEc -ne 0) {
    Write-RickBlocked -Reason "SURVIVE_REBOOTS_SCHEDULE_FAILED" -Detail ("exit=" + $surviveEc)
  }
  Write-Host "    RICK_SURVIVE_REBOOTS_SCHEDULE_INSTALLED = YES"
  Write-Host "    RICK_SURVIVE_REBOOTS_TRIGGER = ONLOGON"
  Write-Host "    WINDOWS_UPDATE_SETTINGS_CHANGED = NO"

  # Human-gate transport-proof tool is REQUIRED for Windows Discord gate delivery proof.
  # Prefer scripts/; fall back to control-center/lib/ (A2 git-archive allowlist).
  # Do not silently skip. Do not advertise install before existence check passes.
  # Do not treat orch/alerts webhook as a substitute for this tool.
  $transportDest = Join-Path $dstScripts "rick-discord-human-gate-transport-proof.ps1"
  $transportCandidates = @(
    (Join-Path $SourceRoot "scripts\rick-discord-human-gate-transport-proof.ps1"),
    (Join-Path $SourceRoot "control-center\lib\rick-discord-human-gate-transport-proof.ps1")
  )
  $transportSrc = $null
  foreach ($cand in $transportCandidates) {
    if (Test-Path -LiteralPath $cand) {
      $transportSrc = $cand
      break
    }
  }
  if (-not $transportSrc) {
    Write-RickBlocked -Reason "DISCORD_HUMAN_GATE_TRANSPORT_PROOF_PACKAGING_MISSING" -Detail "rick-discord-human-gate-transport-proof.ps1 absent from staging (scripts/ and control-center/lib/). FALSE_TRANSPORT_INSTALL_SUCCESS_ALLOWED = NO. MISSING_REQUIRED_TRANSPORT_PROOF_FAILS_SYNC = YES"
  }
  if (-not (Test-SameRickPath -Left $transportSrc -Right $transportDest)) {
    Copy-Item -LiteralPath $transportSrc -Destination $transportDest -Force
  }
  if (-not (Test-Path -LiteralPath $transportDest)) {
    Write-RickBlocked -Reason "DISCORD_HUMAN_GATE_TRANSPORT_PROOF_INSTALL_FAILED" -Detail ("missing after copy: " + $transportDest)
  }
  $transportRaw = Get-Content -LiteralPath $transportDest -Raw -ErrorAction Stop
  if ($transportRaw -notmatch 'TRANSPORT_TEST_ONLY = YES' -or $transportRaw -notmatch 'AUTHORIZES_ACTIONS = NO' -or $transportRaw -notmatch 'ORCH_WEBHOOK_FORBIDDEN = YES' -or $transportRaw -notmatch 'REQUIRES_GIT = NO') {
    Write-RickBlocked -Reason "DISCORD_HUMAN_GATE_TRANSPORT_PROOF_INSTALL_INVALID" -Detail $transportDest
  }
  Write-Host "==> Synced scripts\rick-discord-human-gate-transport-proof.ps1 -> Windows runtime"
  Write-Host "    WINDOWS_HUMAN_GATE_TRANSPORT_PROOF_INSTALLED = YES"
  Write-Host "    TRANSPORT_PROOF_INSTALL_EXISTENCE_CHECK = YES"
  Write-Host "    FALSE_TRANSPORT_INSTALL_SUCCESS_ALLOWED = NO"
  Write-Host "    transportSource = $transportSrc"
  Write-Host "    transportPath = $transportDest"
  $script:DiscordHumanGateTransportProofInstalledPath = $transportDest

  # Human-gate LIVE dispatch tool (durable gate -> #ricks-approvals with APPROVE/DENY/DETAILS).
  # Prefer scripts/; fall back to control-center/lib/. Discord is transport only.
  $liveDispatchDest = Join-Path $dstScripts "rick-discord-human-gate-live-dispatch.ps1"
  $liveDispatchCandidates = @(
    (Join-Path $SourceRoot "scripts\rick-discord-human-gate-live-dispatch.ps1"),
    (Join-Path $SourceRoot "control-center\lib\rick-discord-human-gate-live-dispatch.ps1")
  )
  $liveDispatchSrc = $null
  foreach ($cand in $liveDispatchCandidates) {
    if (Test-Path -LiteralPath $cand) {
      $liveDispatchSrc = $cand
      break
    }
  }
  if (-not $liveDispatchSrc) {
    Write-RickBlocked -Reason "DISCORD_HUMAN_GATE_LIVE_DISPATCH_PACKAGING_MISSING" -Detail "rick-discord-human-gate-live-dispatch.ps1 absent from staging (scripts/ and control-center/lib/)."
  }
  if (-not (Test-SameRickPath -Left $liveDispatchSrc -Right $liveDispatchDest)) {
    Copy-Item -LiteralPath $liveDispatchSrc -Destination $liveDispatchDest -Force
  }
  if (-not (Test-Path -LiteralPath $liveDispatchDest)) {
    Write-RickBlocked -Reason "DISCORD_HUMAN_GATE_LIVE_DISPATCH_INSTALL_FAILED" -Detail ("missing after copy: " + $liveDispatchDest)
  }
  $liveDispatchRaw = Get-Content -LiteralPath $liveDispatchDest -Raw -ErrorAction Stop
  if ($liveDispatchRaw -notmatch 'REQUIRES_TOKEN = YES' -or $liveDispatchRaw -notmatch 'AUTHORIZES_ACTIONS = NO' -or $liveDispatchRaw -notmatch 'MERGE_AUTHORIZED = NO' -or $liveDispatchRaw -notmatch 'ORCH_WEBHOOK_FORBIDDEN = YES') {
    Write-RickBlocked -Reason "DISCORD_HUMAN_GATE_LIVE_DISPATCH_INSTALL_INVALID" -Detail $liveDispatchDest
  }
  if ($liveDispatchRaw -notmatch 'Attach-RickDiscordMessageId' -or $liveDispatchRaw -notmatch 'ATTACH_DISCORD_MESSAGE_ID=PASS' -or $liveDispatchRaw -notmatch 'LIVE_INTERACTION_READY=YES' -or $liveDispatchRaw -notmatch 'ATTACH_DISCORD_MESSAGE_ID=FAIL' -or $liveDispatchRaw -notmatch 'LIVE_INTERACTION_READY=NO') {
    Write-RickBlocked -Reason "DISCORD_HUMAN_GATE_LIVE_DISPATCH_ATTACH_MARKERS_MISSING" -Detail $liveDispatchDest
  }
  Write-Host "==> Synced scripts\rick-discord-human-gate-live-dispatch.ps1 -> Windows runtime"
  Write-Host "    WINDOWS_HUMAN_GATE_LIVE_DISPATCH_INSTALLED = YES"
  Write-Host "    WINDOWS_DISPATCH_AUTO_ATTACH_MESSAGE_ID = YES"
  Write-Host "    liveDispatchSource = $liveDispatchSrc"
  Write-Host "    liveDispatchPath = $liveDispatchDest"
  $script:DiscordHumanGateLiveDispatchInstalledPath = $liveDispatchDest

  # Runtime gate status reconcile (CONSUMED/STALE sync — NOT bulk mint).
  $gateReconcileDest = Join-Path $dstScripts "rick-discord-human-gate-runtime-reconcile.ps1"
  $gateReconcileCandidates = @(
    (Join-Path $SourceRoot "scripts\rick-discord-human-gate-runtime-reconcile.ps1"),
    (Join-Path $SourceRoot "control-center\lib\rick-discord-human-gate-runtime-reconcile.ps1")
  )
  $gateReconcileSrc = $null
  foreach ($cand in $gateReconcileCandidates) {
    if (Test-Path -LiteralPath $cand) { $gateReconcileSrc = $cand; break }
  }
  if (-not $gateReconcileSrc) {
    Write-RickBlocked -Reason "GATE_RUNTIME_RECONCILE_PACKAGING_MISSING" -Detail "rick-discord-human-gate-runtime-reconcile.ps1 absent from staging"
  }
  if (-not (Test-SameRickPath -Left $gateReconcileSrc -Right $gateReconcileDest)) {
    Copy-Item -LiteralPath $gateReconcileSrc -Destination $gateReconcileDest -Force
  }
  if (-not (Test-Path -LiteralPath $gateReconcileDest)) {
    Write-RickBlocked -Reason "GATE_RUNTIME_RECONCILE_INSTALL_FAILED" -Detail ("missing after copy: " + $gateReconcileDest)
  }
  $gateReconcileRaw = Get-Content -LiteralPath $gateReconcileDest -Raw -ErrorAction Stop
  if ($gateReconcileRaw -notmatch 'WINDOWS_RUNTIME_GATE_STORE_BULK_COPY = DISABLED' -or $gateReconcileRaw -notmatch 'WINDOWS_RUNTIME_GATE_STATUS_RECONCILE = YES' -or $gateReconcileRaw -notmatch 'RICK_RUNTIME_GATE_RECONCILE_V1') {
    Write-RickBlocked -Reason "GATE_RUNTIME_RECONCILE_INSTALL_INVALID" -Detail $gateReconcileDest
  }
  Write-Host "==> Synced scripts\rick-discord-human-gate-runtime-reconcile.ps1 -> Windows runtime"
  Write-Host "    WINDOWS_RUNTIME_GATE_STATUS_RECONCILE_TOOL_INSTALLED = YES"

  # Event-driven controller wake consumer (APPROVE → tick; deadline → tick).
  # Prefer scripts/; fall back to control-center/lib/ (A2 git-archive allowlist).
  # HOURLY_UNATTENDED_POLLING remains OFF. Wake trigger is NOT authority.
  $wakeOnceDest = Join-Path $dstScripts "rick-controller-wake-once.ps1"
  $wakeOnceCandidates = @(
    (Join-Path $SourceRoot "scripts\rick-controller-wake-once.ps1"),
    (Join-Path $SourceRoot "control-center\lib\rick-controller-wake-once.ps1")
  )
  $wakeOnceSrc = $null
  foreach ($cand in $wakeOnceCandidates) {
    if (Test-Path -LiteralPath $cand) {
      $wakeOnceSrc = $cand
      break
    }
  }
  if (-not $wakeOnceSrc) {
    Write-RickBlocked -Reason "CONTROLLER_WAKE_ONCE_PACKAGING_MISSING" -Detail "rick-controller-wake-once.ps1 absent from staging (scripts/ and control-center/lib/). EVENT_WAKE_CONSUMER_REQUIRED = YES"
  }
  if (-not (Test-SameRickPath -Left $wakeOnceSrc -Right $wakeOnceDest)) {
    Copy-Item -LiteralPath $wakeOnceSrc -Destination $wakeOnceDest -Force
  }
  if (-not (Test-Path -LiteralPath $wakeOnceDest)) {
    Write-RickBlocked -Reason "CONTROLLER_WAKE_ONCE_INSTALL_FAILED" -Detail ("missing after copy: " + $wakeOnceDest)
  }
  $wakeOnceRaw = Get-Content -LiteralPath $wakeOnceDest -Raw -ErrorAction Stop
  if ($wakeOnceRaw -notmatch 'CONTROLLER_WAKE_CONSUMER = YES' -or $wakeOnceRaw -notmatch 'HOURLY_UNATTENDED_POLLING = OFF' -or $wakeOnceRaw -notmatch 'WAKE_TRIGGER_IS_NOT_AUTHORITY = YES' -or $wakeOnceRaw -notmatch 'SLEEP_600_FORBIDDEN = YES') {
    Write-RickBlocked -Reason "CONTROLLER_WAKE_ONCE_INSTALL_INVALID" -Detail $wakeOnceDest
  }
  # Also mirror next to Hermes home for handler discovery
  $hermesWakeDest = Join-Path $env:LOCALAPPDATA "hermes\scripts\rick-controller-wake-once.ps1"
  $hermesWakeDir = Split-Path -Parent $hermesWakeDest
  New-Item -ItemType Directory -Force -Path $hermesWakeDir | Out-Null
  Copy-Item -LiteralPath $wakeOnceDest -Destination $hermesWakeDest -Force
  Write-Host "==> Synced scripts\rick-controller-wake-once.ps1 -> Windows runtime"
  Write-Host "    WINDOWS_CONTROLLER_WAKE_ONCE_INSTALLED = YES"
  Write-Host "    CONTROLLER_WAKE_CONSUMER = YES"
  Write-Host "    CONTROLLER_WAKE_CONSUMER_MODEL = EVENT_DRIVEN_FILE_WAKE_PLUS_ONESHOT_DEADLINE"
  Write-Host "    HOURLY_UNATTENDED_POLLING = OFF"
  Write-Host "    wakeOnceSource = $wakeOnceSrc"
  Write-Host "    wakeOncePath = $wakeOnceDest"
  Write-Host "    hermesWakePath = $hermesWakeDest"
  $script:ControllerWakeOnceInstalledPath = $wakeOnceDest

  # Run-scoped live wake verify (FALSE_LIVE_WAKE_PASS_PREVENTED=YES)
  $liveVerifySrc = Join-Path $SourceRoot "scripts\rick-live-wake-startup-verify.ps1"
  $liveVerifyDest = Join-Path $dstScripts "rick-live-wake-startup-verify.ps1"
  if (-not (Test-Path -LiteralPath $liveVerifySrc)) {
    Write-RickBlocked -Reason "LIVE_WAKE_VERIFY_PACKAGING_MISSING" -Detail "rick-live-wake-startup-verify.ps1 absent from source scripts/"
  }
  Copy-Item -LiteralPath $liveVerifySrc -Destination $liveVerifyDest -Force
  if (-not (Test-Path -LiteralPath $liveVerifyDest)) {
    Write-RickBlocked -Reason "LIVE_WAKE_VERIFY_INSTALL_FAILED" -Detail ("missing after copy: " + $liveVerifyDest)
  }
  $hermesVerifyDest = Join-Path $env:LOCALAPPDATA "hermes\scripts\rick-live-wake-startup-verify.ps1"
  Copy-Item -LiteralPath $liveVerifyDest -Destination $hermesVerifyDest -Force
  Write-Host "==> Synced scripts\rick-live-wake-startup-verify.ps1 -> Windows runtime"
  Write-Host "    FALSE_LIVE_WAKE_PASS_PREVENTED = YES"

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

# Trim .bak.<stamp> piles under Hermes and the Windows runtime.
# Keeps the newest 2 per live file. A miss does not fail the sync.
$bakCleanup = Join-Path $Root "scripts\rick-bak-cleanup.ps1"
if (Test-Path -LiteralPath $bakCleanup) {
  $bakRoots = New-Object System.Collections.Generic.List[string]
  if ($HermesHome) { $bakRoots.Add($HermesHome) }
  if ($WindowsRuntime) { $bakRoots.Add($WindowsRuntime) }
  if ($env:LOCALAPPDATA) {
    $bakRoots.Add((Join-Path $env:LOCALAPPDATA "Rick"))
  }
  try {
    & $bakCleanup -Root $bakRoots.ToArray() -Keep 2
    Write-Host "    BAK_CLEANUP_RAN=YES"
  } catch {
    Write-Host ("WARN: BAK_CLEANUP_FAILED " + $_.Exception.Message)
  }
} else {
  Write-Host "    BAK_CLEANUP_RAN=NO"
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
# WSL canonical Control Center payload (same verified staging as Windows)
# Destination: /home/omni/rick-canonical-runtime/control-center
# Preserve: data/, node_modules/, logs/, .env*, *.db*
# Payload first -> CONTROL_CENTER_DEPLOYED_MANIFEST.json second -> verify third.
# Fail closed: copy/verify failure blocks SYNC_RESULT=PASS.
# ---------------------------------------------------------------------------
$WslCanonicalRuntime = if ($env:RICK_WSL_CANONICAL_RUNTIME) {
  $env:RICK_WSL_CANONICAL_RUNTIME
} else {
  "/home/omni/rick-canonical-runtime"
}
$WslCanonicalControlCenter = ($WslCanonicalRuntime.TrimEnd('/') + "/control-center")
$WslDistro = if ($env:RICK_WSL_DISTRO) { $env:RICK_WSL_DISTRO } else { "Ubuntu" }

function Sync-WslCanonicalControlCenterFromStaging {
  param(
    [string]$SourceRoot,
    [string]$WslRuntime,
    [string]$WslCcDest,
    [string]$Distro,
    [string]$SourceCommit
  )

  $srcCcWin = Join-Path $SourceRoot "control-center"
  $srcServerWin = Join-Path $srcCcWin "server.js"
  if (-not (Test-Path -LiteralPath $srcServerWin)) {
    Write-RickBlocked -Reason "CONTROL_CENTER_SOURCE_MISSING" -Detail $srcServerWin
  }

  $prevEap = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    $wslSrcProbe = & wsl.exe -d $Distro -e wslpath -a $srcCcWin 2>$null
    $wslSrcCode = $LASTEXITCODE
    if ($null -eq $wslSrcCode) { $wslSrcCode = -1 } else { $wslSrcCode = [int]$wslSrcCode }
    if ($wslSrcCode -ne 0 -or -not $wslSrcProbe) {
      Write-RickBlocked -Reason "WSL_CANONICAL_CC_COPY_FAILED" -Detail ("wslpath staging CC failed exit=" + $wslSrcCode)
    }
    $wslSrc = ([string]$wslSrcProbe).Trim()

    # Write deploy script to staging (NO bash -lc; discrete: wsl -e bash <script> args)
    $deployScriptWin = Join-Path $SourceRoot "RICK_WSL_CANONICAL_CC_DEPLOY.sh"
    $deployScriptBody = @'
set -euo pipefail
SRC="$1"
RUNTIME="$2"
LIVE="$3"
COMMIT="$4"
test -n "$SRC" && test -n "$RUNTIME" && test -n "$LIVE" && test -n "$COMMIT"
test -f "$SRC/server.js"
mkdir -p "$RUNTIME"
STAGE="$RUNTIME/cc-sync-stage-${COMMIT:0:12}-$$"
PREV="${STAGE}.prev"
rm -rf "$STAGE" "$PREV"
mkdir -p "$STAGE"
for f in server.js package.json README.md SECURITY.md .gitignore; do
  if [ -f "$SRC/$f" ]; then cp -f "$SRC/$f" "$STAGE/$f"; fi
done
for d in lib migrations public; do
  if [ -d "$SRC/$d" ]; then
    rm -rf "$STAGE/$d"
    cp -a "$SRC/$d" "$STAGE/$d"
  fi
done
rm -rf "$STAGE/tests" "$STAGE/test" "$STAGE/coverage" "$STAGE/dist" "$STAGE/node_modules"
PRESERVED=""
if [ -d "$LIVE" ]; then
  for name in data node_modules logs .env .env.local .env.production; do
    if [ -e "$LIVE/$name" ]; then
      cp -a "$LIVE/$name" "$STAGE/$name"
      PRESERVED="${PRESERVED:+$PRESERVED }$name"
    fi
  done
  for f in "$LIVE"/*.db "$LIVE"/*.db-wal "$LIVE"/*.db-shm "$LIVE"/*.sqlite "$LIVE"/*.sqlite3; do
    if [ -e "$f" ]; then
      bn=$(basename "$f")
      cp -a "$f" "$STAGE/$bn"
      PRESERVED="${PRESERVED:+$PRESERVED }$bn"
    fi
  done
fi
mkdir -p "$STAGE/data"
test -f "$STAGE/server.js"
test -d "$STAGE/lib"
# Payload hash over synced application files (exclude preserve + deployed manifest)
HASH=$( (
  cd "$STAGE"
  find . -type f \
    ! -path './data/*' ! -path './node_modules/*' ! -path './logs/*' \
    ! -name '.env' ! -name '.env.local' ! -name '.env.production' \
    ! -name 'CONTROL_CENTER_DEPLOYED_MANIFEST.json' \
    ! -name '*.db' ! -name '*.db-wal' ! -name '*.db-shm' \
    | LC_ALL=C sort | while IFS= read -r rel; do
      printf '%s\0' "${rel#./}"
      cat "$rel"
      printf '\0'
    done
) | sha256sum | awk '{print $1}' )
DEPLOYED_AT=$(date -u +%Y-%m-%dT%H:%M:%S.000Z)
# Payload first is already on disk; manifest second.
cat > "$STAGE/CONTROL_CENTER_DEPLOYED_MANIFEST.json" <<EOF
{
  "schemaVersion": 1,
  "CONTROL_CENTER_SOURCE_COMMIT": "$COMMIT",
  "CONTROL_CENTER_PAYLOAD_HASH": "$HASH",
  "deployedAt": "$DEPLOYED_AT",
  "preserved": $(printf '%s' "$PRESERVED" | awk 'BEGIN{printf "["} {n=split($0,a," "); for(i=1;i<=n;i++){if(a[i]!=""){if(c++)printf ", "; printf "\"" a[i] "\""}}} END{printf "]"}'),
  "deploySource": "canonical_sync_staging",
  "GIT_CHECKOUT_REQUIRED_FOR_NORMAL_APP_USE": false,
  "GIT_PULL_ALLOWED_IN_WINDOWS_RUNTIME": false
}
EOF
rm -rf "$PREV"
if [ -e "$LIVE" ]; then mv "$LIVE" "$PREV"; fi
mv "$STAGE" "$LIVE"
rm -rf "$PREV"
# Verification third (required files + sample hashes vs source)
test -f "$LIVE/server.js"
test -f "$LIVE/package.json"
test -d "$LIVE/lib"
test -d "$LIVE/public"
test -f "$LIVE/CONTROL_CENTER_DEPLOYED_MANIFEST.json"
grep -q "\"CONTROL_CENTER_SOURCE_COMMIT\": \"$COMMIT\"" "$LIVE/CONTROL_CENTER_DEPLOYED_MANIFEST.json"
for sample in lib/rick-chat.js lib/local-diagnostics/chat.js lib/llm-provenance-guard.js server.js; do
  if [ -f "$SRC/$sample" ]; then
    test -f "$LIVE/$sample"
    SH=$(sha256sum "$SRC/$sample" | awk '{print $1}')
    DH=$(sha256sum "$LIVE/$sample" | awk '{print $1}')
    test "$SH" = "$DH"
  fi
done
if [ -f "$LIVE/lib/cc-graceful-restart.sh" ]; then
  bash "$LIVE/lib/cc-graceful-restart.sh" || echo CC_RESTART=FAIL
fi
echo WSL_CANONICAL_CC_DEPLOY_OK
'@
    Set-Content -LiteralPath $deployScriptWin -Value $deployScriptBody -Encoding ASCII

    $wslScriptProbe = & wsl.exe -d $Distro -e wslpath -a $deployScriptWin 2>$null
    $wslScriptCode = $LASTEXITCODE
    if ($null -eq $wslScriptCode) { $wslScriptCode = -1 } else { $wslScriptCode = [int]$wslScriptCode }
    if ($wslScriptCode -ne 0 -or -not $wslScriptProbe) {
      Write-RickBlocked -Reason "WSL_CANONICAL_CC_COPY_FAILED" -Detail ("wslpath deploy script failed exit=" + $wslScriptCode)
    }
    $wslScript = ([string]$wslScriptProbe).Trim()

    & wsl.exe -d $Distro -e chmod +x $wslScript | Out-Null
    $deployOutFile = [System.IO.Path]::GetTempFileName()
    $deployErrFile = [System.IO.Path]::GetTempFileName()
    try {
      & wsl.exe -d $Distro -e bash $wslScript $wslSrc $WslRuntime $WslCcDest $SourceCommit 1> $deployOutFile 2> $deployErrFile
      $deployCode = $LASTEXITCODE
      if ($null -eq $deployCode) { $deployCode = -1 } else { $deployCode = [int]$deployCode }
      $deployOut = ""
      if (Test-Path -LiteralPath $deployOutFile) {
        $deployOut = [System.IO.File]::ReadAllText($deployOutFile).Trim()
      }
      $deployErr = ""
      if (Test-Path -LiteralPath $deployErrFile) {
        $deployErr = [System.IO.File]::ReadAllText($deployErrFile).Trim()
      }
      if ($deployCode -ne 0 -or $deployOut -notmatch 'WSL_CANONICAL_CC_DEPLOY_OK') {
        Write-RickBlocked -Reason "WSL_CANONICAL_CC_COPY_FAILED" -Detail ("exit=" + $deployCode + " out=[" + $deployOut + "] err=[" + $deployErr + "]")
      }
    } finally {
      Remove-Item -LiteralPath $deployOutFile -Force -ErrorAction SilentlyContinue
      Remove-Item -LiteralPath $deployErrFile -Force -ErrorAction SilentlyContinue
    }

    Write-Host "==> WSL canonical Control Center payload synced -> $WslCcDest"
    Write-Host "    WSL_CANONICAL_CC_COPY_SOURCE = $wslSrc"
    Write-Host "    WSL_CANONICAL_CC_COPY_DESTINATION = $WslCcDest"
    Write-Host "    CONTROL_CENTER_SOURCE_COMMIT = $SourceCommit"
    Write-Host "    (preserved data/node_modules/logs/.env*; skipped tests/dist/coverage)"
    return $true
  } finally {
    $ErrorActionPreference = $prevEap
  }
}

function Verify-FinalCanonicalSync {
  param(
    [string]$ExpectedCommit,
    [string]$WindowsRuntimePath,
    [string]$HermesHomePath,
    [string]$WslRuntimePath,
    [string]$WslCcPath,
    [string]$StagingCcPath,
    [string]$Distro
  )

  $failures = @()

  function Read-CanonicalCommitFromManifest([string]$ManifestPath) {
    if (-not (Test-Path -LiteralPath $ManifestPath)) { return $null }
    try {
      $raw = Get-Content -LiteralPath $ManifestPath -Raw -Encoding UTF8
      if ($raw.Length -gt 0 -and [int][char]$raw[0] -eq 0xFEFF) { $raw = $raw.Substring(1) }
      $j = $raw | ConvertFrom-Json
      if ($j.canonicalCommit) { return ([string]$j.canonicalCommit).Trim().ToLowerInvariant() }
    } catch { }
    return $null
  }

  $winCommit = Read-CanonicalCommitFromManifest (Join-Path $WindowsRuntimePath "RICK_RUNTIME_SYNC_MANIFEST.json")
  $hermesCommit = Read-CanonicalCommitFromManifest (Join-Path $HermesHomePath "RICK_RUNTIME_SYNC_MANIFEST.json")
  if ($winCommit -ne $ExpectedCommit) {
    $failures += "WINDOWS_MANIFEST_COMMIT_MISMATCH got=$winCommit"
  }
  if ($hermesCommit -ne $ExpectedCommit) {
    $failures += "HERMES_MANIFEST_COMMIT_MISMATCH got=$hermesCommit"
  }

  $prevEap = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    $wslManifestPath = ($WslRuntimePath.TrimEnd('/') + "/RICK_RUNTIME_SYNC_MANIFEST.json")
    $wslManOut = & wsl.exe -d $Distro -e cat $wslManifestPath 2>$null
    $wslManCode = $LASTEXITCODE
    if ($null -eq $wslManCode) { $wslManCode = -1 } else { $wslManCode = [int]$wslManCode }
    $wslRuntimeCommit = $null
    if ($wslManCode -eq 0 -and $wslManOut) {
      try {
        $wj = (($wslManOut | Out-String) | ConvertFrom-Json)
        if ($wj.canonicalCommit) { $wslRuntimeCommit = ([string]$wj.canonicalCommit).Trim().ToLowerInvariant() }
      } catch { }
    }
    if ($wslRuntimeCommit -ne $ExpectedCommit) {
      $failures += "WSL_RUNTIME_MANIFEST_COMMIT_MISMATCH got=$wslRuntimeCommit"
    }

    $deployedPath = ($WslCcPath.TrimEnd('/') + "/CONTROL_CENTER_DEPLOYED_MANIFEST.json")
    $depOut = & wsl.exe -d $Distro -e cat $deployedPath 2>$null
    $depCode = $LASTEXITCODE
    if ($null -eq $depCode) { $depCode = -1 } else { $depCode = [int]$depCode }
    $depCommit = $null
    if ($depCode -eq 0 -and $depOut) {
      try {
        $dj = (($depOut | Out-String) | ConvertFrom-Json)
        if ($dj.CONTROL_CENTER_SOURCE_COMMIT) {
          $depCommit = ([string]$dj.CONTROL_CENTER_SOURCE_COMMIT).Trim().ToLowerInvariant()
        }
      } catch { }
    }
    if ($depCommit -ne $ExpectedCommit) {
      $failures += "WSL_DEPLOYED_CC_COMMIT_MISMATCH got=$depCommit"
    }

    foreach ($req in @("server.js", "package.json", "lib", "public")) {
      $reqPath = ($WslCcPath.TrimEnd('/') + "/" + $req)
      $probe = & wsl.exe -d $Distro -e test -e $reqPath
      $pCode = $LASTEXITCODE
      if ($null -eq $pCode) { $pCode = -1 } else { $pCode = [int]$pCode }
      if ($pCode -ne 0) { $failures += "WSL_CC_REQUIRED_MISSING $req" }
    }

    # Sample payload hashes: Windows staging vs WSL live (when source file exists)
    $samples = @(
      "lib\rick-chat.js",
      "lib\local-diagnostics\chat.js",
      "lib\llm-provenance-guard.js",
      "server.js"
    )
    foreach ($relWin in $samples) {
      $srcSample = Join-Path $StagingCcPath $relWin
      if (-not (Test-Path -LiteralPath $srcSample)) { continue }
      $relUnix = $relWin.Replace('\', '/')
      $dstSample = ($WslCcPath.TrimEnd('/') + "/" + $relUnix)
      $srcHash = (Get-FileHash -LiteralPath $srcSample -Algorithm SHA256).Hash.ToLowerInvariant()
      $dstHashOut = & wsl.exe -d $Distro -e sha256sum $dstSample 2>$null
      $dstHashCode = $LASTEXITCODE
      if ($null -eq $dstHashCode) { $dstHashCode = -1 } else { $dstHashCode = [int]$dstHashCode }
      $dstHash = $null
      if ($dstHashCode -eq 0 -and $dstHashOut) {
        $dstHash = (([string]$dstHashOut).Trim() -split '\s+')[0].ToLowerInvariant()
      }
      if ($dstHash -ne $srcHash) {
        $failures += "WSL_CC_SAMPLE_HASH $relUnix"
      }
    }

    # Preserved runtime data dir must still exist after sync
    $dataPath = ($WslCcPath.TrimEnd('/') + "/data")
    $dataProbe = & wsl.exe -d $Distro -e test -d $dataPath
    $dataCode = $LASTEXITCODE
    if ($null -eq $dataCode) { $dataCode = -1 } else { $dataCode = [int]$dataCode }
    if ($dataCode -ne 0) { $failures += "WSL_CC_DATA_DIR_MISSING" }
  } finally {
    $ErrorActionPreference = $prevEap
  }

  return $failures
}

Write-Host "==> Syncing WSL canonical Control Center from verified staging"
try {
  Sync-WslCanonicalControlCenterFromStaging `
    -SourceRoot $Root `
    -WslRuntime $WslCanonicalRuntime `
    -WslCcDest $WslCanonicalControlCenter `
    -Distro $WslDistro `
    -SourceCommit $CanonicalCommit | Out-Null
} catch {
  Write-RickBlocked -Reason "WSL_CANONICAL_CC_COPY_FAILED" -Detail "$_"
}

# ---------------------------------------------------------------------------
# Refresh installed Electron control-center-payload (if present) so even an
# older desktop shell deploys the synced Control Center, not a stale bundle.
# ---------------------------------------------------------------------------
function Sync-InstalledElectronControlCenterPayload {
  param(
    [string]$SourceRoot,
    [string]$SourceCommit,
    [string]$DesktopAppVersion = "2.4.0"
  )
  $srcCc = Join-Path $SourceRoot "control-center"
  if (-not (Test-Path -LiteralPath (Join-Path $srcCc "server.js"))) {
    Write-Host "==> Installed Electron payload refresh SKIP (staging control-center missing)"
    return $false
  }
  $candidates = @(
    (Join-Path $env:LOCALAPPDATA "Programs\Rick Control Center\resources\control-center-payload"),
    (Join-Path $env:LOCALAPPDATA "Programs\rick-control-center\resources\control-center-payload")
  )
  $updated = 0
  foreach ($dest in $candidates) {
    $parent = Split-Path -Parent $dest
    if (-not (Test-Path -LiteralPath $parent)) { continue }
    Write-Host "==> Refreshing installed Electron Control Center payload -> $dest"
    New-Item -ItemType Directory -Force -Path $dest | Out-Null
    foreach ($name in @("server.js", "package.json", "README.md", "SECURITY.md", ".gitignore")) {
      $from = Join-Path $srcCc $name
      if (Test-Path -LiteralPath $from) {
        Copy-Item -LiteralPath $from -Destination (Join-Path $dest $name) -Force
      }
    }
    foreach ($d in @("lib", "public", "migrations")) {
      $from = Join-Path $srcCc $d
      $to = Join-Path $dest $d
      if (Test-Path -LiteralPath $from) {
        if (Test-Path -LiteralPath $to) { Remove-Item -LiteralPath $to -Recurse -Force }
        Copy-Item -LiteralPath $from -Destination $to -Recurse -Force
      }
    }
    foreach ($ban in @("data", "test", "tests", "node_modules", "logs", "coverage", "dist")) {
      $p = Join-Path $dest $ban
      if (Test-Path -LiteralPath $p) { Remove-Item -LiteralPath $p -Recurse -Force -ErrorAction SilentlyContinue }
    }
    # Manifest identity for Electron planRuntimeUpdate / deploy
    $fileList = @(
      Get-ChildItem -LiteralPath $dest -Recurse -File |
        ForEach-Object {
          $_.FullName.Substring($dest.Length).TrimStart('\', '/').Replace('\', '/')
        } |
        Where-Object { $_ -ne "CONTROL_CENTER_PAYLOAD_MANIFEST.json" } |
        Sort-Object
    )
    $ms = New-Object System.IO.MemoryStream
    foreach ($rel in $fileList) {
      $bytesName = [System.Text.Encoding]::UTF8.GetBytes([string]$rel)
      $ms.Write($bytesName, 0, $bytesName.Length)
      $ms.WriteByte(0)
      $content = [System.IO.File]::ReadAllBytes((Join-Path $dest ([string]$rel).Replace('/', '\')))
      if ($content.Length -gt 0) { $ms.Write($content, 0, $content.Length) }
      $ms.WriteByte(0)
    }
    $ms.Position = 0
    $sha = [System.Security.Cryptography.SHA256]::Create()
    $hashBytes = $sha.ComputeHash($ms)
    $ms.Dispose()
    $sha.Dispose()
    $hashHex = ([System.BitConverter]::ToString($hashBytes)).Replace("-", "").ToLowerInvariant()
    $manifest = [ordered]@{
      schemaVersion = 1
      DESKTOP_APP_VERSION = $DesktopAppVersion
      CONTROL_CENTER_SOURCE_COMMIT = $SourceCommit
      CONTROL_CENTER_PAYLOAD_HASH = $hashHex
      PACKAGED_CONTROL_CENTER_PAYLOAD = "resources/control-center-payload"
      deploySource = "installed_electron_payload_sync"
      packagedAt = (Get-Date).ToUniversalTime().ToString("o")
      fileCount = $fileList.Count
      files = @($fileList)
      GIT_CHECKOUT_REQUIRED_FOR_NORMAL_APP_USE = $false
      UNKNOWN_SOURCE_COMMIT_ALLOWED = $false
    }
    $manifestPath = Join-Path $dest "CONTROL_CENTER_PAYLOAD_MANIFEST.json"
    Write-RickUtf8NoBomFile -LiteralPath $manifestPath -Content ($manifest | ConvertTo-Json -Depth 6)
    Write-Host "    ELECTRON_PAYLOAD_SYNC = PASS"
    Write-Host "    CONTROL_CENTER_PAYLOAD_MANIFEST_UTF8_NO_BOM = YES"
    Write-Host "    CONTROL_CENTER_SOURCE_COMMIT = $SourceCommit"
    Write-Host "    CONTROL_CENTER_PAYLOAD_HASH = $hashHex"
    $updated++
  }
  if ($updated -eq 0) {
    Write-Host "==> Installed Electron payload refresh SKIP (no install under LocalAppData\Programs)"
  }
  return ($updated -gt 0)
}

try {
  Sync-InstalledElectronControlCenterPayload `
    -SourceRoot $Root `
    -SourceCommit $CanonicalCommit `
    -DesktopAppVersion "2.4.0" | Out-Null
} catch {
  Write-RickBlocked -Reason "ELECTRON_PAYLOAD_SYNC_FAILED" -Detail "$_"
}

# ---------------------------------------------------------------------------
# Runtime sync manifest v2 LAST (only after Windows + WSL CC payload verification)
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
    Write-RickUtf8NoBomFile -LiteralPath $manifestPath -Content $ManifestJson
    Write-Host "==> Wrote runtime sync manifest -> $manifestPath"
    Write-Host "    RUNTIME_SYNC_MANIFEST_UTF8_NO_BOM = YES"
  } catch {
    Write-Host "WARN: could not write runtime sync manifest to $manifestDest : $_"
  }
}

# Mirror the SAME schema-v2 manifest into the WSL canonical runtime so Control
# Center (RICK_ROOT=/home/omni/rick-canonical-runtime) can read it without
# LOCALAPPDATA / RICK_WINDOWS_RUNTIME. Do not invent a separate schema.
# Fail closed: mirror failure must not allow SYNC_RESULT=PASS with stale/missing WSL manifest.
$WinManifestForWsl = Join-Path $WindowsRuntime "RICK_RUNTIME_SYNC_MANIFEST.json"
if (-not (Test-Path -LiteralPath $WinManifestForWsl)) {
  Write-RickBlocked -Reason "RUNTIME_SYNC_MANIFEST_MISSING" -Detail $WinManifestForWsl
}
$wslManifestMirrored = $false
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
  if (-not $wslSrc) {
    Write-RickBlocked -Reason "WSL_RUNTIME_MANIFEST_MIRROR_FAILED" -Detail "wslpath Windows manifest failed"
  }
  & wsl.exe -d $WslDistro -e mkdir -p $WslCanonicalRuntime | Out-Null
  $wslManifestPath = ($WslCanonicalRuntime.TrimEnd('/') + "/RICK_RUNTIME_SYNC_MANIFEST.json")
  & wsl.exe -d $WslDistro -e cp -f $wslSrc $wslManifestPath | Out-Null
  $cpCode = $LASTEXITCODE
  if ($null -eq $cpCode) { $cpCode = -1 } else { $cpCode = [int]$cpCode }
  if ($cpCode -ne 0) {
    Write-RickBlocked -Reason "WSL_RUNTIME_MANIFEST_MIRROR_FAILED" -Detail ("cp exit=" + $cpCode + " dest=" + $wslManifestPath)
  }
  $wslManifestMirrored = $true
  Write-Host "==> Wrote runtime sync manifest -> $wslManifestPath (WSL canonical runtime mirror)"
} catch {
  Write-RickBlocked -Reason "WSL_RUNTIME_MANIFEST_MIRROR_FAILED" -Detail "$_"
} finally {
  if ($null -ne $prevEap) { $ErrorActionPreference = $prevEap }
}
if (-not $wslManifestMirrored) {
  Write-RickBlocked -Reason "WSL_RUNTIME_MANIFEST_MIRROR_FAILED" -Detail "mirror flag unset"
}

$DiscordVerifierPath = Join-Path $WindowsRuntime "scripts\rick-discord-version-verify.ps1"
if (-not (Test-Path -LiteralPath $DiscordVerifierPath)) {
  Write-RickBlocked -Reason "DISCORD_VERIFIER_INSTALL_FAILED" -Detail ("post-sync existence check failed: " + $DiscordVerifierPath + " MISSING_REQUIRED_VERIFIER_FAILS_SYNC = YES")
}
$DiscordLiveActivatePath = Join-Path $WindowsRuntime "scripts\rick-discord-live-activate.ps1"
if (-not (Test-Path -LiteralPath $DiscordLiveActivatePath)) {
  Write-RickBlocked -Reason "DISCORD_LIVE_ACTIVATION_TOOL_INSTALL_FAILED" -Detail ("post-sync existence check failed: " + $DiscordLiveActivatePath)
}
$DiscordHumanGateTransportProofPath = Join-Path $WindowsRuntime "scripts\rick-discord-human-gate-transport-proof.ps1"
if (-not (Test-Path -LiteralPath $DiscordHumanGateTransportProofPath)) {
  Write-RickBlocked -Reason "DISCORD_HUMAN_GATE_TRANSPORT_PROOF_INSTALL_FAILED" -Detail ("post-sync existence check failed: " + $DiscordHumanGateTransportProofPath + " MISSING_REQUIRED_TRANSPORT_PROOF_FAILS_SYNC = YES")
}
$DiscordHumanGateLiveDispatchPath = Join-Path $WindowsRuntime "scripts\rick-discord-human-gate-live-dispatch.ps1"
if (-not (Test-Path -LiteralPath $DiscordHumanGateLiveDispatchPath)) {
  Write-RickBlocked -Reason "DISCORD_HUMAN_GATE_LIVE_DISPATCH_INSTALL_FAILED" -Detail ("post-sync existence check failed: " + $DiscordHumanGateLiveDispatchPath)
}
$GateRuntimeReconcilePath = Join-Path $WindowsRuntime "scripts\rick-discord-human-gate-runtime-reconcile.ps1"
if (-not (Test-Path -LiteralPath $GateRuntimeReconcilePath)) {
  Write-RickBlocked -Reason "GATE_RUNTIME_RECONCILE_INSTALL_FAILED" -Detail ("post-sync existence check failed: " + $GateRuntimeReconcilePath)
}

# FINAL_SYNC_VERIFICATION - required before SYNC_RESULT=PASS (fail closed)
Write-Host "==> FINAL_SYNC_VERIFICATION"
$finalFailures = Verify-FinalCanonicalSync `
  -ExpectedCommit $CanonicalCommit `
  -WindowsRuntimePath $WindowsRuntime `
  -HermesHomePath $HermesHome `
  -WslRuntimePath $WslCanonicalRuntime `
  -WslCcPath $WslCanonicalControlCenter `
  -StagingCcPath (Join-Path $Root "control-center") `
  -Distro $WslDistro
if ($finalFailures -and $finalFailures.Count -gt 0) {
  Write-RickBlocked -Reason "WSL_CANONICAL_CC_VERIFY_FAILED" -Detail ($finalFailures -join "; ")
}
Write-Host "    FINAL_SYNC_VERIFICATION = PASS"
Write-Host "Checking the loop checkout for tsx. Sync may install it. A later pass must not."
$depScript = @'
set -euo pipefail
export CI=1
export GIT_TERMINAL_PROMPT=0
cd /home/omni/rick-dev
if [ ! -x node_modules/.bin/tsx ]; then
  npm ci --no-audit --no-fund </dev/null
fi
test -x node_modules/.bin/tsx
echo TSX_PRESENT=YES
'@
$depFile = Join-Path $env:TEMP "rick-ensure-tsx.sh"
[System.IO.File]::WriteAllText($depFile, ($depScript -replace "`r`n", "`n"))
$depWsl = (& wsl.exe -d Ubuntu -e wslpath -a $depFile).Trim()
& wsl.exe -d Ubuntu -e bash $depWsl
if ($LASTEXITCODE -ne 0) {
  Write-RickBlocked -Reason "MISSING_DEP" -Detail "node_modules/.bin/tsx"
}

# Post-sync tests run from the staging copy. The runtime copy skips tests, so check that
# every test exists where it runs before running it.
function Assert-RickPostSyncTestPresent {
  param([string]$LiteralPath)
  if (-not (Test-Path -LiteralPath $LiteralPath)) {
    Write-RickBlocked -Reason "POST_SYNC_TEST_MISSING" -Detail $LiteralPath
  }
  Write-Host ("    POST_SYNC_TEST_PRESENT = " + $LiteralPath)
}

$contractCc = Join-Path $Root "control-center"
$contractFile = Join-Path $contractCc "test\app-api-contract.test.js"
if (-not (Test-Path -LiteralPath $contractFile)) {
  # A bootstrapper from before this test was in its export list: take the one test from the exact commit.
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $contractFile) | Out-Null
  $contractFileWsl = (& wsl.exe -d $WslDistro -e wslpath -a $contractFile).Trim()
  & wsl.exe -d $WslDistro -e bash -c "git -C '$CanonicalRepo' show '${CanonicalCommit}:control-center/test/app-api-contract.test.js' > '$contractFileWsl'"
  if ($LASTEXITCODE -ne 0) { Remove-Item -LiteralPath $contractFile -Force -ErrorAction SilentlyContinue }
}
Assert-RickPostSyncTestPresent -LiteralPath $contractFile
$contractWsl = (& wsl.exe -d $WslDistro -e wslpath -a $contractCc).Trim()
& wsl.exe -d $WslDistro -e bash -lc "cd '$contractWsl' && node --test test/app-api-contract.test.js"
if ($LASTEXITCODE -ne 0) {
  Write-RickBlocked -Reason "APP_API_CONTRACT_FAILED" -Detail "control-center/test/app-api-contract.test.js"
}
Write-Host "    APP_API_CONTRACT = PASS"
Write-Host "Verifying the loop checkout has a local tsx (no npx, no prompt)..."
$depScript = @'
set -euo pipefail
export CI=1
export npm_config_yes=true
cd /home/omni/rick-dev
if [ ! -x node_modules/.bin/tsx ]; then
  npm ci --no-audit --no-fund </dev/null
fi
test -x node_modules/.bin/tsx
echo TSX_PRESENT=YES
'@
$depFile = Join-Path $env:TEMP "rick-ensure-tsx.sh"
[System.IO.File]::WriteAllText($depFile, ($depScript -replace "`r`n", "`n"))
$depWsl = (& wsl.exe -d Ubuntu -e wslpath -a $depFile).Trim()
& wsl.exe -d Ubuntu -e bash $depWsl
if ($LASTEXITCODE -ne 0) {
  Write-RickBlocked -Reason "TSX_MISSING_AFTER_SYNC" -Detail "npm ci did not produce node_modules/.bin/tsx"
}

Write-Host "==> POST_SYNC_SMOKE"
$smokeBash = @'
set -u
REPO=/home/omni/rick-dev
SMOKE="$REPO/scripts/rick-install-smoke.mjs"
if [ ! -f "$SMOKE" ]; then echo "POST_SYNC_TEST_MISSING=$SMOKE"; exit 1; fi
if [ ! -f "$REPO/scripts/rick-loop-doctor.mts" ]; then echo "POST_SYNC_TEST_MISSING=$REPO/scripts/rick-loop-doctor.mts"; exit 1; fi
node "$SMOKE" "$REPO"
smoke_ec=$?
if [ "$smoke_ec" -ne 0 ]; then exit "$smoke_ec"; fi
TSX="$REPO/node_modules/.bin/tsx"
TSCONFIG="$REPO/tsconfig.json"
# Never run a real doctor pass here. It runs from rick-dev with no ledger env, and it once
# launched work from rick-dev's stale ledger one minute after every install. A pass belongs to
# rick-watchdog-pass.sh only. This just proves tsx runs in the installed tree.
timeout --kill-after=30s 120 "$TSX" --tsconfig "$TSCONFIG" -e 'console.log("TSX_OK")' </dev/null
ec=$?
if [ "$ec" -ne 0 ]; then
  echo "POST_SYNC_TSX_FAIL exit $ec"
  exit "$ec"
fi
echo "LOOP_DOCTOR_ONCE=SKIPPED_NO_REAL_PASS_AFTER_SYNC"
exit 0
'@
$smokeFile = Join-Path $env:TEMP "rick-post-sync-smoke.sh"
[System.IO.File]::WriteAllText($smokeFile, ($smokeBash -replace "`r`n", "`n"))
$smokeWsl = (& wsl.exe -d Ubuntu -e wslpath -a $smokeFile).Trim()
& wsl.exe -d Ubuntu -e bash $smokeWsl
if ($LASTEXITCODE -ne 0) {
  if (Test-Path -LiteralPath $LastGood) {
    Remove-Item -LiteralPath (Join-Path $HermesHome "scripts") -Recurse -Force -ErrorAction SilentlyContinue
    Copy-Item -LiteralPath $LastGood -Destination (Join-Path $HermesHome "scripts") -Recurse -Force
    Write-Host "    POST_SYNC_ROLLBACK=YES"
  }
  Write-RickBlocked -Reason "POST_SYNC_SMOKE_FAILED" -Detail ("exit=" + $LASTEXITCODE)
}
Write-Host "    POST_SYNC_SMOKE=PASS"

# Every check passed. Only now stamp the installed commit (wake-once and activation read it).
try {
  $rickDir = Join-Path $env:LOCALAPPDATA "Rick"
  New-Item -ItemType Directory -Force -Path $rickDir | Out-Null
  Set-Content -LiteralPath (Join-Path $rickDir "RICK_LAST_SYNC_COMMIT.txt") -Value $CanonicalCommit -Encoding ASCII -NoNewline
  Set-Content -LiteralPath (Join-Path $HermesHome "RICK_INSTALLED_COMMIT.txt") -Value $CanonicalCommit -Encoding ASCII -NoNewline
  Write-Host "    RICK_LAST_SYNC_COMMIT = $CanonicalCommit"
  Write-Host "    RICK_INSTALLED_COMMIT = $CanonicalCommit"
} catch {
  Write-RickBlocked -Reason "INSTALLED_COMMIT_STAMP_FAILED" -Detail $_.Exception.Message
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
Write-Host "WINDOWS_HUMAN_GATE_TRANSPORT_PROOF_INSTALLED = YES"
Write-Host "TRANSPORT_PROOF_INSTALL_EXISTENCE_CHECK = YES"
Write-Host "FALSE_TRANSPORT_INSTALL_SUCCESS_ALLOWED = NO"
Write-Host "WINDOWS_HUMAN_GATE_LIVE_DISPATCH_INSTALLED = YES"
Write-Host "WINDOWS_HUMAN_GATE_DISCORD_PLUGIN_INSTALLED = YES"
Write-Host "HANDLER_PACKAGED = YES"
Write-Host "CANONICAL_SYNC_INCLUDES_HANDLER = YES"
Write-Host "WINDOWS_RUNTIME_INSTALLS_REQUIRED_FILES = YES"
Write-Host "Windows-safe verifier (no git checkout required; file verified present):"
Write-Host "  powershell -ExecutionPolicy Bypass -File `"$DiscordVerifierPath`""
Write-Host "  reads manifest expected commit + Hermes identity (no token / no network)"
Write-Host "Windows live activation (SEPARATE authorization; do not run unless authorized):"
Write-Host "  powershell -ExecutionPolicy Bypass -File `"$DiscordLiveActivatePath`""
Write-Host "  controlled hermes gateway restart + evidence-backed CURRENT promotion (no Discord messages)"
Write-Host "Windows human-gate transport proof (SEPARATE; requires Discord CURRENT + verified channel; TEST ONLY):"
Write-Host "  powershell -ExecutionPolicy Bypass -File `"$DiscordHumanGateTransportProofPath`""
Write-Host "  sends non-authorizing test message to #ricks-approvals only; orch/alerts webhook forbidden"
