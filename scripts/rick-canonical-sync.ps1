#Requires -Version 5.1
# Rick permanent canonical sync bootstrapper (Slice A2 WSL native transport).
# Authorization: APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A2_ANTI_STALE_CORE
#
# Stable install path:
#   %LOCALAPPDATA%\Rick\rick-canonical-sync.ps1
#
# 2.0.4-a2: Invoke-WslNative uses call operator + argument-array splat
#   (& wsl.exe @wslArgs) - same semantics as Michael's proven-good direct PS:
#   & wsl.exe -d Ubuntu -e test -e /home/omni/rick-hermes-brain2
# NEVER Start-Process -ArgumentList on the critical WSL path.
# NEVER param name $Args (collides with automatic $args).
# NEVER transport compound shell programs through bash -lc $variable.
# ROOT_CAUSE fixed: PS51_INVOKE_WSL_NATIVE_START_PROCESS_ARGV_DIVERGENCE
# (2.0.3-a2 Start-Process ArgumentList + $Args param -> path probe exit=1 while
#  direct call-operator identical argv exits 0).
# Prior: PS51_WSL_BASH_LC_VARIABLE_ARGUMENT_SPLIT (2.0.2-a2 bash -lc).
#
# Preserved: exit-code repo probes; distinct failure codes; separate SHA/remote;
# strict ^[0-9a-f]{40}$; binary-safe git archive --output (no PS text of tar bytes);
# WORKTREE_HEAD_REQUIRED_TO_MATCH_ORIGIN_MAIN = NO
# EXPORT_SOURCE = VERIFIED_ORIGIN_MAIN_SHA
# CRITICAL_PATH_BASH_LC_REQUIRED = NO

# -ReconcileSelfTest is for tests only: it runs the staging reconcile step alone on a temp repo.
param(
  [switch]$ReconcileSelfTest,
  [string]$SelfTestRepo = "",
  [string]$SelfTestCommit = "",
  [string]$SelfTestStaging = "",
  [string]$SelfTestDistro = "Ubuntu"
)

$ErrorActionPreference = "Stop"
$SyncToolVersion = "2.0.4-a2"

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

