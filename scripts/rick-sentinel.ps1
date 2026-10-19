# Rick Sentinel. Pure PowerShell. No node, no npm, no install.
# Every 5 minutes: if the reconciler heartbeat is stale, kill it and start it again.
# After two failed restarts, one urgent phone push. Does not print secrets.
param(
  [switch]$InstallSchedule,
  [switch]$Once
)

$ErrorActionPreference = "Stop"
$TaskName = "RickSentinel"
$HermesHome = Join-Path $env:LOCALAPPDATA "hermes"
$Mirror = Join-Path $HermesHome "rick-linux-mirror"
$Heartbeat = Join-Path $Mirror "HEARTBEAT.json"
$StatePath = Join-Path $HermesHome "rick-sentinel-state.json"
$LogDir = Join-Path $HermesHome "rick-sentinel-logs"

function Write-Utf8NoBom([string]$Path, [string]$Content) {
  $utf8 = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($Path, $Content, $utf8)
}

function Read-State {
  if (-not (Test-Path -LiteralPath $StatePath)) {
    return @{ seen = $false; failures = 0; installed_at = $null }
  }
  try {
    $parsed = Get-Content -LiteralPath $StatePath -Raw | ConvertFrom-Json
    return @{ seen = [bool]$parsed.seen; failures = [int]$parsed.failures; installed_at = [string]$parsed.installed_at }
  } catch {
    return @{ seen = $true; failures = 0; installed_at = $null }
  }
}

function Save-State($seen, $failures, $installedAt) {
  $seenJson = $(if ($seen) { "true" } else { "false" })
  $installed = if ($installedAt) { '"' + $installedAt + '"' } else { "null" }
  $json = '{"seen":' + $seenJson + ',"failures":' + $failures + ',"installed_at":' + $installed + '}'
  Write-Utf8NoBom -Path $StatePath -Content $json
}

function Write-SentinelLog([string]$Line) {
  New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
  $path = Join-Path $LogDir "sentinel.log"
  Add-Content -LiteralPath $path -Value ((Get-Date).ToUniversalTime().ToString("o") + " " + $Line) -Encoding utf8
}

function Get-HeartbeatAgeMinutes {
  if (-not (Test-Path -LiteralPath $Heartbeat)) { return $null }
  try {
    $parsed = Get-Content -LiteralPath $Heartbeat -Raw | ConvertFrom-Json
    if (-not $parsed.written_at) { return -1 }
    $when = [datetime]::Parse($parsed.written_at).ToUniversalTime()
    return ([datetime]::UtcNow - $when).TotalMinutes
  } catch {
    return -1
  }
}

function Stop-RickLoop {
  foreach ($name in @("node", "tsx")) {
    Get-Process -Name $name -ErrorAction SilentlyContinue | Where-Object {
      $_.Path -and ($_.CommandLine -match "rick-loop-doctor|rick-watchdog-pass")
    } | Stop-Process -Force -ErrorAction SilentlyContinue
  }
  & wsl.exe -d Ubuntu -e bash -lc "pkill -f rick-loop-doctor.mts || true; pkill -f rick-watchdog-pass.sh || true" | Out-Null
}

function Send-UrgentOnce([string]$Reason) {
  $flag = Join-Path $LogDir "urgent-$Reason.sent"
  if (Test-Path -LiteralPath $flag) { return }
  New-Item -ItemType File -Force -Path $flag | Out-Null
  $envFile = Join-Path $HermesHome ".env"
  if (-not (Test-Path -LiteralPath $envFile)) {
    Write-Output "SENTINEL_URGENT=NO_ENV"
    return
  }
  $topic = $null
  $server = "https://ntfy.sh"
  $token = $null
  foreach ($line in Get-Content -LiteralPath $envFile) {
    if ($line -match '^\s*RICK_NTFY_TOPIC=(.*)$') { $topic = $Matches[1].Trim().Trim('"') }
    elseif ($line -match '^\s*RICK_NTFY_SERVER=(.*)$') { $server = $Matches[1].Trim().Trim('"') }
    elseif ($line -match '^\s*RICK_NTFY_TOKEN=(.*)$') { $token = $Matches[1].Trim().Trim('"') }
  }
  if (-not $topic) {
    Write-Output "SENTINEL_URGENT=NO_TOPIC"
    return
  }
  $headers = @{ Title = "Rick alert"; Priority = "urgent"; Tags = "rick" }
  if ($token) { $headers.Authorization = "Bearer $token" }
  try {
    Invoke-RestMethod -Method Post -Uri ($server.TrimEnd("/") + "/" + $topic) -Headers $headers -Body "Rick is stuck — reconciler — $Reason" | Out-Null
    Write-Output "SENTINEL_URGENT=SENT"
  } catch {
    Write-Output "SENTINEL_URGENT=FAILED"
  }
}

