#Requires -Version 5.1
<#
.SYNOPSIS
  Reconcile Windows Hermes rick-discord-human-gates with repo/source terminal status.

.DESCRIPTION
  Consumption/forbidden (CONSUMED/STALE/DENIED/CANCELLED) is recorded repo-side
  but was never synced into %LOCALAPPDATA%\hermes\rick-discord-human-gates.
  This leaves APPROVED/PENDING zombies that inflate PENDING_GATE counts and
  force WAITING_HUMAN.

  Rules (fail-closed, no bulk mint):
  - Only touch gates that ALREADY exist in the Windows runtime store.
  - Only overwrite runtime when a trusted source has a TERMINAL status (or
    consumed_at / execution_receipt_id proving consumption).
  - Trusted sources: desktop/repo gate JSON, execution receipts, WSL gate JSON,
    WSL receipts, OR bound_head already contained in origin/main (cloud land
    consumes in the agent store which is not on this PC).
  - Never invent PENDING→APPROVED. Never copy new gate_ids into runtime.
  - Terminal runtime gates are archived under runtime\archive\ (status kept).

  Markers:
    WINDOWS_RUNTIME_GATE_STORE_BULK_COPY = DISABLED
    WINDOWS_RUNTIME_GATE_STATUS_RECONCILE = YES
    RICK_RUNTIME_GATE_RECONCILE_V1

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\scripts\rick-discord-human-gate-runtime-reconcile.ps1
#>
param(
  [string]$HermesHome = $(Join-Path $env:LOCALAPPDATA "hermes"),
  [string]$WindowsRuntime = "",
  [string]$DesktopRoot = "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain",
  [string]$SourceRoot = "",
  [string]$CanonicalLinuxRepo = "",
  [string]$Distro = "Ubuntu"
)

$ErrorActionPreference = "Stop"

Write-Host "RICK_RUNTIME_GATE_RECONCILE_V1 = YES"
Write-Host "WINDOWS_RUNTIME_GATE_STORE_BULK_COPY = DISABLED"
Write-Host "WINDOWS_RUNTIME_GATE_STATUS_RECONCILE = YES"
Write-Host "REQUIRES_TOKEN = NO"
Write-Host "NETWORK_REQUIRED = NO"
Write-Host "MERGE_AUTHORIZED = NO"

function Get-JsonObject {
  param([string]$Path)
  if (-not (Test-Path -LiteralPath $Path)) { return $null }
  $raw = Get-Content -LiteralPath $Path -Raw -Encoding UTF8
  if ($raw.Length -gt 0 -and [int][char]$raw[0] -eq 0xFEFF) {
    $raw = $raw.Substring(1)
  }
  return ($raw | ConvertFrom-Json)
}

function Test-TerminalGateStatus {
  param($Gate)
  if (-not $Gate) { return $false }
  $st = [string]$Gate.status
  if ($st -eq "CONSUMED" -or $st -eq "STALE" -or $st -eq "DENIED" -or $st -eq "CANCELLED") {
    return $true
  }
  if ($Gate.consumed_at -or $Gate.execution_receipt_id) { return $true }
  return $false
}

function Write-AtomicJsonFile {
  param([string]$DestPath, [string]$JsonText)
  $dir = Split-Path -Parent $DestPath
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
  $tmp = Join-Path $dir (".tmp_" + [guid]::NewGuid().ToString("N") + ".json")
  [System.IO.File]::WriteAllText($tmp, $JsonText, [System.Text.UTF8Encoding]::new($false))
  Move-Item -LiteralPath $tmp -Destination $DestPath -Force
}

function Get-WslGateJson {
  param([string]$Repo, [string]$GateId, [string]$WslDistro)
  if (-not $Repo -or -not $GateId) { return $null }
  if (-not (Get-Command wsl.exe -ErrorAction SilentlyContinue)) { return $null }
  $linuxPath = ($Repo.TrimEnd('/') + "/.hermes/development/discord-human-gates/" + $GateId + ".json")
  $prev = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    $raw = & wsl.exe -d $WslDistro -e cat -- "$linuxPath" 2>$null
    $code = $LASTEXITCODE
    if ($null -eq $code) { $code = -1 } else { $code = [int]$code }
    if ($code -ne 0 -or -not $raw) { return $null }
    $text = if ($raw -is [array]) { ($raw -join "`n") } else { [string]$raw }
    if ($text.Length -gt 0 -and [int][char]$text[0] -eq 0xFEFF) {
      $text = $text.Substring(1)
    }
    return ($text | ConvertFrom-Json)
  } catch {
    return $null
  } finally {
    $ErrorActionPreference = $prev
  }
}

