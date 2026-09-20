#Requires -Version 5.1
# Rick status - run anytime:
#   powershell -ExecutionPolicy Bypass -File .\scripts\rick-status.ps1
#
# Slice A3 anti-stale STATUS display:
#   Authorization: APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A3_ANTI_STALE_STATUS_CI
#   Canonical runtime identity source = RICK_RUNTIME_SYNC_MANIFEST.json
#   Stale WSL worktree HEAD must NOT override manifest canonicalCommit.
#   Prints RUNTIME_STATUS (CURRENT | STALE_RUNTIME | MISSING_MANIFEST |
#   INVALID_MANIFEST | UNKNOWN). ASCII / Windows PowerShell 5.1 safe.
#   Does NOT mutate sync, Discord, BOG, Decision D, or Multi-Agent.
$ErrorActionPreference = "Continue"
$H = Join-Path $env:LOCALAPPDATA "hermes"
Write-Host "=== Rick status ==="
Write-Host "Checked:      $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss zzz')"
Write-Host "PS version:   $($PSVersionTable.PSVersion.Major).$($PSVersionTable.PSVersion.Minor)"
Write-Host "Authorization: APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A3_ANTI_STALE_STATUS_CI"
Write-Host "RICK_STATUS_CANONICAL_IDENTITY_SOURCE = RUNTIME_SYNC_MANIFEST"
Write-Host "STALE_WSL_WORKTREE_HEAD_CAN_OVERRIDE_MANIFEST = NO"

function Test-RickSha40 {
  param([string]$Sha)
  if (-not $Sha) { return $false }
  return [bool]($Sha -match '^[0-9a-f]{40}$')
}

# ---------------------------------------------------------------------------
# Load runtime sync manifest FIRST (canonical identity source)
# ---------------------------------------------------------------------------
$RuntimeStatus = "MISSING_MANIFEST"
$RuntimeReason = "RICK_RUNTIME_SYNC_MANIFEST.json not found"
$ManifestPathUsed = $null
$ManifestObj = $null
$ManifestCanonical = $null

$manifestCandidates = @()
if ($env:RICK_WINDOWS_RUNTIME) {
  $manifestCandidates += (Join-Path $env:RICK_WINDOWS_RUNTIME "RICK_RUNTIME_SYNC_MANIFEST.json")
}
$manifestCandidates += @(
  (Join-Path $H "RICK_RUNTIME_SYNC_MANIFEST.json"),
  (Join-Path "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain" "RICK_RUNTIME_SYNC_MANIFEST.json")
)

foreach ($mp in $manifestCandidates) {
  if (-not (Test-Path -LiteralPath $mp)) { continue }
  try {
    $raw = Get-Content -LiteralPath $mp -Raw -ErrorAction Stop
    $ManifestObj = $raw | ConvertFrom-Json
    $ManifestPathUsed = $mp
    break
  } catch {
    $RuntimeStatus = "INVALID_MANIFEST"
    $RuntimeReason = "manifest present but JSON parse failed: $mp"
    $ManifestObj = $null
    $ManifestPathUsed = $mp
  }
}

# Observed origin/main (exact when available) - compare target for STALE_RUNTIME.
# Never used as the installed runtime identity when a valid manifest exists.
$OriginMain = $null
try {
  $om = (wsl -d Ubuntu -e bash -lc 'cd /home/omni/rick-hermes-brain2; git rev-parse refs/remotes/origin/main')
  if ($LASTEXITCODE -eq 0 -and $om) {
    $OriginMain = (($om -join "").Trim() -replace '\s', '').ToLowerInvariant()
    if ($OriginMain -notmatch '^[0-9a-f]{40}$') { $OriginMain = $null }
  }
} catch { $OriginMain = $null }

# Informational only: stale WSL worktree HEAD (may lag origin/main). NOT canonical.
$WorktreeHead = "unavailable"
try {
  $wh = (wsl -d Ubuntu -e bash -lc 'cd /home/omni/rick-hermes-brain2; git rev-parse --short HEAD')
  if ($LASTEXITCODE -eq 0 -and $wh) { $WorktreeHead = ($wh -join "").Trim() }
} catch { }