# Native WSL invocation: call operator + argument ARRAY splat (PS 5.1-safe).
# Reproduces: & wsl.exe -d <distro> -e <exe> <nativeArgs...>
# NO Start-Process. NO -ArgumentList. NO joined command-line string.
# NO Invoke-Expression. NO bash -lc. NO compound shell command.
# Param is NativeArgs - never $Args (automatic variable collision).
# stdout/stderr TEXT ONLY via 1>/2> temps; $LASTEXITCODE captured IMMEDIATELY
# after wsl.exe (before Get-Content / cleanup). Archive bytes never use these files.
function Invoke-WslNative {
  param(
    [string]$Distro,
    [string]$Exe,
    [string[]]$NativeArgs = @(),
    [switch]$CaptureStdout
  )
  $prevEap = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  $stdoutFile = [System.IO.Path]::GetTempFileName()
  $stderrFile = [System.IO.Path]::GetTempFileName()
  try {
    $wslArgs = @(
      "-d",
      $Distro,
      "-e",
      $Exe
    )
    if ($null -ne $NativeArgs -and $NativeArgs.Count -gt 0) {
      $wslArgs += @($NativeArgs)
    }
    # Exact call-operator semantics (do NOT join into one string).
    & wsl.exe @wslArgs 1> $stdoutFile 2> $stderrFile
    # Capture IMMEDIATELY - do not let Get-Content overwrite $LASTEXITCODE first.
    # Null ExitCode / null $LASTEXITCODE under PS 5.1 is fail-closed (treat as -1).
    $code = $LASTEXITCODE
    if ($null -eq $code) { $code = -1 } else { $code = [int]$code }
    $text = ""
    if ($CaptureStdout -and (Test-Path -LiteralPath $stdoutFile)) {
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

function Test-RickLooksLikeEnvDump {
  param([string]$Raw)
  if (-not $Raw) { return $false }
  if ($Raw -match 'BASH_ARGV|BASH_EXECUTION_STRING|BASH_VERSINFO') { return $true }
  if ($Raw.Length -gt 80) { return $true }
  return $false
}

# ---------------------------------------------------------------------------
# Reconcile the staging folder with what the TARGET commit declares it needs.
#
# This bootstrapper exports files with its own built-in list. The installed copy is always one sync
# behind the commit being installed, so a script added to the target's install list used to be missing
# from staging and the install BLOCKED "one sync late" (547 -> 551). Now, after the export, every
# script the target commit itself names is checked and any that are missing are exported from the
# same commit:
#   - scripts/RICK_INSTRUCTION_SCRIPTS.txt (the scripts Michael is told to run)
#   - the $hermesPollPack list inside the staged scripts/sync-hermes.ps1 (what the installer checks)
#   - scripts/RICK_CANONICAL_EXPORT_EXTRA.txt (optional: one repo path per line)
# A name that is not in the commit at all is left alone: the installer reports it, correctly.
# ---------------------------------------------------------------------------
function Get-RickDeclaredScriptNames {
  param([string]$StagingRoot)
  $names = New-Object System.Collections.Generic.List[string]
  $instr = Join-Path $StagingRoot "scripts\RICK_INSTRUCTION_SCRIPTS.txt"
  if (Test-Path -LiteralPath $instr) {
    foreach ($line in @(Get-Content -LiteralPath $instr)) {
      $t = ([string]$line).Trim()
      if ($t -and -not $t.StartsWith("#")) { $names.Add($t) }
    }
  }
  $syncPs1 = Join-Path $StagingRoot "scripts\sync-hermes.ps1"
  if (Test-Path -LiteralPath $syncPs1) {
    $text = [System.IO.File]::ReadAllText($syncPs1)
    $m = [regex]::Match($text, '\$hermesPollPack\s*=\s*@\(([\s\S]*?)\r?\n\s*\)')
    if ($m.Success) {
      foreach ($q in [regex]::Matches($m.Groups[1].Value, '"([^"\r\n]+)"')) {
        $names.Add($q.Groups[1].Value)
      }
    }
  }
  $out = @()
  foreach ($n in ($names | Select-Object -Unique)) {
    # plain file names only: no folders, no parent paths
    if ($n -match '^[A-Za-z0-9][A-Za-z0-9._-]*$') { $out += $n }
  }
  return $out
}

function Invoke-RickReconcileStaging {
  param(
    [string]$Distro,
    [string]$LinuxRepo,
    [string]$Commit,
    [string]$StagingRoot,
    [string]$WslStaging
  )
  $result = @{ Added = @(); NotInCommit = @(); Failed = $false }
  $missing = @()
  foreach ($n in @(Get-RickDeclaredScriptNames -StagingRoot $StagingRoot)) {
    $inScripts = Join-Path $StagingRoot ("scripts\" + $n)
    $inLib = Join-Path $StagingRoot ("control-center\lib\" + $n)
    if (-not (Test-Path -LiteralPath $inScripts) -and -not (Test-Path -LiteralPath $inLib)) { $missing += $n }
  }
  # optional extra paths the commit wants exported
  $extraList = Join-Path $StagingRoot "scripts\RICK_CANONICAL_EXPORT_EXTRA.txt"
  $extraPaths = @()
  if (Test-Path -LiteralPath $extraList) {
    foreach ($line in @(Get-Content -LiteralPath $extraList)) {
      $t = ([string]$line).Trim()
      if ($t -and -not $t.StartsWith("#") -and $t -notmatch '\.\.' -and $t -match '^[A-Za-z0-9._/-]+$') {
        if (-not (Test-Path -LiteralPath (Join-Path $StagingRoot ($t -replace '/', '\')))) { $extraPaths += $t }
      }
    }
  }
  $toExport = @()
  foreach ($n in $missing) {
    foreach ($rel in @(("scripts/" + $n), ("control-center/lib/" + $n))) {
      $probe = Invoke-WslNative -Distro $Distro -Exe "git" -NativeArgs @("-C", $LinuxRepo, "cat-file", "-e", ($Commit + ":" + $rel))
      if ($probe.ExitCode -eq 0) { $toExport += $rel; break }
    }
    if (-not ($toExport | Where-Object { $_ -like ("*/" + $n) })) { $result.NotInCommit += $n }
  }
  foreach ($rel in $extraPaths) {
    $probe = Invoke-WslNative -Distro $Distro -Exe "git" -NativeArgs @("-C", $LinuxRepo, "cat-file", "-e", ($Commit + ":" + $rel))
    if ($probe.ExitCode -eq 0) { $toExport += $rel } else { $result.NotInCommit += $rel }
  }
  if ($toExport.Count -gt 0) {
    $wslTar2 = $WslStaging.TrimEnd('/') + "/RICK_EXPORT_RECONCILE.tar"
    $archiveArgs2 = @("-C", $LinuxRepo, "-c", "core.quotepath=false", "archive", "--format=tar", ("--output=" + $wslTar2), $Commit) + @($toExport)
    $a2 = Invoke-WslNative -Distro $Distro -Exe "git" -NativeArgs $archiveArgs2
    if ($a2.ExitCode -ne 0) { $result.Failed = $true; return $result }
    $x2 = Invoke-WslNative -Distro $Distro -Exe "tar" -NativeArgs @("-xf", $wslTar2, "-C", $WslStaging)
    Invoke-WslNative -Distro $Distro -Exe "rm" -NativeArgs @("-f", $wslTar2) | Out-Null
    if ($x2.ExitCode -ne 0) { $result.Failed = $true; return $result }
    $result.Added = @($toExport)
  }
  return $result
}

function Write-RickReconcileReport {
  param($Result)
  foreach ($a in @($Result.Added)) { Write-Host ("    RECONCILE_ADDED=" + $a) }
  foreach ($n in @($Result.NotInCommit)) { Write-Host ("    RECONCILE_NOT_IN_COMMIT=" + $n) }
  if ($Result.Failed) { Write-Host "    RECONCILE_STAGING=FAILED" }
  elseif (@($Result.Added).Count -gt 0) { Write-Host ("    RECONCILE_STAGING=ADDED " + @($Result.Added).Count) }
  else { Write-Host "    RECONCILE_STAGING=OK (every script the target names is staged)" }
}

if ($ReconcileSelfTest) {
  $wslp = Invoke-WslNative -Distro $SelfTestDistro -Exe "wslpath" -NativeArgs @("-a", $SelfTestStaging) -CaptureStdout
  $r = Invoke-RickReconcileStaging -Distro $SelfTestDistro -LinuxRepo $SelfTestRepo -Commit $SelfTestCommit -StagingRoot $SelfTestStaging -WslStaging $wslp.Output
  Write-RickReconcileReport -Result $r
  if ($r.Failed) { exit 1 }
  exit 0
}

Write-Host "==> Rick canonical sync bootstrap ($SyncToolVersion)"
Write-Host "    GIT_PULL_ALLOWED_IN_WINDOWS_RUNTIME = NO"
Write-Host "    WORKTREE_HEAD_REQUIRED_TO_MATCH_ORIGIN_MAIN = NO"
Write-Host "    EXPORT_SOURCE = VERIFIED_ORIGIN_MAIN_SHA"
Write-Host "    REPO_PROBE_USES_EXIT_CODE = YES"
Write-Host "    CRITICAL_PATH_BASH_LC_REQUIRED = NO"
Write-Host "    DIRECT_WSL_NATIVE_INVOCATION = YES"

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

# Desktop /mnt/c Desktop is DESTINATION_ONLY - never treat as canonical git repo.
$assertDesktopGit = Join-Path $PSScriptRoot "rick-assert-not-desktop-git-repo.ps1"
if (Test-Path -LiteralPath $assertDesktopGit) {
  . $assertDesktopGit
  try {
    Assert-RickNotDesktopGitRepo -Path $LinuxRepo
  } catch {
    Write-RickBlocked -Reason "DESKTOP_PATH_NOT_GIT_REPO" -Detail ("canonicalLinuxRepo must not be Desktop runtime: " + $LinuxRepo)
  }
} else {
  $deskProbe = $LinuxRepo.Trim().ToLowerInvariant() -replace '\\', '/'
  if (
    $deskProbe -eq '/mnt/c/users/falle/onedrive/desktop/rick-hermes-brain' -or
    $deskProbe -match 'onedrive/desktop/rick-hermes-brain'
  ) {
    Write-RickBlocked -Reason "DESKTOP_PATH_NOT_GIT_REPO" -Detail ("canonicalLinuxRepo must not be Desktop runtime: " + $LinuxRepo)
  }
}

# ---------------------------------------------------------------------------
# Phased verification via DIRECT wsl -e <exe> <args> (no bash -lc).
# ---------------------------------------------------------------------------

# A. PATH EXISTS
$pathProbe = Invoke-WslNative -Distro $Distro -Exe "test" -NativeArgs @("-e", $LinuxRepo)
if ($pathProbe.ExitCode -ne 0) {
  Write-RickBlocked -Reason "CANONICAL_REPO_MISSING" -Detail ("path probe exit=" + $pathProbe.ExitCode + " path=" + $LinuxRepo)
}

# A2. GIT DIR
$gitDirProbe = Invoke-WslNative -Distro $Distro -Exe "test" -NativeArgs @("-d", ($LinuxRepo + "/.git"))
if ($gitDirProbe.ExitCode -ne 0) {
  Write-RickBlocked -Reason "CANONICAL_REPO_NOT_GIT" -Detail ("git dir probe exit=" + $gitDirProbe.ExitCode + " path=" + $LinuxRepo)
}

# A3. IS WORKTREE
$gitProbe = Invoke-WslNative -Distro $Distro -Exe "git" -NativeArgs @("-C", $LinuxRepo, "rev-parse", "--is-inside-work-tree") -CaptureStdout
if ($gitProbe.ExitCode -ne 0) {
  Write-RickBlocked -Reason "CANONICAL_REPO_NOT_GIT" -Detail ("git worktree probe exit=" + $gitProbe.ExitCode + " path=" + $LinuxRepo)
}

# B. REMOTE IDENTITY (independent direct git)
$remoteRes = Invoke-WslNative -Distro $Distro -Exe "git" -NativeArgs @("-C", $LinuxRepo, "remote", "get-url", "origin") -CaptureStdout
$RemoteUrl = ($remoteRes.Output -replace '[\r\n]', '').Trim()
if ($remoteRes.ExitCode -ne 0 -or -not $RemoteUrl) {
  Write-RickBlocked -Reason "CANONICAL_REMOTE_INVALID" -Detail ("exit=" + $remoteRes.ExitCode + " remote empty or unreachable")
}
if (Test-RickLooksLikeEnvDump -Raw $RemoteUrl) {
  Write-RickBlocked -Reason "CANONICAL_REMOTE_INVALID" -Detail "remote output looks like env dump (bash -lc transport bug)"
}
$remoteOk = $false
foreach ($needle in @("rick-hermes-brain2", "michael-hall")) {
  if ($RemoteUrl.ToLower().Contains($needle.ToLower())) { $remoteOk = $true }
}
if (-not $remoteOk) {
  Write-RickBlocked -Reason "CANONICAL_REMOTE_INVALID" -Detail $RemoteUrl
}

# C. fetch origin main (exit code only; stderr separated)
$fetched = Invoke-WslNative -Distro $Distro -Exe "git" -NativeArgs @("-C", $LinuxRepo, "fetch", "origin", "main")
if ($fetched.ExitCode -ne 0) {
  Write-RickBlocked -Reason "CANONICAL_FETCH_FAILED" -Detail ("fetch exit=" + $fetched.ExitCode + " repo=" + $LinuxRepo)
}

# D+E. exact origin/main SHA via refs/remotes/origin/main (NEVER worktree HEAD)
$shaRes = Invoke-WslNative -Distro $Distro -Exe "git" -NativeArgs @("-C", $LinuxRepo, "rev-parse", "refs/remotes/origin/main") -CaptureStdout
$CanonicalCommit = ($shaRes.Output -replace '\s', '').ToLowerInvariant()
if (Test-RickLooksLikeEnvDump -Raw $shaRes.Output) {
  Write-RickBlocked -Reason "CANONICAL_COMMIT_INVALID" -Detail "CANONICAL_COMMIT_OUTPUT_CONTAINS_ENV_DUMP=YES (bash transport bug)"
}
if ($shaRes.ExitCode -ne 0 -or -not (Test-RickExactCommitSha -Sha $CanonicalCommit)) {
  Write-RickBlocked -Reason "CANONICAL_COMMIT_INVALID" -Detail ("got=[" + $shaRes.Output + "] exit=" + $shaRes.ExitCode + " require ^[0-9a-f]{40}$ from refs/remotes/origin/main")
}

Write-Host "    CANONICAL_COMMIT = $CanonicalCommit"
Write-Host "    ORIGIN_REMOTE    = $RemoteUrl"

# F. Staging root under LocalAppData\Rick
$StagingRoot = Join-Path $RickDir ("canonical-staging\" + $CanonicalCommit.Substring(0, 12))
if (Test-Path -LiteralPath $StagingRoot) {
  Remove-Item -LiteralPath $StagingRoot -Recurse -Force -ErrorAction SilentlyContinue
}
New-Item -ItemType Directory -Force -Path $StagingRoot | Out-Null

# Convert Windows staging path to WSL path (wslpath is a native exe; args separate)
$wslPathRes = Invoke-WslNative -Distro $Distro -Exe "wslpath" -NativeArgs @("-a", $StagingRoot) -CaptureStdout
$wslStaging = $null
if ($wslPathRes.ExitCode -eq 0 -and $wslPathRes.Output) {
  $wslStaging = ($wslPathRes.Output -replace '[\r\n]', '').Trim()
}
if (-not $wslStaging) {
  Write-RickBlocked -Reason "CANONICAL_EXPORT_FAILED" -Detail ("WSLPATH_STAGING_FAILED " + $StagingRoot)
}

# BINARY-SAFE export: git archive --output=<tar> then tar -xf (NO shell pipeline, NO PS text of tar)
$wslTar = $wslStaging.TrimEnd('/') + "/RICK_EXPORT.tar"
$archivePaths = @(
  "rick/SOUL.md",
  "rick/CHARTER.md",
  "rick/HUMAN-MODEL.md",
  "rick/MEMORY-POLICY.md",
  "rick/ACTIVE-PHASE.md",
  "hermes/.env.example",
  ".hermes/skills",
  ".hermes/plugins",
  "control-center/server.js",
  "control-center/package.json",
  "control-center/README.md",
  "control-center/SECURITY.md",
  "control-center/.gitignore",
  "control-center/lib",
  "control-center/migrations",
  "control-center/public",
  "control-center/test/app-api-contract.test.js",
  "scripts/sync-hermes.ps1",
  "scripts/rick-canonical-sync.ps1",
  "scripts/start-control-center.ps1",
  "scripts/rick-control-center-keepalive.ps1",
  "scripts/rick-survive-reboots.ps1",
  "scripts/rick-status.ps1",
  "scripts/verify-ollama.ps1",
  "scripts/rick-hermes-enable-user-plugin.py",
  "scripts/rick-controller-wake-once.ps1",
  "scripts/rick-live-wake-startup-verify.ps1",
  "scripts/rick-discord-live-activate.ps1",
  "scripts/rick-discord-version-verify.ps1",
  "scripts/rick-discord-human-gate-runtime-reconcile.ps1",
  "scripts/rick-post-approve-auto-sync.ps1",
  "scripts/rick-discord-auto-dispatch-gates.ps1",
  "scripts/rick-discord-self-heal.ps1",
  "scripts/rick-discord-daily-summary.ps1",
  "scripts/rick-discord-status-report.ps1",
  "scripts/rick-vault-journal.ps1",
  "scripts/set-cursor-key.ps1",
  "scripts/set-youtube-key.ps1",
  "scripts/set-etsy-key.ps1",
  "scripts/set-ntfy.ps1",
  "scripts/ntfy-push.mjs",
  "scripts/rick-ntfy-watch.mjs",
  "scripts/rick-app-alerts.mjs",
  "scripts/rick-phone-alerts.mjs",
  "scripts/rick-phone-alert-watch.mjs",
  "scripts/rick-morning-summary-watch.mjs",
  "scripts/rick-morning-summary-smoke.mjs",
  "scripts/rick-phone-alerts-smoke.mjs",
  "scripts/healthchecks-ping.mjs",
  "scripts/set-healthchecks.ps1",
  "scripts/rick-permanent-watchdog.ps1",
  "scripts/rick-watchdog-pass.sh",
  "scripts/rick-sentinel.ps1",
  "scripts/rick-nightly-backup.ps1",
  "scripts/rick-offsite-backup.ps1",
  "scripts/rick-review-md-pickup.mjs",
  "scripts/rick-close-landed-jobs.mts",
  "scripts/rick-reconcile-workers.mts",
  "scripts/rick-health-fix-workers.ps1",
  "scripts/rick-bak-cleanup.ps1",
  "scripts/rick-bak-cleanup.mjs",
  "scripts/set-cc-password.ps1",
  "scripts/set-cc-password.mjs",
  "scripts/RICK_INSTRUCTION_SCRIPTS.txt",
  "scripts/rick-market-report.mts",
  "scripts/rick-income-experiment-check.mts",
  "scripts/rick-income-opportunity-weekly.mts",
  "scripts/rick-trademark-check.mts",
  "scripts/rick-platform-policy-watch.mts",
  "scripts/rick-platform-policy-check.mts",
  "scripts/rick-supervisor-buyer-review.mts",
  "scripts/rick-evals-run.mts",
  "scripts/rick-evals-before-model-switch.mts",
  "scripts/rick-cost-efficiency-record.mts",
  "scripts/rick-cost-efficiency-monthly.mts",
  "scripts/rick-land-cursor-loop.mts",
  "scripts/rick-loop-doctor.ps1",
  "scripts/rick-loop-doctor.mts",
  "scripts/rick-core-health.mts",
  "scripts/rick-land-cursor-loop-smoke.mts",
  "scripts/rick-autonomous-controller-cli.ts",
  "rick/runtime/RICK_CANONICAL_SYNC.defaults.json"
)

$archiveArgs = @(
  "-C", $LinuxRepo,
  "-c", "core.quotepath=false",
  "archive",
  "--format=tar",
  ("--output=" + $wslTar),
  $CanonicalCommit
) + $archivePaths

$archived = Invoke-WslNative -Distro $Distro -Exe "git" -NativeArgs $archiveArgs
if ($archived.ExitCode -ne 0) {
  Write-RickBlocked -Reason "CANONICAL_EXPORT_FAILED" -Detail ("git archive --output failed for " + $CanonicalCommit + " exit=" + $archived.ExitCode)
}

# Validate tar listing (text stdout only; not binary tar bytes)
$tarList = Invoke-WslNative -Distro $Distro -Exe "tar" -NativeArgs @("-tf", $wslTar) -CaptureStdout
if ($tarList.ExitCode -ne 0 -or -not $tarList.Output) {
  Write-RickBlocked -Reason "CANONICAL_EXPORT_FAILED" -Detail ("tar -tf validation failed exit=" + $tarList.ExitCode)
}
if ($tarList.Output -notmatch 'rick/SOUL\.md' -or $tarList.Output -notmatch 'scripts/rick-canonical-sync\.ps1') {
  Write-RickBlocked -Reason "CANONICAL_EXPORT_FAILED" -Detail "tar listing missing required members"
}

# Extract into staging (binary stays in WSL filesystem; never through PS variables)
$extracted = Invoke-WslNative -Distro $Distro -Exe "tar" -NativeArgs @("-xf", $wslTar, "-C", $wslStaging)
if ($extracted.ExitCode -ne 0) {
  Write-RickBlocked -Reason "CANONICAL_EXPORT_FAILED" -Detail ("tar -xf failed exit=" + $extracted.ExitCode)
}

# Remove tar after extract (best-effort)
Invoke-WslNative -Distro $Distro -Exe "rm" -NativeArgs @("-f", $wslTar) | Out-Null

# The built-in list above is this (installed, possibly older) bootstrapper's. Add anything the target
# commit itself says it needs, so a new install-list entry works on the first sync.
$reconciled = Invoke-RickReconcileStaging -Distro $Distro -LinuxRepo $LinuxRepo -Commit $CanonicalCommit -StagingRoot $StagingRoot -WslStaging $wslStaging
Write-RickReconcileReport -Result $reconciled
if ($reconciled.Failed) {
  Write-RickBlocked -Reason "CANONICAL_EXPORT_FAILED" -Detail "RECONCILE_STAGING_FAILED"
}

# Stamp export commit from Windows side (text stamp only; not tar bytes)
$exportCommitFile = Join-Path $StagingRoot "RICK_EXPORT_COMMIT.txt"
Set-Content -LiteralPath $exportCommitFile -Value $CanonicalCommit -Encoding ASCII -NoNewline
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
