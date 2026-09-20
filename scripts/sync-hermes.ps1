#Requires -Version 5.1
# Sync this repo into Hermes on Windows (PowerShell)
# Run from the repo root:
#   powershell -ExecutionPolicy Bypass -File ./scripts/sync-hermes.ps1
# Prefer forward slashes (./scripts/...) - bash-like shells mangle .\scripts\...

$ErrorActionPreference = "Stop"

function Get-RepoRoot {
  if ($PSScriptRoot) {
    $candidate = Split-Path -Parent $PSScriptRoot
    if (Test-Path (Join-Path $candidate "rick\SOUL.md")) {
      return $candidate
    }
  }

  $here = (Get-Location).ProviderPath
  if (-not $here) { $here = (Get-Location).Path }
  # Strip PowerShell provider prefix: Microsoft.PowerShell.Core\FileSystem::\\wsl$\...
  if ($here -match '::(.+)$') { $here = $Matches[1] }

  if (Test-Path (Join-Path $here "rick\SOUL.md")) {
    return $here
  }

  throw "Could not find repo root (rick\SOUL.md missing). cd to the repo first."
}

$Root = Get-RepoRoot

# Hermes on Windows uses %LOCALAPPDATA%\hermes - NOT $HOME\.hermes
$HermesHome = Join-Path $env:LOCALAPPDATA "hermes"
$SkillsSrc = Join-Path $Root ".hermes\skills"
$SoulSrc = Join-Path $Root "rick\SOUL.md"
$DotEnvExample = Join-Path $Root "hermes\.env.example"

Write-Host "==> Rick sync"
Write-Host "    repo:   $Root"
Write-Host "    hermes: $HermesHome"

if (-not (Test-Path $HermesHome)) {
  Write-Host "ERROR: Hermes home not found at $HermesHome"
  Write-Host "Install Hermes first, then re-run."
  exit 1
}

if (-not (Test-Path $SoulSrc)) {
  Write-Host "ERROR: missing $SoulSrc"
  exit 1
}

New-Item -ItemType Directory -Force -Path (Join-Path $HermesHome "skills") | Out-Null

# Backup + install SOUL (only backup when content actually changes)
$SoulDst = Join-Path $HermesHome "SOUL.md"
$srcHash = (Get-FileHash $SoulSrc -Algorithm SHA256).Hash
$dstHash = $null
if (Test-Path $SoulDst) {
  $dstHash = (Get-FileHash $SoulDst -Algorithm SHA256).Hash
}
if ($dstHash -and ($srcHash -ne $dstHash)) {
  $stamp = Get-Date -Format "yyyyMMddHHmmss"
  $bak = "$SoulDst.bak.$stamp"
  Copy-Item $SoulDst $bak
  Write-Host "==> Backed up SOUL.md -> $bak"
}
if ($srcHash -eq $dstHash) {
  Write-Host "==> SOUL.md unchanged (skip copy)"
} else {
  Copy-Item $SoulSrc $SoulDst -Force
  Write-Host "==> Installed Rick SOUL.md"
}

# Install charter + human model beside SOUL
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

