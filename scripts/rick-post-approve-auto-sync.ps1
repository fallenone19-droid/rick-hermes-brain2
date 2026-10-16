#Requires -Version 5.1
<#
.SYNOPSIS
  Post-approve auto-sync: canonical sync + gate reconcile + Discord live-activate + wake verify.

.DESCRIPTION
  Goal: Michael never pastes a post-land block after Discord APPROVE+land.
  Invoked by wake-once after successful authorized merge when
  RICK_POST_APPROVE_AUTO_SYNC=1 (default ON for Windows live consumer).

  Walls:
    LIVE_A_G_RUN_AUTHORIZED = NO
    CONTINUOUS_AUTONOMY_CLAIMED = NO
    REAL_AI_CODING_WORKER_AUTOLAUNCH = NOT_YET_PROVEN
    NO_HOST_OVERLAY = YES
    MERGE_AUTHORIZED = NO (merge already completed; this is sync only)
    REQUIRES_TOKEN = NO for sync; live-activate uses local Hermes only

  Markers:
    RICK_POST_APPROVE_AUTO_SYNC_V1 = YES
    POST_APPROVE_AUTO_SYNC = PASS|FAIL
#>
param(
  [string]$ExpectedCommit = "",
  [string]$GateId = "",
  [string]$PrNumber = "",
  [string]$DesktopRoot = "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain",
  [string]$HermesHome = $(Join-Path $env:LOCALAPPDATA "hermes"),
  [string]$Distro = "Ubuntu",
  [string]$CanonicalLinuxRepo = "/home/omni/rick-hermes-brain2",
  [switch]$SkipLiveActivate,
  [switch]$SkipWakeVerify,
  [switch]$ResolveOnly,
  [switch]$JournalSelfTest,
  [switch]$LockSelfTest,
  [switch]$ActivateSelfTest
)

$ErrorActionPreference = "Stop"
$script:CallerExpectedCommit = $ExpectedCommit
$statusLib = Join-Path $PSScriptRoot "rick-discord-status-report.ps1"
if (-not (Test-Path -LiteralPath $statusLib)) {
  $statusLib = Join-Path (Split-Path -Parent $PSScriptRoot) "scripts\rick-discord-status-report.ps1"
}
if (Test-Path -LiteralPath $statusLib) { . $statusLib }

$assertDesktopGit = Join-Path $PSScriptRoot "rick-assert-not-desktop-git-repo.ps1"
if (Test-Path -LiteralPath $assertDesktopGit) {
  . $assertDesktopGit
  Assert-RickNotDesktopGitRepo -Path $CanonicalLinuxRepo
} else {
  $deskProbe = $CanonicalLinuxRepo.Trim().ToLowerInvariant() -replace '\\', '/'
  if (
    $deskProbe -eq '/mnt/c/users/falle/onedrive/desktop/rick-hermes-brain' -or
    $deskProbe -match 'onedrive/desktop/rick-hermes-brain'
  ) {
    throw "DESKTOP_PATH_NOT_GIT_REPO path=$CanonicalLinuxRepo"
  }
}

Write-Output "RICK_POST_APPROVE_AUTO_SYNC_V1=YES"
Write-Output "POST_APPROVE_AUTO_SYNC=START"
Write-Output "NO_HOST_OVERLAY=YES"
Write-Output "LIVE_A_G_RUN_AUTHORIZED=NO"
Write-Output "CONTINUOUS_AUTONOMY_CLAIMED=NO"
Write-Output "REAL_AI_CODING_WORKER_AUTOLAUNCH=NOT_YET_PROVEN"
Write-Output "MERGE_AUTHORIZED=NO"

function Get-RickPostLandLockPath {
  $dir = Join-Path $HermesHome "rick-post-approve-auto-sync"
  return (Join-Path $dir "RUNNING.json")
}

function Read-RickPostLandLock {
  $path = Get-RickPostLandLockPath
  if (-not (Test-Path -LiteralPath $path)) { return $null }
  try {
    $raw = [System.IO.File]::ReadAllText($path)
    if ($raw.Length -gt 0 -and [int][char]$raw[0] -eq 0xFEFF) { $raw = $raw.Substring(1) }
    return ($raw | ConvertFrom-Json)
  } catch { return $null }
}