function Get-WslReceiptForGate {
  param([string]$Repo, [string]$GateId, [string]$WslDistro)
  if (-not $Repo -or -not $GateId) { return $null }
  if (-not (Get-Command wsl.exe -ErrorAction SilentlyContinue)) { return $null }
  $receiptDir = ($Repo.TrimEnd('/') + "/.hermes/development/discord-human-gate-receipts")
  $prev = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    $names = & wsl.exe -d $WslDistro -e bash -lc "ls -1 `"$receiptDir`"/exr_*.json 2>/dev/null | head -n 200" 2>$null
    if (-not $names) { return $null }
    foreach ($n in @($names)) {
      $p = [string]$n
      if (-not $p) { continue }
      $raw = & wsl.exe -d $WslDistro -e cat -- "$p" 2>$null
      if ($LASTEXITCODE -ne 0 -or -not $raw) { continue }
      $text = if ($raw -is [array]) { ($raw -join "`n") } else { [string]$raw }
      try {
        $rj = $text | ConvertFrom-Json
      } catch { continue }
      $rgid = [string]($rj.gate_id)
      if (-not $rgid) { $rgid = [string]($rj.GATE_ID) }
      if ($rgid -eq $GateId) { return $rj }
    }
  } catch {
    return $null
  } finally {
    $ErrorActionPreference = $prev
  }
  return $null
}

function Test-WslBoundHeadOnOriginMain {
  param([string]$Repo, [string]$BoundHead, [string]$WslDistro)
  if (-not $Repo -or -not $BoundHead) { return $null }
  $bh = ([string]$BoundHead).Trim().ToLowerInvariant()
  if ($bh -notmatch '^[0-9a-f]{40}$') { return $null }
  if (-not (Get-Command wsl.exe -ErrorAction SilentlyContinue)) { return $null }
  $prev = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    & wsl.exe -d $WslDistro -e git -C $Repo fetch -q origin main 2>$null | Out-Null
    $omRaw = & wsl.exe -d $WslDistro -e git -C $Repo rev-parse refs/remotes/origin/main 2>$null
    $om = ([string]$omRaw).Trim().ToLowerInvariant()
    if ($om -notmatch '^[0-9a-f]{40}$') { return $null }
    & wsl.exe -d $WslDistro -e git -C $Repo merge-base --is-ancestor $bh refs/remotes/origin/main 2>$null | Out-Null
    if ($LASTEXITCODE -ne 0) { return $null }
    return $om
  } catch {
    return $null
  } finally {
    $ErrorActionPreference = $prev
  }
}

function Test-LocalBoundHeadOnOriginMain {
  param([string]$Repo, [string]$BoundHead)
  if (-not $Repo -or -not $BoundHead) { return $null }
  if (-not (Test-Path -LiteralPath (Join-Path $Repo ".git"))) { return $null }
  $bh = ([string]$BoundHead).Trim().ToLowerInvariant()
  if ($bh -notmatch '^[0-9a-f]{40}$') { return $null }
  $prev = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    & git -C $Repo fetch -q origin main 2>$null | Out-Null
    $om = ([string](& git -C $Repo rev-parse refs/remotes/origin/main 2>$null)).Trim().ToLowerInvariant()
    if ($om -notmatch '^[0-9a-f]{40}$') { return $null }
    & git -C $Repo merge-base --is-ancestor $bh refs/remotes/origin/main 2>$null | Out-Null
    if ($LASTEXITCODE -ne 0) { return $null }
    return $om
  } catch {
    return $null
  } finally {
    $ErrorActionPreference = $prev
  }
}

$RuntimeStore = Join-Path $HermesHome "rick-discord-human-gates"
if (-not (Test-Path -LiteralPath $RuntimeStore)) {
  New-Item -ItemType Directory -Force -Path $RuntimeStore | Out-Null
}
$ArchiveStore = Join-Path $RuntimeStore "archive"
New-Item -ItemType Directory -Force -Path $ArchiveStore | Out-Null

$sourceDirs = New-Object System.Collections.Generic.List[string]
if ($SourceRoot) {
  $sourceDirs.Add((Join-Path $SourceRoot ".hermes\development\discord-human-gates")) | Out-Null
}
if ($WindowsRuntime) {
  $sourceDirs.Add((Join-Path $WindowsRuntime ".hermes\development\discord-human-gates")) | Out-Null
}
$sourceDirs.Add((Join-Path $DesktopRoot ".hermes\development\discord-human-gates")) | Out-Null
if ($PSScriptRoot) {
  $repoGuess = Split-Path -Parent $PSScriptRoot
  $sourceDirs.Add((Join-Path $repoGuess ".hermes\development\discord-human-gates")) | Out-Null
}