# Copy brain skills into live Hermes skills (top-level skill dirs)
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
# Control Center -> Windows Rick runtime (Desktop sync folder)
# Desktop is NOT a Git checkout. This copies runtime files into it.
# Does NOT copy: secrets, .env, node_modules, data/, tests, logs, *.db*
# Preserves existing control-center\data\ (password / app.db) on destination.
# Same-path fail-safe: never Copy-Item Control Center onto itself.
# ---------------------------------------------------------------------------
function Normalize-RickPath {
  param([string]$PathValue)
  if (-not $PathValue) { return "" }
  $p = $PathValue.Trim()
  # Strip PowerShell provider prefix: Microsoft.PowerShell.Core\FileSystem::C:\...
  if ($p -match '::(.+)$') { $p = $Matches[1] }
  try {
    # Resolve full path when the location exists; else normalize string form.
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

function Resolve-ControlCenterSource {
  param(
    [string]$RepoRoot,
    [string]$DestRuntime
  )

  # Prefer explicit canonical / WSL clones over the Desktop sync folder.
  # Skip any candidate that is the same path as the Windows runtime destination
  # (avoids "Cannot overwrite the item ... with itself").
  $candidates = @()
  if ($env:RICK_CANONICAL_REPO) {
    $candidates += $env:RICK_CANONICAL_REPO
  }
  $candidates += @(
    "\\wsl$\Ubuntu\home\falle\rick-hermes-brain2",
    "\\wsl$\Ubuntu\home\omni\rick-hermes-brain2",
    "\\wsl$\Ubuntu\root\rick-hermes-brain2"
  )
  # RepoRoot last - when invoked from Desktop sync folder it equals DestRuntime.
  $candidates += $RepoRoot

  foreach ($c in $candidates) {
    if (-not $c) { continue }
    if ($DestRuntime -and (Test-SameRickPath -Left $c -Right $DestRuntime)) {
      continue
    }
    $server = Join-Path $c "control-center\server.js"
    if (Test-Path $server) {
      return $c
    }
  }
  return $null
}

function Sync-ControlCenterRuntime {
  param(
    [string]$SourceRoot,
    [string]$DestRuntime
  )

  if (Test-SameRickPath -Left $SourceRoot -Right $DestRuntime) {
    Write-Host "==> Control Center already in runtime location; copy skipped"
    return @{ SkippedSamePath = $true; Copied = $false }
  }

  $srcCc = Join-Path $SourceRoot "control-center"
  $dstCc = Join-Path $DestRuntime "control-center"
  $srcServer = Join-Path $srcCc "server.js"
  if (-not (Test-Path $srcServer)) {
    throw "Control Center source missing: $srcServer"
  }

  New-Item -ItemType Directory -Force -Path $dstCc | Out-Null
  New-Item -ItemType Directory -Force -Path (Join-Path $DestRuntime "scripts") | Out-Null

  # Top-level runtime files
  foreach ($name in @("server.js", "package.json", "README.md", "SECURITY.md", ".gitignore")) {
    $s = Join-Path $srcCc $name
    if (Test-Path $s) {
      Copy-Item $s (Join-Path $dstCc $name) -Force
    }
  }

  # Directories (exclude node_modules / data / test via selective copy)
  foreach ($dirName in @("lib", "migrations", "public")) {
    $sDir = Join-Path $srcCc $dirName
    $dDir = Join-Path $dstCc $dirName
    if (-not (Test-Path $sDir)) { continue }
    if (Test-Path $dDir) {
      Remove-Item -Path $dDir -Recurse -Force
    }
    Copy-Item -Path $sDir -Destination $dDir -Recurse -Force
  }

  # Ensure data dir exists on dest but NEVER overwrite local DB/secrets from source
  $dstData = Join-Path $dstCc "data"
  New-Item -ItemType Directory -Force -Path $dstData | Out-Null
  # Explicitly do not copy source data/, .env, node_modules, test/, *.db*

  # Launchers / sync scripts into Windows runtime scripts\
  $dstScripts = Join-Path $DestRuntime "scripts"
  foreach ($scriptName in @("sync-hermes.ps1", "start-control-center.ps1", "rick-status.ps1", "verify-ollama.ps1")) {
    $sScript = Join-Path $SourceRoot "scripts\$scriptName"
    if (Test-Path $sScript) {
      # Extra guard: never copy a script onto itself
      $dScript = Join-Path $dstScripts $scriptName
      if (Test-SameRickPath -Left $sScript -Right $dScript) { continue }
      Copy-Item $sScript $dScript -Force
      Write-Host "==> Synced scripts\$scriptName -> Windows runtime"
    }
  }

  Write-Host "==> Control Center runtime synced -> $dstCc"
  Write-Host "    (preserved data\; skipped secrets, node_modules, tests, logs)"
  return @{ SkippedSamePath = $false; Copied = $true }
}

$WindowsRuntime = if ($env:RICK_WINDOWS_RUNTIME) {
  $env:RICK_WINDOWS_RUNTIME
} else {
  "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
}

$CcSourceRoot = Resolve-ControlCenterSource -RepoRoot $Root -DestRuntime $WindowsRuntime
$ControlCenterSynced = $false
$ControlCenterSamePathSkip = $false
if ($CcSourceRoot) {
  Write-Host "==> Control Center source: $CcSourceRoot"
  try {
    $ccResult = Sync-ControlCenterRuntime -SourceRoot $CcSourceRoot -DestRuntime $WindowsRuntime
    if ($ccResult -and $ccResult.SkippedSamePath) {
      $ControlCenterSamePathSkip = $true
      $ControlCenterSynced = $true
    } else {
      $ControlCenterSynced = $true
      Write-Host "==> WINDOWS_CONTROL_CENTER_PATH = $(Join-Path $WindowsRuntime 'control-center')"
      Write-Host "==> Launch: powershell -ExecutionPolicy Bypass -File `"$(Join-Path $WindowsRuntime 'scripts\start-control-center.ps1')`""
    }
  } catch {
    Write-Host "ERROR: Control Center sync failed: $_"
    exit 1
  }
} elseif (Test-SameRickPath -Left $Root -Right $WindowsRuntime) {
  # Invoked from Desktop sync folder with no distinct canonical source found.
  Write-Host "==> Control Center already in runtime location; copy skipped"
  Write-Host "    (optional: set RICK_CANONICAL_REPO to WSL/Origin clone for refresh-from-canonical)"
  $ControlCenterSamePathSkip = $true
  $ControlCenterSynced = $true
} else {
  Write-Host "==> Control Center NOT synced - no source with control-center\server.js found."
  Write-Host "    Set RICK_CANONICAL_REPO to your Origin/WSL clone of michael-hall/rick-hermes-brain2,"
  Write-Host "    or run this script from that clone (e.g. \\\\wsl`$\\Ubuntu\\home\\...\\rick-hermes-brain2)."
}

# ---------------------------------------------------------------------------
# Runtime sync manifest (CANONICAL_REPO_RUNTIME_INTEGRATION Slice A)
# Written to Windows runtime + Hermes home. Not a Git checkout stamp.
# ---------------------------------------------------------------------------
function Get-BrainHeadSha {
  param([string]$RepoRoot)
  try {
    Push-Location $RepoRoot
    $sha = (git rev-parse HEAD 2>$null)
    if ($LASTEXITCODE -eq 0 -and $sha) { return ($sha | Out-String).Trim() }
  } catch { }
  finally { Pop-Location }
  try {
    $sha = (wsl -d Ubuntu -e bash -lc 'cd /home/omni/rick-hermes-brain2; git rev-parse HEAD')
    if ($LASTEXITCODE -eq 0 -and $sha) { return ($sha -join "").Trim() }
  } catch { }
  return "unknown"
}

function Get-ActivePhaseCurrentLine {
  param([string]$RepoRoot)
  $phasePath = Join-Path $RepoRoot "rick\ACTIVE-PHASE.md"
  if (-not (Test-Path $phasePath)) { return "unknown" }
  $hit = Select-String -Path $phasePath -Pattern '^\*\*Current:' | Select-Object -First 1
  if ($hit) { return $hit.Line.Trim() }
  return "unknown"
}

$BrainHead = Get-BrainHeadSha -RepoRoot $Root
$ActivePhaseLine = Get-ActivePhaseCurrentLine -RepoRoot $Root
$Manifest = [ordered]@{
  schemaVersion        = 1
  stage                = "CANONICAL_REPO_RUNTIME_INTEGRATION"
  syncedAt             = (Get-Date).ToUniversalTime().ToString("o")
  repoRoot             = $Root
  brainHead            = $BrainHead
  hermesHome           = $HermesHome
  windowsRuntime       = $WindowsRuntime
  controlCenterSynced  = $ControlCenterSynced
  controlCenterSamePathSkip = $ControlCenterSamePathSkip
  activePhaseLine      = $ActivePhaseLine
  soulInstalled        = [bool](Test-Path (Join-Path $HermesHome "SOUL.md"))
}
$ManifestJson = ($Manifest | ConvertTo-Json -Depth 4)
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

Write-Host ""
Write-Host "Done. Desktop folder is sync-only - not a Git checkout (do not git pull there)."
Write-Host ""
Write-Host "Night Shift session (canonical + Hermes mirror):"
Write-Host "  canonical: rick\reviews\night-shift\RICK_NIGHT_SHIFT_SESSION.json"
Write-Host "  hermes mirror (repo): .hermes\development\night-shift\RICK_NIGHT_SHIFT_SESSION.json"
Write-Host "  syncHermesSessionMirror / saveSessionFile keeps the hermes mirror updated (NS-P67)."
Write-Host "  Do NOT treat Desktop sync folder as Git source checkout."
Write-Host ""
Write-Host "Discord Rick version verify (fail-closed; no auto-update in Slice A):"
Write-Host "  npx tsx scripts/rick-discord-version-verify.ts --identity-root `"$HermesHome`""
Write-Host "  Identity file: $HermesHome\DISCORD_RICK_IDENTITY.json (commit must match brain HEAD)"
