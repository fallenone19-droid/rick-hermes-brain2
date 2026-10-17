<#
  RickOutsideGuard.ps1  -  the guard that does not trust Rick (Reliability Plan 2026-10-17, Fix 5)
  Runs on WINDOWS every 5 minutes, outside WSL, outside Rick's repo and NOT touched by Rick's sync.
  It never looks at "status" fields. It reads RESULTS: the doctor log's age and last lines, the Linux state mirror, the temp disk, and whether WSL answers.

  WHAT IT DOES (read-mostly)
    R1  Doctor log older than 15 min        -> start the scheduled task RickPermanentWatchdog (gentle), then restart WSL (hard), then ask a human. One alert.
    R2  WSL does not answer in 25 s          -> wsl --terminate Ubuntu (it restarts on the next call), start the doctor task. One alert.
    R3  READY tasks waiting, nothing landed or launched for 3 h -> ONE alert "Rick made no progress for 3h because <best guess from the log>".
    R4  /tmp 90% or fuller                   -> one alert (the doctor itself stops new workers at 90%).
    R5  8 AM local, once a day               -> "Rick guard alive: N landed, M alerts" (dead man's switch: no message = the guard itself is down).
  RESTART BUDGET: 3 restarts per 6 hours, then it stops restarting and alerts once ("guard gave up"). Ladder: gentle -> hard -> human.

  WHAT IT NEVER DOES: delete or edit the ledger, gates, lock files or any Rick file; read hermes.env or any secret; use the network.
  It writes only: its own folder (state.json, guard.log) and ONE file Rick's phone app already polls (rick-app-alerts\inbox.json, atomic rename, same key = same row).

  PINNED: the installer stores this file's SHA-256 in RickOutsideGuard.sha256. If the file no longer matches, it refuses to run and says so in guard.log and in an alert.

  USAGE   powershell -NoProfile -ExecutionPolicy Bypass -File RickOutsideGuard.ps1            (normal pass)
          powershell -NoProfile -ExecutionPolicy Bypass -File RickOutsideGuard.ps1 -DryRun    (prints what it WOULD do; changes nothing, sends nothing)
#>
param([switch]$DryRun, [switch]$SkipPinCheck, [string]$Now = "")

$ErrorActionPreference = "Stop"
# RICK_GUARD_HERMES / RICK_GUARD_DIR exist only so the drills can run the guard against a sandbox; the scheduled task sets neither.
$Hermes   = if ($env:RICK_GUARD_HERMES) { $env:RICK_GUARD_HERMES } else { Join-Path $env:LOCALAPPDATA "hermes" }
$GuardDir = if ($env:RICK_GUARD_DIR) { $env:RICK_GUARD_DIR } else { Join-Path $env:LOCALAPPDATA "RickGuard" }
$DocLog   = Join-Path $Hermes "rick-loop-doctor\LOG.txt"
$Snapshot = Join-Path $Hermes "rick-linux-mirror\SNAPSHOT.json"
$Inbox    = Join-Path $Hermes "rick-app-alerts\inbox.json"
$StateF   = Join-Path $GuardDir "state.json"
$GuardLog = Join-Path $GuardDir "guard.log"
$DoctorTask = "RickPermanentWatchdog"
$Distro   = "Ubuntu"

# ---- limits (change here, then re-pin) ----
$StaleDoctorMin   = 15      # R1
$NoProgressHours  = 3       # R3
$TmpAlertPercent  = 90      # R4
$MorningHour      = 8       # R5 (local time)
$RestartBudget    = 3       # restarts ...
$RestartWindowH   = 6       # ... per this many hours
$WslTimeoutSec    = 25

# A sandbox run (RICK_GUARD_HERMES set, used only by the drills) can NEVER restart anything: it behaves like -DryRun for every real action.
$Sandbox = [bool]$env:RICK_GUARD_HERMES
$noActions = $DryRun -or $Sandbox

$nowT = if ($Now) { [datetime]::Parse($Now).ToUniversalTime() } else { (Get-Date).ToUniversalTime() }
if (-not $DryRun) { New-Item -ItemType Directory -Force -Path $GuardDir | Out-Null }

function Log([string]$m) {
  $line = "{0} {1}" -f $nowT.ToString("yyyy-MM-ddTHH:mm:ssZ"), $m
  if ($DryRun) { Write-Output "[dry-run] $m" } else { Add-Content -Path $GuardLog -Value $line -Encoding UTF8 }
}

# ---- pin check: refuse to run if this file is not the reviewed one ----
$pinFile = Join-Path $GuardDir "RickOutsideGuard.sha256"
if (-not $SkipPinCheck) {
  if (-not (Test-Path $pinFile)) { Log "NOT PINNED: run Install-RickGuard.ps1 (or pass -SkipPinCheck for a test). Doing nothing."; exit 3 }
  $want = (Get-Content $pinFile -Raw).Trim().ToLower()
  $have = (Get-FileHash -Algorithm SHA256 -Path $MyInvocation.MyCommand.Path).Hash.ToLower()
  if ($want -ne $have) { Log "PIN MISMATCH: this script is not the reviewed one. Refusing to run."; exit 4 }
}

# ---- state ----
$state = [ordered]@{ restarts = @(); alerts = [ordered]@{}; alertCount24h = @(); lastSummaryDate = ""; staleStreak = 0 }
if (Test-Path $StateF) {
  try {
    $raw = Get-Content $StateF -Raw | ConvertFrom-Json
    if ($raw.restarts) { $state.restarts = @($raw.restarts) }
    if ($raw.alertCount24h) { $state.alertCount24h = @($raw.alertCount24h) }
    if ($raw.lastSummaryDate) { $state.lastSummaryDate = [string]$raw.lastSummaryDate }
    if ($raw.staleStreak) { $state.staleStreak = [int]$raw.staleStreak }
    if ($raw.alerts) { $raw.alerts.PSObject.Properties | ForEach-Object { $state.alerts[$_.Name] = [string]$_.Value } }
  } catch { Log "state file unreadable, starting fresh" }
}
function SaveState { if (-not $DryRun) { ($state | ConvertTo-Json -Depth 6) | Set-Content -Path $StateF -Encoding UTF8 } }

# ---- alert: one row per key in the app's inbox; the same key again is only re-sent after $repeatH hours ----
function Alert([string]$key, [string]$title, [string]$body, [double]$repeatH = 6, [string]$kind = "alert") {
  $last = $state.alerts[$key]
  if ($last -and (($nowT - [datetime]::Parse($last).ToUniversalTime()).TotalHours -lt $repeatH)) { return }
  Log "ALERT [$key] $body"
  if ($DryRun) { return }
  $state.alerts[$key] = $nowT.ToString("o")
  $state.alertCount24h = @($state.alertCount24h | Where-Object { ($nowT - [datetime]::Parse($_).ToUniversalTime()).TotalHours -lt 24 }) + $nowT.ToString("o")
  try {
    $box = @{ alerts = @() }
    if (Test-Path $Inbox) { $p = (Get-Content $Inbox -Raw).TrimStart([char]0xFEFF) | ConvertFrom-Json; if ($p.alerts) { $box.alerts = @($p.alerts) } }
    $id = "${kind}:guard-$key"
    $row = [ordered]@{ id = $id; kind = $kind; title = $title; body = $body; screen = "Alerts"; at = $nowT.ToString("o"); revision = $nowT.ToString("o") }
    $box.alerts = @($box.alerts | Where-Object { $_.id -ne $id }) + $row
    if ($box.alerts.Count -gt 40) { $box.alerts = $box.alerts | Select-Object -Last 40 }
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $Inbox) | Out-Null
    $tmp = "$Inbox.guard.tmp"
    ($box | ConvertTo-Json -Depth 6 -Compress) | Set-Content -Path $tmp -Encoding UTF8
    Move-Item -Force -Path $tmp -Destination $Inbox
  } catch { Log "could not write the alert inbox: $($_.Exception.Message)" }
}