function Invoke-SentinelOnce {
  New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
  $state = Read-State
  $age = Get-HeartbeatAgeMinutes
  if (-not $state.installed_at) { $state.installed_at = (Get-Date).ToUniversalTime().ToString("o") }
  if ($null -eq $age) {
    $installed = [datetime]::Parse($state.installed_at).ToUniversalTime()
    $since = ([datetime]::UtcNow - $installed).TotalMinutes
    if (-not $state.seen -and $since -lt 15) {
      Save-State $false $state.failures $state.installed_at
      Write-SentinelLog "SENTINEL=WAIT_FOR_FIRST_HEARTBEAT"
      Write-Output "SENTINEL=WAIT_FOR_FIRST_HEARTBEAT"
      return
    }
    $age = 999
  } else {
    $state.seen = $true
  }
  if ($age -ge 0 -and $age -le 12) {
    Save-State $true 0 $state.installed_at
    Write-SentinelLog "SENTINEL=OK"
    Write-Output "SENTINEL=OK"
    return
  }
  $reason = $(if ($age -lt 0) { "HEARTBEAT_CORRUPT" } else { "HEARTBEAT_STALE" })
  if ($state.failures -ge 2) {
    Send-UrgentOnce $reason
    Save-State $true $state.failures $state.installed_at
    Write-SentinelLog "SENTINEL=URGENT $reason"
    Write-Output "SENTINEL=URGENT $reason"
    return
  }
  Stop-RickLoop
  & schtasks.exe /Run /TN RickPermanentWatchdog | Out-Null
  Save-State $true ($state.failures + 1) $state.installed_at
  Write-SentinelLog "SENTINEL=RESTART $reason failures=$($state.failures + 1)"
  Write-Output "SENTINEL=RESTART $reason failures=$($state.failures + 1)"
}

function Install-RickTaskLimit([string]$Name, [string]$Limit) {
  $xmlPath = Join-Path $env:TEMP "$Name.xml"
  & schtasks.exe /Query /TN $Name /XML | Out-File -FilePath $xmlPath -Encoding Unicode
  $text = [System.IO.File]::ReadAllText($xmlPath)
  $text = $text -replace '<MultipleInstancesPolicy>[^<]+</MultipleInstancesPolicy>', '<MultipleInstancesPolicy>StopExisting</MultipleInstancesPolicy>'
  if ($text -match '<ExecutionTimeLimit>') {
    $text = $text -replace '<ExecutionTimeLimit>[^<]+</ExecutionTimeLimit>', "<ExecutionTimeLimit>$Limit</ExecutionTimeLimit>"
  } else {
    $text = $text -replace '</Settings>', "    <ExecutionTimeLimit>$Limit</ExecutionTimeLimit>`r`n  </Settings>"
  }
  [System.IO.File]::WriteAllText($xmlPath, $text)
  & schtasks.exe /Create /TN $Name /XML $xmlPath /F | Out-Null
}

if ($InstallSchedule) {
  New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
  $dest = Join-Path (Join-Path $HermesHome "scripts") "rick-sentinel.ps1"
  New-Item -ItemType Directory -Force -Path (Split-Path $dest) | Out-Null
  if (-not [string]::Equals($PSCommandPath, $dest, [System.StringComparison]::OrdinalIgnoreCase)) {
    Copy-Item -LiteralPath $PSCommandPath -Destination $dest -Force
  }
  # Every task starts through the hidden launcher (RickHidden.exe): no console window, no flicker, no focus steal.
  $hiddenHelper = Join-Path $PSScriptRoot "rick-hidden-launcher.ps1"
  if (-not (Test-Path -LiteralPath $hiddenHelper)) { Write-Output "BLOCKER=HIDDEN_LAUNCHER_HELPER_MISSING"; exit 2 }
  . $hiddenHelper
  $hiddenInstalled = Join-Path (Join-Path $HermesHome "scripts") "rick-hidden-launcher.ps1"
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $hiddenInstalled) | Out-Null
  if (-not [string]::Equals($hiddenHelper, $hiddenInstalled, [System.StringComparison]::OrdinalIgnoreCase)) { Copy-Item -LiteralPath $hiddenHelper -Destination $hiddenInstalled -Force }
  $tr = New-RickHiddenTr -HermesHome $HermesHome -Program "powershell.exe" -Arguments @("-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-ExecutionPolicy", "Bypass", "-File", $dest, "-Once")
  & schtasks.exe /Create /TN $TaskName /TR (ConvertTo-RickSchtasksArg $tr) /SC MINUTE /MO 5 /F /RL LIMITED | Out-Null
  Install-RickTaskLimit $TaskName "PT4M"
  $watchdogExists = $false
  $queryPrev = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    & schtasks.exe /Query /TN RickPermanentWatchdog 2>&1 | Out-Null
    $watchdogExists = ($LASTEXITCODE -eq 0)
  } finally {
    $ErrorActionPreference = $queryPrev
  }
  if ($watchdogExists) {
    Install-RickTaskLimit "RickPermanentWatchdog" "PT4M"
  }
  Write-Output "SENTINEL_SCHEDULE_INSTALLED=YES"
  exit 0
}

if ($Once) {
  Invoke-SentinelOnce
  exit 0
}

Write-Output "SENTINEL_USAGE=InstallSchedule_or_Once"
exit 2
