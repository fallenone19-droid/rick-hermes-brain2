#Requires -Version 5.1
# Health page Fix for workers. Reconcile only.
# Does not merge. Does not approve. Does not print secrets.
param(
  [string]$Distro = "Ubuntu"
)

$ErrorActionPreference = "Stop"
Write-Output "HEALTH_FIX_WORKERS=YES"
Write-Output "MERGE_AUTHORIZED=NO"
Write-Output "APPROVE_AUTHORIZED=NO"

$repos = @(
  "/home/omni/rick-hermes-brain2",
  "/home/omni/rick-dev"
)
$repo = ""
foreach ($candidate in $repos) {
  $prev = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    & wsl.exe -d $Distro -e test -d $candidate 2>$null | Out-Null
    if ($LASTEXITCODE -eq 0) { $repo = $candidate; break }
  } catch { }
  finally { $ErrorActionPreference = $prev }
}
if (-not $repo) {
  Write-Output "WORKER_RECONCILE=FAIL"
  exit 2
}

$bash = "cd $repo && export HERMES_HOME=/mnt/c/Users/falle/AppData/Local/hermes && export RICK_WORKER_JOBS_DIR=/home/omni/rick-hermes-brain2/.hermes/development/worker-jobs && export RICK_ROADMAP_TASKS_PATH=/home/omni/rick-hermes-brain2/.hermes/development/ROADMAP_TASKS.json && export RICK_SCHEDULER_EVENTS_DIR=/home/omni/rick-hermes-brain2/.hermes/development/scheduler-events && npx --yes tsx scripts/rick-reconcile-workers.mts"
$prev = $ErrorActionPreference
$ErrorActionPreference = "Continue"
try {
  $out = & wsl.exe -d $Distro -e bash -lc $bash 2>&1
  $ec = $LASTEXITCODE
} finally {
  $ErrorActionPreference = $prev
}

$secret = 'API_KEY|TOKEN|SECRET|PASSWORD|sk-|Bearer '
$saw = $false
foreach ($line in @($out)) {
  $text = ([string]$line).Trim()
  if ($text -match $secret) { continue }
  if ($text -match '^WORKER_RECONCILE=[A-Za-z0-9_,.-]{1,80}$') {
    Write-Output $text
    $saw = $true
  }
}
if ($ec -ne 0) {
  Write-Output "WORKER_RECONCILE=FAIL"
  exit 2
}
if (-not $saw) {
  Write-Output "WORKER_RECONCILE=NONE"
}
exit 0