Write-Host "Hermes home: $H"
Write-Host "SOUL.md:     $(Test-Path (Join-Path $H 'SOUL.md'))"
if (Test-Path (Join-Path $H 'SOUL.md')) {
  $line = (Get-Content (Join-Path $H 'SOUL.md') -TotalCount 1)
  Write-Host "SOUL head:   $line"
}
Write-Host "brain-routing skill: $(Test-Path (Join-Path $H 'skills\brain-routing\SKILL.md'))"
Write-Host "coding-training skill: $(Test-Path (Join-Path $H 'skills\coding-training\SKILL.md'))"
Write-Host "rick-core skill: $(Test-Path (Join-Path $H 'skills\rick-core\SKILL.md'))"
Write-Host "obsidian-vault skill: $(Test-Path (Join-Path $H 'skills\obsidian-vault\SKILL.md'))"
Write-Host "rick-research skill: $(Test-Path (Join-Path $H 'skills\rick-research\SKILL.md'))"

# ---------------------------------------------------------------------------
# Active phase: prefer manifest activePhaseLine (ACTIVE_PHASE_MANIFEST_FALLBACK)
# ---------------------------------------------------------------------------
$ActivePhase = "unknown"
$ActivePhaseSource = "none"
if ($ManifestObj -and $ManifestObj.activePhaseLine) {
  $apl = [string]$ManifestObj.activePhaseLine
  if ($apl -match '\*\*Current:') {
    $ActivePhase = $apl.Trim()
    $ActivePhaseSource = "RUNTIME_SYNC_MANIFEST.activePhaseLine"
  }
}
if ($ActivePhase -eq "unknown") {
  try {
    $phaseCandidates = @()
    if ($env:RICK_WINDOWS_RUNTIME) {
      $phaseCandidates += (Join-Path $env:RICK_WINDOWS_RUNTIME "rick\ACTIVE-PHASE.md")
    }
    $phaseCandidates += (Join-Path $H "ACTIVE-PHASE.md")
    if ($env:RICK_CANONICAL_REPO) {
      $phaseCandidates += (Join-Path $env:RICK_CANONICAL_REPO "rick\ACTIVE-PHASE.md")
    }
    foreach ($phasePath in $phaseCandidates) {
      if (-not (Test-Path $phasePath)) { continue }
      $hit = Select-String -Path $phasePath -Pattern '^\*\*Current:' | Select-Object -First 1
      if ($hit) {
        $ActivePhase = $hit.Line.Trim()
        $ActivePhaseSource = $phasePath
        break
      }
    }
  } catch { }
}
Write-Host "Active phase: $ActivePhase"
Write-Host "Active source: $ActivePhaseSource"
Write-Host "ACTIVE_PHASE_MANIFEST_FALLBACK = YES"
Write-Host "Foundation:   Phase 0-2 Research - factories STRAY until Phase 3+"

