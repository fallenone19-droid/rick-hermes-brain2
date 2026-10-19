#Requires -Version 5.1
<#
.SYNOPSIS
  After a Windows restart or update, bring Rick back without a person at the keyboard.

.DESCRIPTION
  Source: 01 Human/Goals.md
  roadmap_item=rick-survive-reboots
  task_id=rt_8b124e3e52ed

  Logon task RickSurviveReboots runs -Once and starts:
    - Rick (hermes gateway)
    - Command Center keepalive
    - gate poll
    - Discord (gateway platform)

  Writes %LOCALAPPDATA%\hermes\rick-survive-reboots\LAST_REBOOT.json
  Health reads that file: last reboot recovered YES or NO.

  Windows Update active hours are a gated PC change (system settings registry edit).
  ActiveHoursStart=7 ActiveHoursEnd=22 America/Indianapolis, so automatic restarts
  fall in quiet hours 22:00-07:00. This script does not change Update settings
  unless -ApplyUpdateActiveHours is passed AND Michael has approved this proposal.
  The logon task never passes that switch.

.PARAMETER InstallSchedule
  Hidden ONLOGON task. Does not change Windows Update.

.PARAMETER Once
  Recover the four components once and write LAST_REBOOT.json.

.PARAMETER ApplyUpdateActiveHours
  Gated. Refuses unless UPDATE_ACTIVE_HOURS_APPROVAL.json is Michael's APPROVED
  receipt for pc_windows_update_active_hours_v1. Not used by the logon task.
#>
param(
  [string]$HermesHome = $(Join-Path $env:LOCALAPPDATA "hermes"),
  [switch]$InstallSchedule,
  [switch]$Once,
  [switch]$ApplyUpdateActiveHours
)

$ErrorActionPreference = "Stop"
Write-Output "RICK_SURVIVE_REBOOTS_V1=YES"
Write-Output "MERGE_AUTHORIZED=NO"
Write-Output "APPROVE_AUTHORIZED=NO"
Write-Output "UPDATE_SETTINGS_CHANGED=NO"

$TaskName = "RickSurviveReboots"
$ProposalId = "pc_windows_update_active_hours_v1"
$ActiveHoursStart = 7
$ActiveHoursEnd = 22
$Timezone = "America/Indianapolis"
$StatusDir = Join-Path $HermesHome "rick-survive-reboots"
$LogDir = Join-Path $HermesHome "rick-survive-reboots-logs"
$script:UpdateSettingsChanged = $false

function Write-Utf8NoBom([string]$Path, [string]$Content) {
  $normalized = ($Content -replace "`r`n", "`n") -replace "`r", "`n"
  if (-not $normalized.EndsWith("`n")) { $normalized = $normalized + "`n" }
  $utf8 = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($Path, $normalized, $utf8)
}

function Test-SchtasksExists {
  param([string]$Name)
  $prev = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    & schtasks.exe /Query /TN $Name 2>&1 | Out-Null
    return ($LASTEXITCODE -eq 0)
  } finally {
    $ErrorActionPreference = $prev
  }
}

function Invoke-BoundedProcess {
  param(
    [string]$FilePath,
    [string]$Arguments,
    [int]$TimeoutSec
  )
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $FilePath
  $psi.Arguments = $Arguments
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  $proc = New-Object System.Diagnostics.Process
  $proc.StartInfo = $psi
  [void]$proc.Start()
  $outTask = $proc.StandardOutput.ReadToEndAsync()
  $errTask = $proc.StandardError.ReadToEndAsync()
  $finished = $proc.WaitForExit($TimeoutSec * 1000)
  if (-not $finished) {
    try { $proc.Kill() } catch {}
    try { $proc.WaitForExit(5000) } catch {}
    return @{ ExitCode = 124; Text = "" }
  }
  $text = ""
  try {
    $text = ([string]$outTask.Result) + "`n" + ([string]$errTask.Result)
  } catch {
    $text = ""
  }
  return @{ ExitCode = [int]$proc.ExitCode; Text = $text }
}