# ---- restart budget (CrashLoopBackOff): 3 per 6 h, then stop and tell a human ----
function RestartsLeft {
  $state.restarts = @($state.restarts | Where-Object { ($nowT - [datetime]::Parse($_).ToUniversalTime()).TotalHours -lt $RestartWindowH })
  return $RestartBudget - $state.restarts.Count
}
function NoteRestart { $state.restarts = @($state.restarts) + $nowT.ToString("o") }

# ---- WSL probe with a hard time limit ----
function WslAnswers {
  $p = Start-Process -FilePath "wsl.exe" -ArgumentList @("-d", $Distro, "-e", "true") -PassThru -WindowStyle Hidden
  if ($p.WaitForExit($WslTimeoutSec * 1000)) { return ($p.ExitCode -eq 0) }
  try { $p.Kill() } catch {}
  return $false
}
function TmpPercent {
  # Output is read from the process pipe: nothing is written to disk (so -DryRun really writes nothing).
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = "wsl.exe"
  $psi.Arguments = "-d $Distro -e sh -c ""df --output=pcent /tmp | tail -1 | tr -dc 0-9"""
  $psi.RedirectStandardOutput = $true; $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
  $p = [System.Diagnostics.Process]::Start($psi)
  if (-not $p.WaitForExit(20000)) { try { $p.Kill() } catch {}; return -1 }
  try { return [int]($p.StandardOutput.ReadToEnd().Trim()) } catch { return -1 }
}
function StartDoctorTask {
  if ($noActions) { Log "would run: schtasks /run /tn $DoctorTask"; return }
  & schtasks.exe /run /tn $DoctorTask | Out-Null
}