# ---------------------------------------------------------------------------
# Canonical / component identities from manifest (not WSL worktree HEAD)
# ---------------------------------------------------------------------------
if ($ManifestObj) {
  $schema = $null
  try { $schema = [int]$ManifestObj.schemaVersion } catch { $schema = $null }
  if ($schema -ne 2) {
    $RuntimeStatus = "INVALID_MANIFEST"
    $RuntimeReason = "schemaVersion=$schema; require schema v2"
  } elseif (-not (Test-RickSha40 -Sha ([string]$ManifestObj.canonicalCommit))) {
    $RuntimeStatus = "INVALID_MANIFEST"
    $RuntimeReason = "canonicalCommit missing or not 40-hex"
  } else {
    $ManifestCanonical = ([string]$ManifestObj.canonicalCommit).ToLowerInvariant()
    Write-Host "Manifest:     $ManifestPathUsed"
    Write-Host "schema:       $($ManifestObj.schemaVersion)"
    Write-Host "syncTool:     $($ManifestObj.syncToolVersion)"
    Write-Host "syncedAt:     $($ManifestObj.syncedAt)"
    Write-Host "canonical:    $ManifestCanonical"
    Write-Host "winRuntime:   commit=$($ManifestObj.windowsRuntimeStatus.commit) current=$($ManifestObj.windowsRuntimeStatus.current)"
    Write-Host "hermes:       commit=$($ManifestObj.hermesStatus.commit) current=$($ManifestObj.hermesStatus.current)"
    Write-Host "controlCtr:   commit=$($ManifestObj.controlCenterStatus.commit) current=$($ManifestObj.controlCenterStatus.current)"
    Write-Host "discord:      commit=$($ManifestObj.discordStatus.commit) current=$($ManifestObj.discordStatus.current) (DISPLAY only; auto-update=NO)"

    $compStale = $false
    if ($ManifestObj.windowsRuntimeStatus.current -eq "NO") { $compStale = $true }
    if ($ManifestObj.hermesStatus.current -eq "NO") { $compStale = $true }
    if ($ManifestObj.controlCenterStatus.current -eq "NO") { $compStale = $true }

    if ($compStale) {
      $RuntimeStatus = "STALE_RUNTIME"
      $RuntimeReason = "one or more runtime components marked current=NO"
    } elseif ($OriginMain) {
      if ($ManifestCanonical -ne $OriginMain) {
        $RuntimeStatus = "STALE_RUNTIME"
        $RuntimeReason = "manifest canonicalCommit differs from observed origin/main"
      } else {
        $RuntimeStatus = "CURRENT"
        $RuntimeReason = "manifest canonicalCommit matches observed origin/main"
      }
    } else {
      $RuntimeStatus = "UNKNOWN"
      $RuntimeReason = "manifest present but observed origin/main unavailable"
    }
  }
} elseif ($RuntimeStatus -ne "INVALID_MANIFEST") {
  Write-Host "Manifest:     missing"
}

if ($OriginMain) {
  Write-Host "origin/main:  $OriginMain (observation only)"
} else {
  Write-Host "origin/main:  unavailable"
}
Write-Host "WSL worktree: $WorktreeHead (informational only; NOT canonical identity)"
if ($ManifestCanonical -and $WorktreeHead -ne "unavailable") {
  $wtFull = $null
  try {
    $wf = (wsl -d Ubuntu -e bash -lc 'cd /home/omni/rick-hermes-brain2; git rev-parse HEAD')
    if ($LASTEXITCODE -eq 0 -and $wf) {
      $wtFull = (($wf -join "").Trim() -replace '\s', '').ToLowerInvariant()
    }
  } catch { }
  if ($wtFull -and $wtFull -ne $ManifestCanonical) {
    Write-Host "NOTE: WSL worktree HEAD lags/differs from manifest canonicalCommit (expected when worktree is stale)"
  }
}

Write-Host "RUNTIME_STATUS = $RuntimeStatus"
Write-Host "RUNTIME_REASON = $RuntimeReason"
Write-Host "DISCORD_AUTO_UPDATE = NO"
Write-Host "LIVE_DISCORD_UPDATE_STARTED = NO"
Write-Host "BUSINESS_OPERATIONS_GATE = CLOSED"
Write-Host "RICK_STATUS_ASCII_SAFE = YES"

$envPath = Join-Path $H ".env"
$key = $null
if (Test-Path $envPath) {
  $m = Select-String -Path $envPath -Pattern '^\s*OLLAMA_API_KEY\s*=\s*(.+)\s*$' | Select-Object -Last 1
  if ($m) { $key = $m.Matches.Groups[1].Value.Trim() }
  if ($key) { Write-Host "API key len: $($key.Length)" } else { Write-Host "API key len: missing" }
} else { Write-Host "API key len: missing (no .env)" }
try {
  if ($key) {
    Invoke-RestMethod -Uri "https://ollama.com/v1/models" -Headers @{ Authorization = "Bearer $key" } | Out-Null
    Write-Host "Ollama auth: OK"
  } else { Write-Host "Ollama auth: no key" }
} catch {
  $code = $null
  if ($_.Exception.Response) { $code = [int]$_.Exception.Response.StatusCode }
  Write-Host "Ollama auth: FAIL $code"
}
Write-Host "Exit code:   0"
Write-Host "=== done ==="
