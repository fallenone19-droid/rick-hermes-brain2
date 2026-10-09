#Requires -Version 5.1
<#
.SYNOPSIS
  Poll refs/rick-gates/* every 5 minutes (schtasks MINUTE/MO 5), materialize
  verified gates into Hermes, then optionally auto-dispatch to Discord.

.DESCRIPTION
  Notification / dispatch only. Never merges. Never approves.
  HOURLY_UNATTENDED_POLLING=OFF (this is a 5-minute gate-ref poll, not hourly
  unattended coding autonomy).

.PARAMETER InstallSchedule
  Create/update Windows schtasks: /SC MINUTE /MO 5 for this script.

.PARAMETER SkipAutoDispatch
  Run poll only; do not invoke rick-discord-auto-dispatch-gates.ps1 even when
  AUTO_DISPATCH_NEEDED=YES (wake-once uses this before its own dispatch).
#>
param(
  [string]$HermesHome = $(Join-Path $env:LOCALAPPDATA "hermes"),
  [string]$CanonicalLinuxRepo = "/home/omni/rick-hermes-brain2",
  [string]$WakeWorktree = "",
  [string]$Distro = "Ubuntu",
  [switch]$InstallSchedule,
  [switch]$SkipAutoDispatch
)

$ErrorActionPreference = "Stop"
Write-Output "RICK_GATES_REF_POLL_V1=YES"
Write-Output "NOTIFICATION_ONLY=YES"
Write-Output "HOURLY_UNATTENDED_POLLING=OFF"
Write-Output "MERGE_AUTHORIZED=NO"
Write-Output "APPROVE_AUTHORIZED=NO"
Write-Output "DISPATCH_ONLY=YES"

$taskName = "RickGatesRefPoll"
$scriptSelf = $MyInvocation.MyCommand.Path
if (-not $scriptSelf) {
  $scriptSelf = Join-Path $PSScriptRoot "rick-gates-ref-poll.ps1"
}

if ($InstallSchedule) {
  $tr = "powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$scriptSelf`" -HermesHome `"$HermesHome`" -CanonicalLinuxRepo `"$CanonicalLinuxRepo`" -Distro `"$Distro`""
  & schtasks.exe /Delete /TN $taskName /F 2>$null | Out-Null
  $create = & schtasks.exe /Create /TN $taskName /TR $tr /SC MINUTE /MO 5 /F 2>&1
  Write-Output ("SCHTASKS_CREATE=" + ($create | Out-String).Trim())
  Write-Output "SCHTASKS_SCHEDULE=MINUTE"
  Write-Output "SCHTASKS_MO=5"
  Write-Output "RICK_GATES_REF_POLL_SCHEDULE_INSTALLED=YES"
  exit 0
}

$wslHermes = (& wsl -d $Distro -e wslpath -a $HermesHome 2>$null)
if (-not $wslHermes) {
  $wslHermes = $HermesHome -replace '\\', '/' -replace '^C:', '/mnt/c'
}

$wtCandidates = @()
if ($WakeWorktree) { $wtCandidates += $WakeWorktree.Trim() }
$wtCandidates += ($CanonicalLinuxRepo.TrimEnd('/') + "/.rick-controller-wake-run")
$wtCandidates += $CanonicalLinuxRepo.TrimEnd('/')

$plannerRepo = $null
foreach ($c in $wtCandidates) {
  $probe = & wsl -d $Distro -e bash -lc "test -d '$c' && test -f '$c/scripts/rick-gates-ref-poll.ts' && echo OK" 2>$null
  if ("$probe".Trim() -eq "OK") { $plannerRepo = $c; break }
}
if (-not $plannerRepo) {
  Write-Output "RICK_GATES_REF_POLL=FAIL"
  Write-Output "BLOCKER=POLL_SCRIPT_MISSING"
  Write-Output ("HINT=expected scripts/rick-gates-ref-poll.ts under " + ($CanonicalLinuxRepo.TrimEnd('/') + "/.rick-controller-wake-run"))
  exit 2
}
Write-Output ("POLL_WORKTREE=" + $plannerRepo)

$pollOut = & wsl -d $Distro -e bash -lc @"
set -euo pipefail
WT='$plannerRepo'
HERMES='$wslHermes'
export HERMES_HOME="`$HERMES"
export LOCALAPPDATA="`$(dirname "`$HERMES")"
cd "`$WT"
NODE_BIN=`$(command -v node || true)
if [ -z "`$NODE_BIN" ]; then
  for c in /usr/bin/node /usr/local/bin/node; do
    if [ -x "`$c" ]; then NODE_BIN="`$c"; break; fi
  done
fi
if [ -z "`$NODE_BIN" ]; then
  echo "RICK_GATES_REF_POLL=FAIL"
  echo "BLOCKER=NODE_NOT_IN_PATH"
  exit 2
fi
TSX="`$WT/node_modules/tsx/dist/cli.mjs"
if [ ! -f "`$TSX" ]; then
  echo "RICK_GATES_REF_POLL=FAIL"
  echo "BLOCKER=TSX_MISSING"
  exit 2
fi
"`$NODE_BIN" "`$TSX" scripts/rick-gates-ref-poll.ts "`$WT"
"@

$pollText = ($pollOut | ForEach-Object { "$_" }) -join "`n"
Write-Output $pollText

$needDispatch = $pollText -match 'AUTO_DISPATCH_NEEDED=YES'
if ($needDispatch) {
  Write-Output "AUTO_DISPATCH_NEEDED=YES"
} else {
  Write-Output "AUTO_DISPATCH_NEEDED=NO"
}

if ($SkipAutoDispatch) {
  Write-Output "AUTO_DISPATCH_SKIPPED=YES"
  Write-Output "RICK_GATES_REF_POLL=PASS"
  exit 0
}

if (-not $needDispatch) {
  Write-Output "RICK_GATES_REF_POLL=PASS"
  Write-Output "AUTO_DISPATCH=SKIP_NOTHING_NEW"
  exit 0
}

$adToolCandidates = @(
  (Join-Path $HermesHome "scripts\rick-discord-auto-dispatch-gates.ps1"),
  (Join-Path $PSScriptRoot "rick-discord-auto-dispatch-gates.ps1"),
  (Join-Path (Split-Path -Parent $PSScriptRoot) "scripts\rick-discord-auto-dispatch-gates.ps1")
)
$adTool = $null
foreach ($c in $adToolCandidates) {
  if (Test-Path -LiteralPath $c) { $adTool = $c; break }
}
if (-not $adTool) {
  Write-Output "AUTO_DISPATCH=FAIL"
  Write-Output "BLOCKER=AUTO_DISPATCH_TOOL_MISSING"
  exit 2
}

$adWt = ($CanonicalLinuxRepo.TrimEnd('/') + "/.rick-controller-wake-run")
Write-Output ("GATE_AUTO_DISPATCH_TOOL=" + $adTool)
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File $adTool `
  -HermesHome $HermesHome `
  -CanonicalLinuxRepo $CanonicalLinuxRepo `
  -WakeWorktree $adWt `
  -Distro $Distro
$adEc = $LASTEXITCODE
Write-Output ("GATE_AUTO_DISPATCH_EXIT=" + $adEc)
Write-Output "RICK_GATES_REF_POLL=PASS"
exit 0