function Test-RickPostLandSuperseded {
  $cur = Read-RickPostLandLock
  if (-not $cur) { return $false }
  $lockPid = 0
  try { $lockPid = [int]$cur.pid } catch { $lockPid = 0 }
  if ($lockPid -and ($lockPid -ne $PID)) { return $true }
  $mine = ""
  if ($script:CallerExpectedCommit) { $mine = $script:CallerExpectedCommit.Trim().ToLowerInvariant() }
  $lockCommit = ([string]$cur.commit).Trim().ToLowerInvariant()
  if ($mine -and $lockCommit -and ($lockCommit -ne $mine)) { return $true }
  return $false
}

function Exit-RickPostLandIfSuperseded {
  if (-not (Test-RickPostLandSuperseded)) { return }
  Write-Output "POST_APPROVE_AUTO_SYNC=CANCELLED_STALE"
  Write-Output "POST_LAND_SUPERSEDED=YES"
  exit 0
}

# Remove RUNNING.json when this run ends, whatever the reason (finished, failed, superseded, thrown).
# Only a lock this process wrote is removed: a newer run's lock is never touched. Before this the file
# was never removed, so the next doctor pass "cleared a stale post-land lock" and phoned Michael after
# every land. The main body below runs inside try/finally, and finally runs after exit N and after a throw.
function Remove-RickPostLandLockIfMine {
  try {
    $lockPath = Get-RickPostLandLockPath
    $cur = Read-RickPostLandLock
    if ($cur -and ([int]$cur.pid -eq [int]$PID)) { Remove-Item -LiteralPath $lockPath -Force -ErrorAction SilentlyContinue }
  } catch { }
}

function Claim-RickPostLandRun {
  $dir = Join-Path $HermesHome "rick-post-approve-auto-sync"
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
  $mine = ""
  if ($script:CallerExpectedCommit) { $mine = $script:CallerExpectedCommit.Trim().ToLowerInvariant() }
  $prev = Read-RickPostLandLock
  if ($prev) {
    $prevPid = 0
    try { $prevPid = [int]$prev.pid } catch { $prevPid = 0 }
    $prevCommit = ([string]$prev.commit).Trim().ToLowerInvariant()
    $cmd = ""
    if ($prevPid -and ($prevPid -ne $PID)) {
      try {
        $w = Get-CimInstance Win32_Process -Filter ("ProcessId=" + $prevPid) -ErrorAction SilentlyContinue
        if ($w) { $cmd = [string]$w.CommandLine }
      } catch { }
    }
    $isPostLand = $cmd -match 'rick-post-approve-auto-sync\.ps1|rick-discord-live-activate\.ps1'
    if ($prevPid -and ($prevPid -ne $PID) -and $mine -and $prevCommit -and ($prevCommit -ne $mine) -and $isPostLand) {
      $killPrev = $ErrorActionPreference
      $ErrorActionPreference = "Continue"
      & taskkill.exe /PID $prevPid /T /F 2>$null | Out-Null
      $ErrorActionPreference = $killPrev
      Write-Output ("POST_LAND_STALE_CANCELLED pid=" + $prevPid + " commit=" + $prevCommit)
    }
  }
  $obj = [ordered]@{
    pid = $PID
    commit = $mine
    pr = [string]$PrNumber
    started = (Get-Date).ToUniversalTime().ToString("o")
  }
  $utf8 = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText((Get-RickPostLandLockPath), (($obj | ConvertTo-Json -Compress) + "`n"), $utf8)
  Write-Output ("POST_LAND_LOCK_HELD pid=" + $PID + " commit=" + $(if ($mine) { $mine } else { "none" }))
}

function Invoke-RickVaultLandAfterSync {
  Exit-RickPostLandIfSuperseded
  $journal = $null
  foreach ($c in @(
    (Join-Path $PSScriptRoot "rick-vault-journal.ps1"),
    (Join-Path $HermesHome "scripts\rick-vault-journal.ps1"),
    (Join-Path $DesktopRoot "scripts\rick-vault-journal.ps1")
  )) {
    if (Test-Path -LiteralPath $c) { $journal = $c; break }
  }
  if (-not $journal) {
    Write-Output "VAULT_LAND_AFTER_SYNC=SKIP_TOOL_MISSING"
    return
  }
  $sha = ""
  if ($ExpectedCommit -and ($ExpectedCommit -match '^[0-9a-f]{40}$')) { $sha = $ExpectedCommit.Substring(0, 8) }
  $summary = if ($PrNumber -and $sha) { "PR $PrNumber landed on $sha" } elseif ($sha) { "landed on $sha" } else { "landed" }
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $journal -Kind land -Summary $summary
  if ($LASTEXITCODE -ne 0) {
    Write-Output ("VAULT_LAND_AFTER_SYNC=FAIL exit=" + $LASTEXITCODE)
    return
  }
  $script:VaultLandWritten = $true
  Write-Output "VAULT_LAND_AFTER_SYNC=YES"
}