function Resolve-RickScript([string]$Name) {
  $candidates = @(
    (Join-Path $HermesHome ("scripts\" + $Name)),
    (Join-Path $PSScriptRoot $Name),
    (Join-Path $env:LOCALAPPDATA ("Rick\scripts\" + $Name)),
    ("C:\Users\falle\OneDrive\Desktop\rick-hermes-brain\scripts\" + $Name)
  )
  foreach ($candidate in $candidates) {
    if ($candidate -and (Test-Path -LiteralPath $candidate)) { return $candidate }
  }
  return $null
}

function Get-HermesExe {
  $cmd = Get-Command hermes -ErrorAction SilentlyContinue
  if ($cmd -and $cmd.Source) { return $cmd.Source }
  $cmd = Get-Command hermes.exe -ErrorAction SilentlyContinue
  if ($cmd -and $cmd.Source) { return $cmd.Source }
  foreach ($candidate in @(
    (Join-Path $env:LOCALAPPDATA "Programs\hermes\hermes.exe"),
    (Join-Path $HermesHome "hermes.exe"),
    (Join-Path $HermesHome "bin\hermes.exe")
  )) {
    if (Test-Path -LiteralPath $candidate) { return $candidate }
  }
  return $null
}

function Test-RickGatewayText([string]$Text) {
  if (-not $Text) { return $false }
  return [bool]($Text -match '(?i)running|online|active|healthy')
}

function Test-DiscordGatewayText([string]$Text) {
  if (-not $Text) { return $false }
  if ($Text -match '(?i)discord[\s\S]{0,80}(disconnect|offline|failed|error)') { return $false }
  if ($Text -match '(?i)discord[\s\S]{0,200}(connected|ready|online|running|healthy|enabled)') { return $true }
  if ($Text -match '(?i)(connected|ready|online)[\s\S]{0,80}discord') { return $true }
  return $false
}

function Get-GatewayStatusText([string]$HermesExe) {
  if (-not $HermesExe) { return "" }
  $result = Invoke-BoundedProcess -FilePath $HermesExe -Arguments "gateway status" -TimeoutSec 30
  return [string]$result.Text
}

function Test-KeepaliveListening {
  try {
    $res = Invoke-WebRequest -Uri "http://127.0.0.1:8788/api/health" -UseBasicParsing -TimeoutSec 3
    return ($res.StatusCode -eq 200)
  } catch {
    return $false
  }
}

function Read-UpdateApproval {
  $approvalPath = Join-Path $StatusDir "UPDATE_ACTIVE_HOURS_APPROVAL.json"
  if (-not (Test-Path -LiteralPath $approvalPath)) { return $null }
  try {
    return Get-Content -LiteralPath $approvalPath -Raw -Encoding UTF8 | ConvertFrom-Json
  } catch {
    return $null
  }
}

function Test-MichaelUpdateApproval($Approval) {
  if (-not $Approval) { return $false }
  $by = [string]$Approval.approvedBy
  return (
    [string]$Approval.kind -eq "rick.windows_update_active_hours_approval.v1" -and
    [string]$Approval.proposalId -eq $ProposalId -and
    [string]$Approval.decision -eq "APPROVED" -and
    $by.ToLowerInvariant() -eq "michael"
  )
}

function Write-UpdateProposalFile {
  New-Item -ItemType Directory -Force -Path $StatusDir | Out-Null
  $appliedJson = "false"
  $awaitingJson = "true"
  $changedJson = "false"
  $statePath = Join-Path $StatusDir "UPDATE_ACTIVE_HOURS_STATE.json"
  $alreadyApplied = $false
  if (Test-Path -LiteralPath $statePath) {
    try {
      $existing = Get-Content -LiteralPath $statePath -Raw -Encoding UTF8 | ConvertFrom-Json
      if (
        [string]$existing.proposalId -eq $ProposalId -and
        [string]$existing.kind -eq "rick.windows_update_active_hours_state.v1" -and
        $existing.applied -eq $true -and
        [int]$existing.activeHoursStart -eq $ActiveHoursStart -and
        [int]$existing.activeHoursEnd -eq $ActiveHoursEnd
      ) {
        $alreadyApplied = $true
      }
    } catch {
      $alreadyApplied = $false
    }
  }
  if ($script:UpdateSettingsChanged -or $alreadyApplied) {
    $appliedJson = "true"
    $awaitingJson = "false"
    $changedJson = "true"
  }
  $proposal = @"
{
  "schemaVersion": 1,
  "kind": "rick.windows_update_active_hours_proposal.v1",
  "proposalId": "$ProposalId",
  "roadmapItem": "rick-survive-reboots",
  "taskId": "rt_8b124e3e52ed",
  "policyKind": "MICHAEL_PC_SYSTEM",
  "verdict": "REQUIRES_GATE",
  "applied": $appliedJson,
  "awaitingApproval": $awaitingJson,
  "updateSettingsChanged": $changedJson,
  "timezone": "$Timezone",
  "quietHours": { "startHour": 22, "endHour": 7, "timezone": "$Timezone" },
  "activeHoursStart": $ActiveHoursStart,
  "activeHoursEnd": $ActiveHoursEnd,
  "requestedAction": "Propose a gated PC change to Windows Update active hours. This is a system settings registry edit on Michael's PC. Set ActiveHoursStart to 7 and ActiveHoursEnd to 22 on the local America/Indianapolis clock so automatic update restarts happen only in quiet hours 22:00-07:00. Do not apply until Michael approves."
}
"@
  Write-Utf8NoBom -Path (Join-Path $StatusDir "UPDATE_ACTIVE_HOURS_PROPOSAL.json") -Content $proposal
  $state = @"
{
  "schemaVersion": 1,
  "kind": "rick.windows_update_active_hours_state.v1",
  "proposalId": "$ProposalId",
  "applied": $appliedJson,
  "awaitingApproval": $awaitingJson,
  "updateSettingsChanged": $changedJson,
  "activeHoursStart": $ActiveHoursStart,
  "activeHoursEnd": $ActiveHoursEnd,
  "timezone": "$Timezone"
}
"@
  Write-Utf8NoBom -Path (Join-Path $StatusDir "UPDATE_ACTIVE_HOURS_STATE.json") -Content $state
}

function Apply-WindowsUpdateActiveHours {
  Write-Output "WINDOWS_UPDATE_APPLY=REQUESTED"
  $approval = Read-UpdateApproval
  if (-not (Test-MichaelUpdateApproval $approval)) {
    Write-Output "UPDATE_ACTIVE_HOURS_APPLY=BLOCKED"
    Write-Output "BLOCKER=MICHAEL_APPROVAL_REQUIRED"
    Write-Output "UPDATE_SETTINGS_CHANGED=NO"
    $script:UpdateSettingsChanged = $false
    Write-UpdateProposalFile
    return $false
  }
  $regPath = "HKLM:\SOFTWARE\Microsoft\WindowsUpdate\UX\Settings"
  try {
    if (-not (Test-Path -LiteralPath $regPath)) {
      New-Item -Path $regPath -Force | Out-Null
    }
    New-ItemProperty -Path $regPath -Name "ActiveHoursStart" -Value $ActiveHoursStart -PropertyType DWord -Force | Out-Null
    New-ItemProperty -Path $regPath -Name "ActiveHoursEnd" -Value $ActiveHoursEnd -PropertyType DWord -Force | Out-Null
    $start = [int](Get-ItemProperty -Path $regPath -Name "ActiveHoursStart").ActiveHoursStart
    $end = [int](Get-ItemProperty -Path $regPath -Name "ActiveHoursEnd").ActiveHoursEnd
    if ($start -ne $ActiveHoursStart -or $end -ne $ActiveHoursEnd) {
      Write-Output "UPDATE_ACTIVE_HOURS_APPLY=FAIL"
      Write-Output "BLOCKER=READBACK_MISMATCH"
      Write-Output "UPDATE_SETTINGS_CHANGED=NO"
      return $false
    }
  } catch {
    Write-Output "UPDATE_ACTIVE_HOURS_APPLY=FAIL"
    Write-Output "BLOCKER=REGISTRY_WRITE_FAILED"
    Write-Output "UPDATE_SETTINGS_CHANGED=NO"
    return $false
  }
  $script:UpdateSettingsChanged = $true
  Write-UpdateProposalFile
  Write-Output "UPDATE_ACTIVE_HOURS_APPLY=OK"
  Write-Output "UPDATE_SETTINGS_CHANGED=YES"
  Write-Output ("ACTIVE_HOURS=" + $ActiveHoursStart + "-" + $ActiveHoursEnd)
  return $true
}

function Write-RecoveryStatus {
  param(
    [string]$BootAt,
    [string]$Rick,
    [string]$Keepalive,
    [string]$GatePoll,
    [string]$Discord
  )
  New-Item -ItemType Directory -Force -Path $StatusDir | Out-Null
  $safeBoot = "UNKNOWN"
  if ($BootAt -match '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$') { $safeBoot = $BootAt }
  if ($Rick -ne "UP") { $Rick = "DOWN" }
  if ($Keepalive -ne "UP") { $Keepalive = "DOWN" }
  if ($GatePoll -ne "UP") { $GatePoll = "DOWN" }
  if ($Discord -ne "UP") { $Discord = "DOWN" }
  $recovered = ($Rick -eq "UP" -and $Keepalive -eq "UP" -and $GatePoll -eq "UP" -and $Discord -eq "UP")
  $label = "NO"
  $recoveredJson = "false"
  if ($recovered) {
    $label = "YES"
    $recoveredJson = "true"
  }
  $recoveredAt = [DateTime]::UtcNow.ToString("yyyy-MM-ddTHH:mm:ssZ")
  $json = @"
{
  "schemaVersion": 1,
  "kind": "rick.survive_reboots.v1",
  "bootAt": "$safeBoot",
  "recoveredAt": "$recoveredAt",
  "recovered": $recoveredJson,
  "label": "$label",
  "components": {
    "rick": "$Rick",
    "keepalive": "$Keepalive",
    "gatePoll": "$GatePoll",
    "discord": "$Discord"
  },
  "updateActiveHours": {
    "proposalId": "$ProposalId",
    "applied": false,
    "awaitingApproval": true,
    "activeHoursStart": $ActiveHoursStart,
    "activeHoursEnd": $ActiveHoursEnd,
    "timezone": "$Timezone",
    "updateSettingsChanged": false
  }
}
"@
  # Recovery records components only. It must not claim the Update change was applied.
  $json = $json -replace '"applied": true', '"applied": false'
  Write-Utf8NoBom -Path (Join-Path $StatusDir "LAST_REBOOT.json") -Content $json
  Write-Output ("BOOT_AT=" + $safeBoot)
  Write-Output ("RICK=" + $Rick)
  Write-Output ("KEEPALIVE=" + $Keepalive)
  Write-Output ("GATE_POLL=" + $GatePoll)
  Write-Output ("DISCORD=" + $Discord)
  Write-Output ("LAST_REBOOT_RECOVERED=" + $label)
  Write-Output "UPDATE_SETTINGS_CHANGED=NO"
  Write-Output "WINDOWS_UPDATE_APPLY=NOT_RUN"
  return $recovered
}

function Get-BootAt {
  try {
    $os = Get-CimInstance -ClassName Win32_OperatingSystem
    return $os.LastBootUpTime.ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
  } catch {
    return "UNKNOWN"
  }
}

function Invoke-RecoveryOnce {
  $bootAt = Get-BootAt
  $hermesExe = Get-HermesExe
  $rick = "DOWN"
  $discord = "DOWN"
  $restarted = $false
  if (-not $hermesExe) {
    Write-Output "RICK_GATEWAY=HERMES_MISSING"
  } else {
    for ($i = 0; $i -lt 6; $i++) {
      $text = Get-GatewayStatusText -HermesExe $hermesExe
      if (Test-RickGatewayText $text) { $rick = "UP" }
      if (Test-DiscordGatewayText $text) { $discord = "UP" }
      if ($rick -eq "UP" -and $discord -eq "UP") { break }
      if (-not $restarted) {
        $restart = Invoke-BoundedProcess -FilePath $hermesExe -Arguments "gateway restart" -TimeoutSec 60
        $restarted = $true
        Write-Output ("RICK_GATEWAY_RESTART_EXIT=" + $restart.ExitCode)
      } else {
        Start-Sleep -Seconds 10
      }
    }
  }

  $keepalive = "DOWN"
  $keepaliveScript = Resolve-RickScript "rick-control-center-keepalive.ps1"
  if (-not $keepaliveScript) {
    Write-Output "KEEPALIVE=SCRIPT_MISSING"
  } else {
    if (-not (Test-SchtasksExists -Name "RickControlCenterKeepalive")) {
      Invoke-BoundedProcess -FilePath "powershell.exe" -Arguments ("-NoProfile -ExecutionPolicy Bypass -File `"" + $keepaliveScript + "`" -InstallSchedule") -TimeoutSec 60 | Out-Null
    }
    for ($i = 0; $i -lt 4; $i++) {
      Invoke-BoundedProcess -FilePath "powershell.exe" -Arguments ("-NoProfile -ExecutionPolicy Bypass -File `"" + $keepaliveScript + "`" -Once") -TimeoutSec 90 | Out-Null
      if (Test-KeepaliveListening) { $keepalive = "UP"; break }
      Start-Sleep -Seconds 5
    }
  }

  $gatePoll = "DOWN"
  $pollScript = Resolve-RickScript "rick-gates-ref-poll.ps1"
  if (-not $pollScript) {
    Write-Output "GATE_POLL=SCRIPT_MISSING"
  } else {
    if (-not (Test-SchtasksExists -Name "RickGatesRefPoll")) {
      Invoke-BoundedProcess -FilePath "powershell.exe" -Arguments ("-NoProfile -ExecutionPolicy Bypass -File `"" + $pollScript + "`" -InstallSchedule") -TimeoutSec 90 | Out-Null
    }
    for ($i = 0; $i -lt 4; $i++) {
      $poll = Invoke-BoundedProcess -FilePath "powershell.exe" -Arguments ("-NoProfile -ExecutionPolicy Bypass -File `"" + $pollScript + "`" -HermesHome `"" + $HermesHome + "`"") -TimeoutSec 180
      if ($poll.ExitCode -eq 0) { $gatePoll = "UP"; break }
      Start-Sleep -Seconds 15
    }
  }

  Write-UpdateProposalFile
  $ok = Write-RecoveryStatus -BootAt $bootAt -Rick $rick -Keepalive $keepalive -GatePoll $gatePoll -Discord $discord
  if (-not $ok) { exit 2 }
  exit 0
}

if ($ApplyUpdateActiveHours) {
  $okApply = Apply-WindowsUpdateActiveHours
  if ($okApply) { exit 0 }
  exit 2
}

# Says how the at-logon task stands: HIDDEN (runs this launcher through RickHidden.exe), LEGACY (still the old wscript.exe wrapper, works but
# shows a window), or empty (missing, disabled or something else). LEGACY counts as current so a non-admin sync keeps it.
function Test-RickSurviveTaskCurrent {
  param([string]$CmdPath)
  $prev = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    $xmlText = (& schtasks.exe /Query /TN $TaskName /XML 2>$null) -join "`n"
    if ($LASTEXITCODE -ne 0 -or -not $xmlText) { return "" }
    [xml]$taskXml = $xmlText
  } catch {
    return ""
  } finally {
    $ErrorActionPreference = $prev
  }
  if (-not $taskXml.Task.Triggers.LogonTrigger) { return "" }
  if ($taskXml.Task.Settings.Enabled -eq "false") { return "" }
  foreach ($exec in @($taskXml.Task.Actions.Exec)) {
    if (-not $exec) { continue }
    if (Test-RickHiddenExec -Command ([string]$exec.Command) -Arguments ([string]$exec.Arguments) -Target $CmdPath) { return "HIDDEN" }
    if (Test-RickLegacyWscriptExec -Command ([string]$exec.Command) -Arguments ([string]$exec.Arguments) -CmdPath $CmdPath) { return "LEGACY" }
  }
  return ""
}

if ($InstallSchedule) {
  New-Item -ItemType Directory -Force -Path $HermesHome | Out-Null
  New-Item -ItemType Directory -Force -Path $StatusDir | Out-Null
  New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
  $scriptDestDir = Join-Path $HermesHome "scripts"
  New-Item -ItemType Directory -Force -Path $scriptDestDir | Out-Null
  $scriptDest = Join-Path $scriptDestDir "rick-survive-reboots.ps1"
  $self = $PSCommandPath
  if (-not $self) { $self = $MyInvocation.MyCommand.Path }
  if ($self -and ($self -ne $scriptDest)) {
    Copy-Item -LiteralPath $self -Destination $scriptDest -Force
  }
  $cmdPath = Join-Path $HermesHome "rick-survive-reboots-launch.cmd"
  $cmdBody = @"
@echo off
set "HERMES=%~dp0"
set "HERMES=%HERMES:~0,-1%"
set "LOGDIR=%HERMES%\rick-survive-reboots-logs"
if not exist "%LOGDIR%" mkdir "%LOGDIR%"
powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "%HERMES%\scripts\rick-survive-reboots.ps1" -Once >> "%LOGDIR%\LATEST.log" 2>&1
"@
  Write-Utf8NoBom -Path $cmdPath -Content $cmdBody
  # The old wscript.exe wrapper keeps working until Install-RickHiddenTasks.ps1 converts the task, so its .vbs stays.
  $vbsPath = Join-Path $HermesHome "rick-survive-reboots-launch.vbs"
  $vbsBody = @"
Set sh = CreateObject("Wscript.Shell")
sh.Run "cmd.exe /c """ & CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName) & "\rick-survive-reboots-launch.cmd""", 0, False
"@
  Write-Utf8NoBom -Path $vbsPath -Content $vbsBody
  # Every task starts through the hidden launcher (RickHidden.exe): no console window, no flicker, no focus steal.
  # The control-center/lib copy of this script has no helper beside it: look in ..\scripts and in the installed hermes\scripts too.
  $hiddenHelper = @((Join-Path $PSScriptRoot "rick-hidden-launcher.ps1"), (Join-Path (Split-Path -Parent $PSScriptRoot) "scripts\rick-hidden-launcher.ps1"), (Join-Path $HermesHome "scripts\rick-hidden-launcher.ps1")) | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
  if (-not $hiddenHelper) { Write-Output "BLOCKER=HIDDEN_LAUNCHER_HELPER_MISSING"; exit 2 }
  . $hiddenHelper
  $hiddenInstalled = Join-Path (Join-Path $HermesHome "scripts") "rick-hidden-launcher.ps1"
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $hiddenInstalled) | Out-Null
  if (-not [string]::Equals($hiddenHelper, $hiddenInstalled, [System.StringComparison]::OrdinalIgnoreCase)) { Copy-Item -LiteralPath $hiddenHelper -Destination $hiddenInstalled -Force }
  $tr = New-RickHiddenTr -HermesHome $HermesHome -Program "cmd.exe" -Arguments @("/c", $cmdPath) -Detach
  Write-Output ("SCHTASKS_TR_LEN=" + $tr.Length)
  if ($tr.Length -gt 261) {
    Write-Output "RICK_SURVIVE_REBOOTS_SCHEDULE_INSTALLED=NO"
    Write-Output "BLOCKER=SCHTASKS_TR_TOO_LONG"
    exit 2
  }
  $surviveState = Test-RickSurviveTaskCurrent -CmdPath $cmdPath
  if ($surviveState) {
    # schtasks /Create ONLOGON needs admin. The task already runs this launcher at logon: keep it,
    # so a normal (non-admin) sync can pass.
    Write-Output "SCHTASKS_CREATE_SKIPPED=TASK_ALREADY_CURRENT"
    if ($surviveState -eq "LEGACY") { Write-Output "NOTE=RUN_Install-RickHiddenTasks" }
    $createEc = 0
  } else {
    $prev = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
      & schtasks.exe /Create /TN $TaskName /TR (ConvertTo-RickSchtasksArg $tr) /SC ONLOGON /DELAY 0001:00 /F /RL LIMITED 2>&1 | Out-Null
      $createEc = $LASTEXITCODE
      if ($createEc -ne 0) {
        & schtasks.exe /Create /TN $TaskName /TR (ConvertTo-RickSchtasksArg $tr) /SC ONLOGON /F /RL LIMITED 2>&1 | Out-Null
        $createEc = $LASTEXITCODE
      }
    } finally {
      $ErrorActionPreference = $prev
    }
  }
  Write-Output ("SCHTASKS_CREATE_EXIT=" + $createEc)
  if ($createEc -ne 0) {
    Write-Output "RICK_SURVIVE_REBOOTS_SCHEDULE_INSTALLED=NO"
    Write-Output "BLOCKER=SCHTASKS_CREATE_FAILED"
    exit 2
  }
  Write-UpdateProposalFile
  Write-Output "RICK_SURVIVE_REBOOTS_SCHEDULE_INSTALLED=YES"
  Write-Output "RICK_SURVIVE_REBOOTS_TRIGGER=ONLOGON"
  Write-Output "RICK_SURVIVE_REBOOTS_HIDDEN=YES"
  Write-Output "WINDOWS_UPDATE_APPLY=NOT_RUN"
  Write-Output "UPDATE_SETTINGS_CHANGED=NO"
  if (-not $Once) { exit 0 }
}

if ($Once -or -not $InstallSchedule) {
  Invoke-RecoveryOnce
}