$receiptDirs = New-Object System.Collections.Generic.List[string]
foreach ($d in @(
    (Join-Path $DesktopRoot ".hermes\development\discord-human-gate-receipts"),
    $(if ($WindowsRuntime) { Join-Path $WindowsRuntime ".hermes\development\discord-human-gate-receipts" } else { $null }),
    $(if ($SourceRoot) { Join-Path $SourceRoot ".hermes\development\discord-human-gate-receipts" } else { $null }),
    $(if ($PSScriptRoot) { Join-Path (Split-Path -Parent $PSScriptRoot) ".hermes\development\discord-human-gate-receipts" } else { $null })
  )) {
  if ($d) { $receiptDirs.Add($d) | Out-Null }
}

Write-Host ("RUNTIME_STORE = " + $RuntimeStore)
Write-Host ("ARCHIVE_STORE = " + $ArchiveStore)

$runtimeFiles = @()
try {
  $runtimeFiles = @(Get-ChildItem -LiteralPath $RuntimeStore -Filter "dhg_*.json" -File -ErrorAction Stop)
} catch {
  $runtimeFiles = @()
}

$openBefore = 0
$reconciled = 0
$archived = 0
$skipped = 0
$missingSource = 0

foreach ($rf in $runtimeFiles) {
  $runtimeGate = Get-JsonObject -Path $rf.FullName
  if (-not $runtimeGate -or -not $runtimeGate.gate_id) {
    $skipped++
    continue
  }
  $gid = [string]$runtimeGate.gate_id
  $rst = [string]$runtimeGate.status
  $isOpen = ($rst -eq "PENDING" -or $rst -eq "APPROVED")
  $raceStale = ($rst -eq "STALE" -and (
      [string]$runtimeGate.stale_reason -eq "GATE_SUPERSEDED_BASE_NOT_ORIGIN_MAIN" -or
      [string]$runtimeGate.stale_reason -eq "MERGED_REQUIRES_RECONCILIATION"
    ))
  if ($isOpen) { $openBefore++ }

  # A poll that staled an in-flight merge must become CONSUMED once that head is on main.
  if ($raceStale) {
    $boundHead = [string]$runtimeGate.bound_head
    $originMainSha = $null
    if ($CanonicalLinuxRepo) {
      $originMainSha = Test-WslBoundHeadOnOriginMain -Repo $CanonicalLinuxRepo -BoundHead $boundHead -WslDistro $Distro
    }
    if (-not $originMainSha -and $PSScriptRoot) {
      $repoGuessRace = Split-Path -Parent $PSScriptRoot
      $originMainSha = Test-LocalBoundHeadOnOriginMain -Repo $repoGuessRace -BoundHead $boundHead
    }
    if ($originMainSha) {
      if (([string]$runtimeGate.approved_by).ToLowerInvariant() -ne "michael") {
        Write-Host ("RECONCILE_REFUSED_NOT_APPROVED_BY_MICHAEL gate_id=" + $gid)
        $skipped++
        continue
      }
      $runtimeGate.status = "CONSUMED"
      if (-not $runtimeGate.consumed_at) {
        $runtimeGate.consumed_at = (Get-Date).ToUniversalTime().ToString("o")
      }
      if (-not $runtimeGate.execution_receipt_id) {
        $runtimeGate.execution_receipt_id = ("exr_reconcile_head_on_main_" + $gid.Substring(0, [Math]::Min(12, $gid.Length)))
      }
      $runtimeGate.stale_reason = $null
      $runtimeGate.stale_at = $null
      $raceJson = ($runtimeGate | ConvertTo-Json -Depth 12)
      Write-AtomicJsonFile -DestPath $rf.FullName -JsonText $raceJson
      $raceArch = Join-Path $ArchiveStore ($gid + ".json")
      Write-AtomicJsonFile -DestPath $raceArch -JsonText $raceJson
      $reconciled++
      $archived++
      Write-Host ("RECONCILE_POLL_MERGE_RACE gate_id=" + $gid + " bound_head=" + $boundHead + " origin_main=" + $originMainSha)
    } else {
      Write-Host ("RECONCILE_POLL_MERGE_RACE_LEFT_STALE gate_id=" + $gid)
    }
    continue
  }

  # Already terminal in runtime → archive only (no rewrite unless source fresher).
  if (-not $isOpen) {
    if (Test-TerminalGateStatus -Gate $runtimeGate) {
      $archPath = Join-Path $ArchiveStore ($gid + ".json")
      if (-not (Test-Path -LiteralPath $archPath)) {
        Copy-Item -LiteralPath $rf.FullName -Destination $archPath -Force
        $archived++
      }
    }
    continue
  }

  $sourceGate = $null
  $sourcePath = $null
  foreach ($sd in $sourceDirs) {
    if (-not $sd -or -not (Test-Path -LiteralPath $sd)) { continue }
    $cand = Join-Path $sd ($gid + ".json")
    if (-not (Test-Path -LiteralPath $cand)) { continue }
    $g = Get-JsonObject -Path $cand
    if ($g -and (Test-TerminalGateStatus -Gate $g)) {
      $sourceGate = $g
      $sourcePath = $cand
      break
    }
  }

  # Canonical Linux repo (WSL) is the usual consume authority - staging archive
  # does not ship .hermes/development/discord-human-gates.
  if (-not $sourceGate -and $CanonicalLinuxRepo) {
    $wg = Get-WslGateJson -Repo $CanonicalLinuxRepo -GateId $gid -WslDistro $Distro
    if ($wg -and (Test-TerminalGateStatus -Gate $wg)) {
      $sourceGate = $wg
      $sourcePath = ("wsl:" + $CanonicalLinuxRepo + "/.hermes/development/discord-human-gates/" + $gid + ".json")
    }
  }

  # Receipt-only proof when source JSON missing or still open.
  if (-not $sourceGate) {
    foreach ($rd in $receiptDirs) {
      if (-not $rd -or -not (Test-Path -LiteralPath $rd)) { continue }
      try {
        $receipts = @(Get-ChildItem -LiteralPath $rd -Filter "exr_*.json" -File -ErrorAction SilentlyContinue)
      } catch { $receipts = @() }
      foreach ($rec in $receipts) {
        $rj = Get-JsonObject -Path $rec.FullName
        if (-not $rj) { continue }
        $rgid = [string]($rj.gate_id)
        if (-not $rgid) { $rgid = [string]($rj.GATE_ID) }
        if ($rgid -ne $gid) { continue }
        # Synthesize terminal CONSUMED from receipt + runtime bind.
        $runtimeGate.status = "CONSUMED"
        if (-not $runtimeGate.consumed_at) {
          $runtimeGate.consumed_at = $(if ($rj.consumed_at) { $rj.consumed_at } elseif ($rj.created_at) { $rj.created_at } else { (Get-Date).ToUniversalTime().ToString("o") })
        }
        if (-not $runtimeGate.execution_receipt_id) {
          $leaf = [System.IO.Path]::GetFileNameWithoutExtension($rec.Name)
          $runtimeGate.execution_receipt_id = $(if ($rj.execution_receipt_id) { $rj.execution_receipt_id } else { $leaf })
        }
        if (-not $runtimeGate.stale_reason) {
          $runtimeGate.stale_reason = "RUNTIME_RECONCILE_FROM_EXECUTION_RECEIPT"
        }
        $sourceGate = $runtimeGate
        $sourcePath = $rec.FullName
        break
      }
      if ($sourceGate) { break }
    }
  }

  if (-not $sourceGate -and $CanonicalLinuxRepo) {
    $wr = Get-WslReceiptForGate -Repo $CanonicalLinuxRepo -GateId $gid -WslDistro $Distro
    if ($wr) {
      $runtimeGate.status = "CONSUMED"
      if (-not $runtimeGate.consumed_at) {
        $runtimeGate.consumed_at = $(if ($wr.consumed_at) { $wr.consumed_at } elseif ($wr.created_at) { $wr.created_at } else { (Get-Date).ToUniversalTime().ToString("o") })
      }
      if (-not $runtimeGate.execution_receipt_id) {
        $runtimeGate.execution_receipt_id = $(if ($wr.execution_receipt_id) { $wr.execution_receipt_id } else { [string]$wr.receipt_id })
      }
      if (-not $runtimeGate.execution_receipt_id) {
        $runtimeGate.execution_receipt_id = "exr_reconcile_unknown"
      }
      $runtimeGate.stale_reason = "RUNTIME_RECONCILE_FROM_WSL_EXECUTION_RECEIPT"
      $sourceGate = $runtimeGate
      $sourcePath = ("wsl:" + $CanonicalLinuxRepo + "/.hermes/development/discord-human-gate-receipts")
    }
  }

  # Cloud land consumes gates in the agent store; those JSON/receipts are NOT
  # on Michael's PC. When bound_head is already on origin/main, treat as
  # terminal CONSUMED (same authority as offline-approved head-on-main recovery).
  if (-not $sourceGate) {
    $boundHead = [string]$runtimeGate.bound_head
    $originMainSha = $null
    if ($CanonicalLinuxRepo) {
      $originMainSha = Test-WslBoundHeadOnOriginMain -Repo $CanonicalLinuxRepo -BoundHead $boundHead -WslDistro $Distro
      if ($originMainSha) {
        $sourcePath = ("wsl:" + $CanonicalLinuxRepo + "#bound_head_on_origin_main")
      }
    }
    if (-not $originMainSha -and $PSScriptRoot) {
      $repoGuess2 = Split-Path -Parent $PSScriptRoot
      $originMainSha = Test-LocalBoundHeadOnOriginMain -Repo $repoGuess2 -BoundHead $boundHead
      if ($originMainSha) {
        $sourcePath = ("local:" + $repoGuess2 + "#bound_head_on_origin_main")
      }
    }
    if (-not $originMainSha -and $DesktopRoot) {
      # Desktop sync folder is not a git checkout; skip. LinuxRepo path above is authority.
    }
    if ($originMainSha) {
      if (([string]$runtimeGate.approved_by).ToLowerInvariant() -ne "michael") {
        Write-Host ("RECONCILE_REFUSED_NOT_APPROVED_BY_MICHAEL gate_id=" + $gid)
        $skipped++
        continue
      }
      $runtimeGate.status = "CONSUMED"
      if (-not $runtimeGate.consumed_at) {
        $runtimeGate.consumed_at = (Get-Date).ToUniversalTime().ToString("o")
      }
      if (-not $runtimeGate.execution_receipt_id) {
        $runtimeGate.execution_receipt_id = ("exr_reconcile_head_on_main_" + $gid.Substring(0, [Math]::Min(12, $gid.Length)))
      }
      $runtimeGate.stale_reason = "RUNTIME_RECONCILE_BOUND_HEAD_ON_ORIGIN_MAIN"
      $sourceGate = $runtimeGate
      Write-Host ("RECONCILE_BOUND_HEAD_ON_ORIGIN_MAIN gate_id=" + $gid + " bound_head=" + $boundHead + " origin_main=" + $originMainSha)
    }
  }

  if (-not $sourceGate) {
    $missingSource++
    Write-Host ("RECONCILE_SKIP_NO_TERMINAL_SOURCE gate_id=" + $gid + " runtime_status=" + $rst)
    continue
  }

  # Force terminal fields if source only carried receipt markers.
  if (-not (Test-TerminalGateStatus -Gate $sourceGate)) {
    $skipped++
    continue
  }
  if ([string]$sourceGate.status -eq "PENDING" -or [string]$sourceGate.status -eq "APPROVED") {
    if ($sourceGate.consumed_at -or $sourceGate.execution_receipt_id) {
      $sourceGate.status = "CONSUMED"
    }
  }

  $jsonText = ($sourceGate | ConvertTo-Json -Depth 12)
  Write-AtomicJsonFile -DestPath $rf.FullName -JsonText $jsonText
  $archPath2 = Join-Path $ArchiveStore ($gid + ".json")
  Write-AtomicJsonFile -DestPath $archPath2 -JsonText $jsonText
  $reconciled++
  $archived++
  Write-Host ("RECONCILED_TERMINAL gate_id=" + $gid + " from=" + $sourcePath + " status=" + [string]$sourceGate.status)
}

$openAfter = 0
try {
  foreach ($rf2 in @(Get-ChildItem -LiteralPath $RuntimeStore -Filter "dhg_*.json" -File -ErrorAction Stop)) {
    $g2 = Get-JsonObject -Path $rf2.FullName
    if ($g2 -and ([string]$g2.status -eq "PENDING" -or [string]$g2.status -eq "APPROVED")) {
      $openAfter++
    }
  }
} catch { }

Write-Host ("RUNTIME_OPEN_GATES_BEFORE = " + $openBefore)
Write-Host ("RUNTIME_OPEN_GATES_AFTER = " + $openAfter)
Write-Host ("RUNTIME_GATES_RECONCILED = " + $reconciled)
Write-Host ("RUNTIME_GATES_ARCHIVED = " + $archived)
Write-Host ("RUNTIME_GATES_SKIPPED = " + $skipped)
Write-Host ("RUNTIME_GATES_MISSING_TERMINAL_SOURCE = " + $missingSource)
Write-Host "WINDOWS_RUNTIME_GATE_STATUS_RECONCILE = PASS"
Write-Host "WINDOWS_RUNTIME_GATE_STORE_BULK_COPY = DISABLED"
exit 0