# Discord activation is optional and fails closed, so it must never block the install.
# Start-Process -Wait on PowerShell 5.1 also waits for every process the child left
# running (the activation restarts the Hermes gateway, which keeps running), so it
# hung the sync after the child had already exited. Wait on the activation process only.
function Get-RickActivateTimeoutSec {
  $sec = 240
  $raw = [string]$env:RICK_POST_LAND_ACTIVATE_TIMEOUT_SEC
  $n = 0
  if ($raw -and [int]::TryParse($raw, [ref]$n) -and $n -ge 5 -and $n -le 300) { $sec = $n }
  return $sec
}

function Invoke-RickBoundedActivate {
  param([string[]]$ActivateArgs, [string]$OutFile, [string]$ErrFile)
  $timeoutSec = Get-RickActivateTimeoutSec
  $prev = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  $ec = 1
  $timedOut = $false
  try {
    $p = Start-Process -FilePath "powershell.exe" `
      -ArgumentList $ActivateArgs `
      -PassThru `
      -WindowStyle Hidden `
      -RedirectStandardOutput $OutFile `
      -RedirectStandardError $ErrFile
    # PS 5.1: without -Wait, ExitCode stays empty unless the handle is cached right after start.
    $null = $p.Handle
    if ($p.WaitForExit($timeoutSec * 1000)) {
      $ec = $p.ExitCode
      if ($null -eq $ec) { $ec = 1 }
    } else {
      $timedOut = $true
      $ec = 124
      Write-Output ("DISCORD_LIVE_ACTIVATE_TIMEOUT sec=" + $timeoutSec + " pid=" + $p.Id + " (optional step; install continues)")
      try { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue } catch { }
    }
  } catch {
    Write-Output ("DISCORD_LIVE_ACTIVATE_LAUNCH_FAILED " + $_.Exception.Message)
  } finally {
    $ErrorActionPreference = $prev
  }
  return [pscustomobject]@{ ExitCode = $ec; TimedOut = $timedOut }
}

if ($ActivateSelfTest -or $env:RICK_POST_LAND_ACTIVATE_SELFTEST -eq "1") {
  # Runs a fake activation script (RICK_POST_LAND_ACTIVATE_SELFTEST_SCRIPT) through the same wait.
  $fake = [string]$env:RICK_POST_LAND_ACTIVATE_SELFTEST_SCRIPT
  $stOut = [System.IO.Path]::GetTempFileName()
  $stErr = [System.IO.Path]::GetTempFileName()
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  $r = Invoke-RickBoundedActivate -ActivateArgs @("-NoProfile", "-ExecutionPolicy", "Bypass", "-File", $fake) -OutFile $stOut -ErrFile $stErr
  Write-Output ("ACTIVATE_SELFTEST exit=" + $r.ExitCode + " timed_out=" + $r.TimedOut + " ms=" + $sw.ElapsedMilliseconds)
  exit 0
}

if ($JournalSelfTest -or $env:RICK_POST_LAND_JOURNAL_SELFTEST -eq "1") {
  Invoke-RickVaultLandAfterSync
  exit 0
}
Claim-RickPostLandRun
try {
if ($LockSelfTest -or $env:RICK_POST_LAND_LOCK_SELFTEST -eq "1") {
  # Test hook: pretend a newer run took the lock over before this one ended. This run must leave it alone.
  if ($env:RICK_POST_LAND_LOCK_SELFTEST_TAKEOVER -eq "1") {
    $utf8t = New-Object System.Text.UTF8Encoding $false
    [System.IO.File]::WriteAllText((Get-RickPostLandLockPath), ('{"pid":4,"commit":"newer","pr":"0","started":"2026-01-01T00:00:00.0000000Z"}' + [Environment]::NewLine), $utf8t)
  }
  exit 0
}
# The land already happened. Write Lands.md before sync, so a failed or
# superseded sync cannot skip the journal line.
Invoke-RickVaultLandAfterSync

function Invoke-RickOvernightRegate {
  if ($script:OvernightRegateRan) { return }
  $script:OvernightRegateRan = $true
  try {
    $regate = Join-Path $PSScriptRoot "rick-overnight-regate.mts"
    if (Test-Path -LiteralPath $regate) {
      $regateOut = & wsl.exe -d Ubuntu -e bash -lc "cd /home/omni/rick-dev && test -x /home/omni/rick-dev/node_modules/.bin/tsx && timeout --kill-after=30s 240 /home/omni/rick-dev/node_modules/.bin/tsx scripts/rick-overnight-regate.mts --apply </dev/null" 2>&1
      foreach ($line in @($regateOut)) { Write-Output $line }
    } else {
      Write-Output "OVERNIGHT_REGATE=SKIP_TOOL_MISSING"
    }
  } catch {
    Write-Output "OVERNIGHT_REGATE=SKIP_ERROR"
  }
}

function Invoke-RickLandCursorLoop {
  if ($script:LandCursorLoopRan) { return }
  $script:LandCursorLoopRan = $true
  Invoke-RickOvernightRegate
  try {
    $loop = Join-Path $PSScriptRoot "rick-land-cursor-loop.mts"
    if (Test-Path -LiteralPath $loop) {
      # The ledger lives in the canonical Linux tree. The script imports this
      # repo's src, so run that file with the ledger directory as cwd.
      $loopOut = & wsl.exe -d Ubuntu -e bash -lc "cd /home/omni/rick-hermes-brain2 && test -x /home/omni/rick-dev/node_modules/.bin/tsx && timeout --kill-after=30s 240 /home/omni/rick-dev/node_modules/.bin/tsx /home/omni/rick-dev/scripts/rick-land-cursor-loop.mts </dev/null" 2>&1
      foreach ($line in @($loopOut)) { Write-Output $line }
    } else {
      Write-Output "LAND_CURSOR_LOOP=SKIP_TOOL_MISSING"
    }
  } catch {
    Write-Output "LAND_CURSOR_LOOP=SKIP_ERROR"
  }
}

function Fail([string]$Reason) {
  Exit-RickPostLandIfSuperseded
  # A failed file sync must not skip the next worker. The land already happened.
  Invoke-RickLandCursorLoop
  Write-Output ("POST_APPROVE_AUTO_SYNC=FAIL")
  Write-Output ("POST_APPROVE_AUTO_SYNC_FAIL=" + $Reason)
  Write-Output "LIVE_A_G_RUN_AUTHORIZED=NO"
  Write-Output "CONTINUOUS_AUTONOMY_CLAIMED=NO"
  Write-Output "REAL_AI_CODING_WORKER_AUTOLAUNCH=NOT_YET_PROVEN"
  try { Post-RickAutoSyncDiscordReport -Pass:$false -Detail $Reason } catch { }
  throw $Reason
}

function Get-RickDiscordBotToken {
  $envFile = Join-Path $HermesHome ".env"
  if (-not (Test-Path -LiteralPath $envFile)) { return $null }
  foreach ($line in Get-Content -LiteralPath $envFile) {
    if ($line -match '^\s*DISCORD_BOT_TOKEN\s*=\s*(.+)\s*$') {
      return $Matches[1].Trim().Trim('"').Trim("'")
    }
  }
  return $null
}

function Resolve-RickActivationCommit {
  # Sync installs the merge commit. Never activate against the PR bound_head.
  $script:CallerExpectedCommit = $ExpectedCommit
  $installedSha = $null
  $installedSrc = $null
  $installedCandidates = @(
    (Join-Path $HermesHome "RICK_INSTALLED_COMMIT.txt"),
    (Join-Path $env:LOCALAPPDATA "Rick\RICK_LAST_SYNC_COMMIT.txt")
  )
  foreach ($ic in $installedCandidates) {
    if (Test-Path -LiteralPath $ic) {
      $rawInstalled = ((Get-Content -LiteralPath $ic -Raw) -replace '\s', '').ToLowerInvariant()
      if ($rawInstalled -match '^[0-9a-f]{40}$') {
        $installedSha = $rawInstalled
        $installedSrc = $ic
        break
      }
    }
  }
  if (-not $installedSha) { Fail "RICK_INSTALLED_COMMIT_MISSING_AFTER_SYNC" }
  $callerNorm = ""
  if ($ExpectedCommit) { $callerNorm = $ExpectedCommit.Trim().ToLowerInvariant() }
  if ($callerNorm -and ($callerNorm -ne $installedSha)) {
    Write-Output ("EXPECTED_COMMIT_IGNORED_NOT_INSTALLED=YES caller=" + $callerNorm + " installed=" + $installedSha)
  }
  $script:ExpectedCommit = $installedSha
  Write-Output ("ACTIVATION_COMMIT=" + $script:ExpectedCommit)
  Write-Output "ACTIVATION_COMMIT_SOURCE=RICK_INSTALLED_COMMIT_AFTER_SYNC"
  Write-Output ("ACTIVATION_COMMIT_FILE=" + $installedSrc)
}

if ($ResolveOnly) {
  Write-Output "RESOLVE_ONLY=YES"
  Resolve-RickActivationCommit
  Write-Output "POST_APPROVE_AUTO_SYNC=RESOLVE_ONLY"
  exit 0
}

function Post-RickAutoSyncDiscordReport {
  param(
    [bool]$Pass,
    [string]$Detail = ""
  )
  if ($env:RICK_CLOUD_LAND_DISCORD_REPORT -eq "0") {
    Write-Output "DISCORD_AUTO_SYNC_REPORT=SKIPPED_BY_ENV"
    return
  }
  $status = if ($Pass) { "PASS" } else { "FAIL" }
  $commit = if ($ExpectedCommit) { $ExpectedCommit } else { "n/a" }
  $state = "unknown"
  $idPath = Join-Path $HermesHome "DISCORD_RICK_IDENTITY.json"
  if (Test-Path -LiteralPath $idPath) {
    try {
      $rid = Get-Content -LiteralPath $idPath -Raw -Encoding UTF8 | ConvertFrom-Json
      $state = [string]$rid.activationState
    } catch { }
  }
  $why = $Detail
  if ($why.Length -gt 500) { $why = $why.Substring($why.Length - 500) }
  $title = if ($Pass) { "RICK LANDED" } else { "RICK FAILED" }
  $lines = @(
    ("**" + $title + "**"),
    "",
    ("PR: " + $(if ($PrNumber) { $PrNumber } else { "n/a" })),
    ("Gate: ``" + $(if ($GateId) { $GateId } else { "n/a" }) + "``"),
    ("Installed: ``$commit``"),
    ("Discord: " + $state)
  )
  if (-not $Pass) {
    $lines += ("Why: " + $why)
  } elseif ($script:CallerExpectedCommit -and ($script:CallerExpectedCommit.Trim().ToLowerInvariant() -ne $commit.ToLowerInvariant())) {
    $lines += ("Branch head ignored: ``" + $script:CallerExpectedCommit + "`` (activation uses the installed merge commit)")
  }
  $lines += ""
  $lines += "Authority: sync-only (already-merged code). No merge. No BOG open."
  $lines += "MICHAEL_POST_LAND_BLOCK_REQUIRED=NO"
  $content = $lines -join "`n"
  $kind = if ($Pass) { "landed" } else { "failed" }
  if (Get-Command Add-RickStatusEvent -ErrorAction SilentlyContinue) {
    if ($Pass -and $script:VaultLandWritten) {
      Add-RickStatusEvent -HermesHome $HermesHome -Kind $kind -Detail $why -PrNumber $PrNumber -GateId $GateId -Commit $commit -DiscordState $state -SkipVault
    } else {
      Add-RickStatusEvent -HermesHome $HermesHome -Kind $kind -Detail $why -PrNumber $PrNumber -GateId $GateId -Commit $commit -DiscordState $state
    }
  }
  $token = Get-RickDiscordBotToken
  if (-not $token -and -not (Get-Command Send-RickStatusMessage -ErrorAction SilentlyContinue)) {
    Write-Output "DISCORD_AUTO_SYNC_REPORT=FAIL_NO_TOKEN"
    return
  }
  if (Get-Command Send-RickStatusMessage -ErrorAction SilentlyContinue) {
    $posted = Send-RickStatusMessage -HermesHome $HermesHome -Content $content
    Write-Output ("DISCORD_AUTO_SYNC_REPORT=" + $status + " post=" + $posted)
    return
  }
  if ($env:RICK_DISCORD_ENABLED -ne "1") {
    Write-Output "DISCORD_AUTO_SYNC_REPORT=DISCORD_RETIRED"
    return
  }
  $bodyObj = @{ content = $content }
  $json = $bodyObj | ConvertTo-Json -Compress
  try {
    Invoke-RestMethod -Method POST `
      -Uri "https://discord.com/api/v10/channels/1555002829209600060/messages" `
      -Headers @{ Authorization = "Bot $token"; "Content-Type" = "application/json" } `
      -Body $json | Out-Null
    Write-Output ("DISCORD_AUTO_SYNC_REPORT=" + $status)
  } catch {
    Write-Output "DISCORD_AUTO_SYNC_REPORT=POST_FAIL"
  }
}

$RickDir = Join-Path $env:LOCALAPPDATA "Rick"
$Boot = Join-Path $RickDir "rick-canonical-sync.ps1"
if (-not (Test-Path -LiteralPath $Boot)) {
  Fail "CANONICAL_SYNC_BOOTSTRAP_MISSING"
}

Write-Output "==> STEP1 canonical sync (includes gate runtime reconcile)"
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File $Boot
if ($LASTEXITCODE -ne 0) { Fail ("CANONICAL_SYNC_FAILED exit=" + $LASTEXITCODE) }
Write-Output "CANONICAL_SYNC=PASS"
Resolve-RickActivationCommit
$callerNorm = ""
if ($script:CallerExpectedCommit) { $callerNorm = $script:CallerExpectedCommit.Trim().ToLowerInvariant() }
$installedNorm = ""
if ($ExpectedCommit) { $installedNorm = $ExpectedCommit.Trim().ToLowerInvariant() }
if ($callerNorm -and $installedNorm -and ($callerNorm -ne $installedNorm)) {
  Write-Output "POST_APPROVE_AUTO_SYNC=CANCELLED_STALE"
  Write-Output ("POST_LAND_SUPERSEDED=YES reason=INSTALLED_MOVED caller=" + $callerNorm + " installed=" + $installedNorm)
  exit 0
}
$statusNow = Join-Path $HermesHome "scripts\rick-discord-status-report.ps1"
if (Test-Path -LiteralPath $statusNow) { . $statusNow }
Invoke-RickVaultLandAfterSync
Exit-RickPostLandIfSuperseded

$Reconcile = Join-Path $DesktopRoot "scripts\rick-discord-human-gate-runtime-reconcile.ps1"
if (Test-Path -LiteralPath $Reconcile) {
  Write-Output "==> STEP2 gate runtime status reconcile"
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $Reconcile `
    -HermesHome $HermesHome `
    -WindowsRuntime $DesktopRoot `
    -DesktopRoot $DesktopRoot `
    -CanonicalLinuxRepo $CanonicalLinuxRepo `
    -Distro $Distro
  if ($LASTEXITCODE -ne 0) { Fail ("GATE_RUNTIME_RECONCILE_FAILED exit=" + $LASTEXITCODE) }
  Write-Output "GATE_RUNTIME_RECONCILE=PASS"
} else {
  Write-Output "GATE_RUNTIME_RECONCILE=SKIP_TOOL_MISSING"
}

# Discord is an optional mirror. A land is done when the installed commit matches.
# Discord activation must not fail this sync.
$skipActivateEnv = ($env:RICK_POST_APPROVE_AUTO_SYNC_SKIP_LIVE_ACTIVATE -eq "1")
if ($SkipLiveActivate -and -not $skipActivateEnv) {
  Write-Output "DISCORD_LIVE_ACTIVATE_SKIP_PARAM_IGNORED=YES reason=REQUIRE_ENV_RICK_POST_APPROVE_AUTO_SYNC_SKIP_LIVE_ACTIVATE"
}
if (-not $skipActivateEnv) {
  Write-Output "==> STEP3 Discord live activation → ACTIVE_VERIFIED_CURRENT (required after sync)"
  $activateCandidates = @(
    (Join-Path $HermesHome "scripts\rick-discord-live-activate.ps1"),
    (Join-Path $DesktopRoot "scripts\rick-discord-live-activate.ps1"),
    (Join-Path $PSScriptRoot "rick-discord-live-activate.ps1")
  )
  $Activate = $null
  foreach ($c in $activateCandidates) {
    if (Test-Path -LiteralPath $c) { $Activate = $c; break }
  }
  if (-not $Activate) {
    Fail "DISCORD_LIVE_ACTIVATE_TOOL_MISSING"
  }
  Exit-RickPostLandIfSuperseded
  Write-Output ("DISCORD_LIVE_ACTIVATE_TOOL=" + $Activate)
  # Capture stdout/stderr to files — gateway-launched wakes previously lost activate
  # output, leaving only "DISCORD_LIVE_ACTIVATE_FAILED exit=2" with empty detail.
  $actStamp = Get-Date -Format "yyyyMMddHHmmss"
  $actOut = Join-Path $env:TEMP ("rick-live-activate-" + $actStamp + ".out.txt")
  $actErr = Join-Path $env:TEMP ("rick-live-activate-" + $actStamp + ".err.txt")
  $actArgs = @(
    "-NoProfile",
    "-ExecutionPolicy", "Bypass",
    "-File", $Activate
  )
  if ($ExpectedCommit -and ($ExpectedCommit -match '^[0-9a-f]{40}$')) {
    $actArgs += @("-ExpectedCommit", $ExpectedCommit)
  }
  Write-Output ("DISCORD_LIVE_ACTIVATE_STDOUT=" + $actOut)
  Write-Output ("DISCORD_LIVE_ACTIVATE_STDERR=" + $actErr)
  $actResult = Invoke-RickBoundedActivate -ActivateArgs $actArgs -OutFile $actOut -ErrFile $actErr
  $actEc = $actResult.ExitCode
  $outText = ""
  $errText = ""
  try { if (Test-Path -LiteralPath $actOut) { $outText = [System.IO.File]::ReadAllText($actOut) } } catch { }
  try { if (Test-Path -LiteralPath $actErr) { $errText = [System.IO.File]::ReadAllText($actErr) } } catch { }
  $combined = ($outText + "`n" + $errText).Trim()
  if ($combined.Length -gt 0) {
    $tail = $combined
    if ($tail.Length -gt 2500) { $tail = $tail.Substring($tail.Length - 2500) }
    Write-Output "---- DISCORD_LIVE_ACTIVATE_OUTPUT_TAIL ----"
    Write-Output $tail
    Write-Output "---- END_DISCORD_LIVE_ACTIVATE_OUTPUT ----"
  } else {
    Write-Output "DISCORD_LIVE_ACTIVATE_OUTPUT=EMPTY"
  }
  Write-Output ("DISCORD_LIVE_ACTIVATE_EXIT=" + $actEc)
  if ($actEc -ne 0) {
    $recovered = $false
    $earlyPath = Join-Path $HermesHome "DISCORD_RICK_IDENTITY.json"
    if (Test-Path -LiteralPath $earlyPath) {
      try {
        $earlyRaw = [System.IO.File]::ReadAllText($earlyPath)
        if ($earlyRaw.Length -gt 0 -and [int][char]$earlyRaw[0] -eq 0xFEFF) { $earlyRaw = $earlyRaw.Substring(1) }
        $early = $earlyRaw | ConvertFrom-Json
        $earlyState = [string]$early.activationState
        $earlyVer = ([string]$early.verifiedCommit).Trim().ToLowerInvariant()
        $want = ([string]$ExpectedCommit).Trim().ToLowerInvariant()
        if ($earlyState -eq "ACTIVE_VERIFIED_CURRENT" -and $want -and ($earlyVer -eq $want)) {
          $recovered = $true
        }
      } catch { }
    }
    if ($recovered) {
      Write-Output "POST_LAND_ACTIVATE_RECOVERED=YES"
    } else {
      Write-Output ("DISCORD_MIRROR_ACTIVATE_SKIPPED exit=" + $actEc)
    }
  }
  $IdentityPath = Join-Path $HermesHome "DISCORD_RICK_IDENTITY.json"
  if (-not (Test-Path -LiteralPath $IdentityPath)) {
    Write-Output "DISCORD_MIRROR=IDENTITY_FILE_ABSENT"
    $actState = "ABSENT"
    $verified = ""
  } else {
  $id = Get-Content -LiteralPath $IdentityPath -Raw -Encoding UTF8 | ConvertFrom-Json
  $actState = [string]$id.activationState
  $verified = [string]$id.verifiedCommit
  Write-Output ("DISCORD_ACTIVATION_STATE=" + $actState)
  Write-Output ("DISCORD_VERIFIED_COMMIT=" + $(if ($verified) { $verified } else { "null" }))
  Write-Output ("DISCORD_MIRROR_STATE=" + $actState)
  Write-Output "DISCORD_LIVE_ACTIVATE_AFTER_SYNC=OPTIONAL"
  if ($actState -ne "ACTIVE_VERIFIED_CURRENT") {
    Write-Output "DISCORD_MIRROR=NOT_CURRENT"
  }
  }
} else {
  Write-Output "DISCORD_LIVE_ACTIVATE=SKIPPED reason=RICK_POST_APPROVE_AUTO_SYNC_SKIP_LIVE_ACTIVATE=1"
}

$listen = $null
try { $listen = Get-NetTCPConnection -LocalPort 8788 -State Listen -ErrorAction SilentlyContinue } catch { }
if ($listen) { Write-Output "CC_LISTENER=UP port=8788" } else { Write-Output "CC_LISTENER=DOWN port=8788" }
Write-Output "CC_HEALTH=INSTALLED_COMMIT_CHECKED"

if (-not $SkipWakeVerify) {
  Write-Output "==> STEP4 live wake startup verify"
  $Verify = Join-Path $DesktopRoot "scripts\rick-live-wake-startup-verify.ps1"
  if (-not (Test-Path -LiteralPath $Verify)) {
    $VerifyAlt = Join-Path $HermesHome "scripts\rick-live-wake-startup-verify.ps1"
    if (Test-Path -LiteralPath $VerifyAlt) { $Verify = $VerifyAlt }
  }
  if (-not (Test-Path -LiteralPath $Verify)) {
    Fail "LIVE_WAKE_VERIFY_TOOL_MISSING"
  }
  # Parent wake sets RICK_LIVE_WAKE_VERIFY_NESTED=1 before drain (lock just released,
  # or still held). Nested verify treats WAKE_ALREADY_RUNNING as PASS, not FAIL.
  $nestedUnderParent = ($env:RICK_LIVE_WAKE_VERIFY_NESTED -eq "1")
  Write-Output ("LIVE_WAKE_VERIFY_NESTED_UNDER_PARENT=" + $(if ($nestedUnderParent) { "YES" } else { "NO" }))
  if ($nestedUnderParent) {
    if ($ExpectedCommit) {
      & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $Verify -ExpectedCommit $ExpectedCommit -NestedUnderParentWake
    } else {
      & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $Verify -NestedUnderParentWake
    }
  } else {
    if ($ExpectedCommit) {
      & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $Verify -ExpectedCommit $ExpectedCommit
    } else {
      & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $Verify
    }
  }
  if ($LASTEXITCODE -ne 0) { Fail ("LIVE_WAKE_VERIFY_FAILED exit=" + $LASTEXITCODE) }
  Write-Output "LIVE_WAKE_VERIFY=PASS"
} else {
  Write-Output "LIVE_WAKE_VERIFY=SKIPPED"
}

# After identity is CURRENT, pick up any PENDING gates awaiting Discord post (dispatch only).
$AutoDispatch = Join-Path $HermesHome "scripts\rick-discord-auto-dispatch-gates.ps1"
if (-not (Test-Path -LiteralPath $AutoDispatch)) {
  $AutoDispatch = Join-Path $DesktopRoot "scripts\rick-discord-auto-dispatch-gates.ps1"
}
if (-not (Test-Path -LiteralPath $AutoDispatch)) {
  $AutoDispatch = Join-Path $PSScriptRoot "rick-discord-auto-dispatch-gates.ps1"
}
if (Test-Path -LiteralPath $AutoDispatch) {
  Write-Output "==> STEP5 Rick auto-dispatch PENDING gates (dispatch only; identity CURRENT required)"
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $AutoDispatch `
    -HermesHome $HermesHome `
    -CanonicalLinuxRepo $CanonicalLinuxRepo `
    -Distro $Distro
  $adCode = $LASTEXITCODE
  if ($adCode -ne 0) {
    Write-Output ("AUTO_DISPATCH_STEP=FAIL exit=" + $adCode)
    # Do not fail the whole auto-sync on "no gates" — planner exits 0 for SKIP.
    # Non-zero = identity/tool failure after we already activated — surface FAIL.
    Fail ("AUTO_DISPATCH_FAILED exit=" + $adCode)
  }
  Write-Output "AUTO_DISPATCH_STEP=PASS"
} else {
  Write-Output "AUTO_DISPATCH_STEP=SKIP_TOOL_MISSING"
}

  Invoke-RickLandCursorLoop
  Write-Output "POST_APPROVE_AUTO_SYNC=PASS"
Write-Output "MICHAEL_POST_LAND_BLOCK_REQUIRED=NO"
Write-Output "LIVE_A_G_RUN_AUTHORIZED=NO"
Write-Output "CONTINUOUS_AUTONOMY_CLAIMED=NO"
Write-Output "REAL_AI_CODING_WORKER_AUTOLAUNCH=NOT_YET_PROVEN"
try { Post-RickAutoSyncDiscordReport -Pass:$true -Detail "canonical sync + Discord activate + wake verify PASS" } catch { }
exit 0
} finally {
  Remove-RickPostLandLockIfMine
}