# =============================== R2 + R1: is the loop alive? ===============================
$wslOk = WslAnswers
if (-not $wslOk) {
  Log "WSL did not answer in $WslTimeoutSec s"
  if ((RestartsLeft) -gt 0) {
    Alert "wsl-hung" "Rick guard" "WSL did not answer, so I restarted it and the doctor task. If this repeats, Rick needs you." 3
    if (-not $noActions) { & wsl.exe --terminate $Distro | Out-Null; NoteRestart; StartDoctorTask } else { Log "would run: wsl --terminate $Distro, then start the doctor task" }
  } else {
    Alert "gave-up" "Rick guard gave up" "WSL keeps hanging and I used my $RestartBudget restarts in $RestartWindowH hours. I stopped restarting things. Rick needs you." 6
  }
} else {
  $ageMin = 9999
  if (Test-Path $DocLog) { $ageMin = ($nowT - (Get-Item $DocLog).LastWriteTimeUtc).TotalMinutes }
  if ($ageMin -ge $StaleDoctorMin) {
    $state.staleStreak = [int]$state.staleStreak + 1
    Log ("doctor log is {0:N0} min old (limit {1}); streak {2}" -f $ageMin, $StaleDoctorMin, $state.staleStreak)
    if ((RestartsLeft) -le 0) {
      Alert "gave-up" "Rick guard gave up" "The loop has been silent and I used my $RestartBudget restarts in $RestartWindowH hours. I stopped restarting things. Rick needs you." 6
    } elseif ($state.staleStreak -le 1) {
      # gentle: just start the doctor task
      Alert "doctor-silent" "Rick guard" ("No doctor pass for {0:N0} minutes. I started it again." -f $ageMin) 3
      NoteRestart; StartDoctorTask
    } elseif ($state.staleStreak -eq 2) {
      # hard: the pass may be hung inside WSL
      Alert "doctor-silent" "Rick guard" ("Still no doctor pass after {0:N0} minutes. I restarted WSL and the doctor." -f $ageMin) 3
      if (-not $noActions) { & wsl.exe --terminate $Distro | Out-Null } else { Log "would run: wsl --terminate $Distro" }
      NoteRestart; StartDoctorTask
    } else {
      Alert "doctor-human" "Rick guard needs you" ("The doctor has been silent for {0:N0} minutes and restarts did not help." -f $ageMin) 6
    }
  } else {
    $state.staleStreak = 0
  }
}

# =============================== R3: progress while work waits ===============================
$lines = @()
if (Test-Path $DocLog) { $lines = Get-Content $DocLog -Tail 4000 -ErrorAction SilentlyContinue }
function LineTime([string]$l) { if ($l -match '^(\d{4}-\d\d-\d\dT[\d:.]+Z)') { return [datetime]::Parse($Matches[1]).ToUniversalTime() } return $null }
$progressRe = 'Started the PC sync for pull request|Launched the next task|Published an approval gate|Landed'
$lastProgress = $null
foreach ($l in $lines) { if ($l -match $progressRe) { $t = LineTime $l; if ($t) { $lastProgress = $t } } }
$ready = -1
try {
  $snap = Get-Content $Snapshot -Raw | ConvertFrom-Json
  $ready = @($snap.tasks | Where-Object { $_.state -eq "READY" -or $_.state -eq "FAILED_RETRYABLE" }).Count
} catch { Log "could not read the state mirror" }
if ($ready -gt 0) {
  $since = if ($lastProgress) { ($nowT - $lastProgress).TotalHours } else { 999 }
  if ($since -ge $NoProgressHours) {
    $why = "reason unknown"
    $cause = $lines | Where-Object { $_ -match 'No new worker started:|Skipped a task:|Did not launch|Rick is paused|temporary space|Inspector blind' } | Select-Object -Last 1
    if ($cause) { $why = ($cause -replace '^\S+\s+', '') ; if ($why.Length -gt 160) { $why = $why.Substring(0,160) } }
    Alert "no-progress" "Rick made no progress" ("Rick made no progress for {0:N0}h with {1} task(s) ready, because: {2}" -f $since, $ready, $why) 6
  }
}

# =============================== R4: temp disk ===============================
if ($wslOk) {
  $pct = TmpPercent
  if ($pct -ge $TmpAlertPercent) { Alert "tmp-full" "Rick guard" "The PC's temporary space is $pct% full. New workers are stopped until it drops." 6 }
}

# =============================== R5: dead man's switch ===============================
$local = if ($Now) { [datetime]::Parse($Now) } else { Get-Date }
$today = $local.ToString("yyyy-MM-dd")
if ($local.Hour -ge $MorningHour -and $state.lastSummaryDate -ne $today) {
  $cut = $nowT.AddHours(-24)
  $landed = @($lines | Where-Object { $_ -match 'Started the PC sync for pull request' -and (LineTime $_) -ge $cut }).Count
  $alerts = @($state.alertCount24h | Where-Object { [datetime]::Parse($_).ToUniversalTime() -ge $cut }).Count
  $drill = ""
  try { $d = Get-Content (Join-Path $Hermes "rick-loop-doctor\drill-last.json") -Raw | ConvertFrom-Json; $drill = " Last drill: {0} {1}." -f $d.name, $(if ($d.pass) { "passed" } else { "FAILED" }) } catch {}
  Alert "alive" "Rick guard alive" (("Rick guard alive: {0} task(s) landed in the last 24 h, {1} alert(s)." -f $landed, $alerts) + $drill) 0 "morning"
  if (-not $DryRun) { $state.lastSummaryDate = $today }
}
SaveState
Log ("pass done: wsl={0} ready={1} restartsLeft={2}" -f $wslOk, $ready, (RestartsLeft))
