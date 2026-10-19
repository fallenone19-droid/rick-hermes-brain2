<#
  Install-RickHiddenTasks.ps1 - makes ALL of Rick's Windows scheduled tasks run fully invisible (no console window, no flicker, no focus steal).

  What it does, for every task named Rick* that runs on Windows:
    - builds the hidden launcher <hermes>\bin\RickHidden.exe (a no-window program; source is inside rick-hidden-launcher.ps1)
    - changes ONLY the task's action so it starts through that launcher. Schedules, triggers, run-as user, "only while logged on" and every
      other setting are left exactly as they are, so tasks still run while you are logged in and gaming.
  Old actions it understands: wscript.exe <x>.vbs (becomes cmd.exe /c <x>.cmd), powershell.exe ... (kept, now hidden), cmd.exe ... (kept, now hidden).
  The Rick Outside Guard task is covered too (its own copy of the launcher lives in RickGuard\bin).

    powershell -NoProfile -ExecutionPolicy Bypass -File Install-RickHiddenTasks.ps1            change the tasks
    powershell -NoProfile -ExecutionPolicy Bypass -File Install-RickHiddenTasks.ps1 -Check     only report (exit 1 if any task is not hidden)

  Needs no admin for tasks you created yourself. A task that Windows refuses to change is listed with the reason; run the same command
  from an administrator PowerShell for those.
  Undo: re-run the registration script of that task (for example scripts\rick-gates-ref-poll.ps1 -InstallSchedule) from an older commit.
#>
param(
  [switch]$Check,
  [string]$NameLike = "Rick*",
  [string]$HermesHome = $(Join-Path $env:LOCALAPPDATA "hermes"),
  [string]$GuardHome = $(Join-Path $env:LOCALAPPDATA "RickGuard")
)
$ErrorActionPreference = "Stop"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$helper = @((Join-Path $here "rick-hidden-launcher.ps1"), (Join-Path $HermesHome "scripts\rick-hidden-launcher.ps1")) | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
if (-not $helper) { Write-Output "HIDDEN_TASKS=FAIL rick-hidden-launcher.ps1 not found next to this file or in $HermesHome\scripts"; exit 2 }
. $helper

# Pure: splits a stored action into the program and its arguments, and says what the new inner command should be. Returns $null for "already hidden".
function Get-RickHiddenPlan {
  param([string]$Command, [string]$Arguments)
  if (Test-RickHiddenExec -Command $Command -Arguments $Arguments) { return $null }
  $name = [System.IO.Path]::GetFileName(([string]$Command).Trim().Trim('"')).ToLowerInvariant()
  $args1 = ([string]$Arguments).Trim()
  if ($name -eq "wscript.exe") {
    $vbs = (($args1 -replace '//[A-Za-z]+', '') -replace '"', '').Trim()
    if ($vbs -notmatch '\.vbs$') { return @{ Error = "wscript action does not name a .vbs file: $args1" } }
    $cmd = [System.IO.Path]::ChangeExtension($vbs, ".cmd")
    if (-not (Test-Path -LiteralPath $cmd)) { return @{ Error = "the launcher $cmd does not exist (re-run that task's -InstallSchedule)" } }
    # wscript.exe //B returned at once and left the job running: --detach keeps exactly that (no waiting, no time limit on the job).
    return @{ Program = "cmd.exe"; Inner = "/c " + (ConvertTo-RickTaskArg $cmd); Detach = $true }
  }
  if ($name -eq "powershell.exe") {
    if ($args1 -notmatch '(?i)-WindowStyle\s+Hidden') { $args1 = "-WindowStyle Hidden " + $args1 }
    return @{ Program = "powershell.exe"; Inner = $args1 }
  }
  if ($name -eq "cmd.exe") { return @{ Program = "cmd.exe"; Inner = $args1 } }
  return @{ Error = "unknown launcher $Command" }
}

$tasks = @(Get-ScheduledTask | Where-Object { $_.TaskName -like $NameLike })
$notHidden = 0
$changed = 0
foreach ($task in $tasks) {
  $exec = @($task.Actions | Where-Object { $_.CimClass.CimClassName -eq "MSFT_TaskExecAction" })[0]
  if (-not $exec) { Write-Output ("SKIP  {0}: no program action" -f $task.TaskName); continue }
  # A one-time task that already ran or expired (Rick's gate wake-ups) never starts again: nothing to hide.
  $onlyOnce = (@($task.Triggers).Count -gt 0) -and (@($task.Triggers | Where-Object { $_.CimClass.CimClassName -ne "MSFT_TaskTimeTrigger" }).Count -eq 0)
  if ($onlyOnce) {
    $next = (Get-ScheduledTaskInfo -TaskName $task.TaskName -TaskPath $task.TaskPath).NextRunTime
    if (-not $next -or $next -lt (Get-Date)) { Write-Output ("SKIP  {0}: one-time task that already ran or expired" -f $task.TaskName); continue }
  }
  $plan = Get-RickHiddenPlan -Command $exec.Execute -Arguments $exec.Arguments
  if ($null -eq $plan) { Write-Output ("HIDDEN {0}" -f $task.TaskName); continue }
  if ($plan.Error) { Write-Output ("FAIL  {0}: {1}" -f $task.TaskName, $plan.Error); $notHidden++; continue }
  if ($Check) { Write-Output ("VISIBLE {0}: runs {1} {2}" -f $task.TaskName, $exec.Execute, $exec.Arguments); $notHidden++; continue }
  try {
    # The outside guard keeps its own launcher copy outside Rick's folders; everything else shares hermes\bin.
    $home1 = $(if ($task.TaskName -eq "RickOutsideGuard") { $GuardHome } else { $HermesHome })
    $exe = Ensure-RickHiddenLauncher -HermesHome $home1
    if (-not $exe) { throw "RickHidden.exe could not be built" }
    $action = New-ScheduledTaskAction -Execute $exe -Argument ($(if ($plan.Detach) { "--detach " } else { "" }) + "-- " + $plan.Program + " " + $plan.Inner)
    # Only the action changes: Set-ScheduledTask keeps the triggers, principal and settings of the existing task.
    Set-ScheduledTask -TaskName $task.TaskName -TaskPath $task.TaskPath -Action $action | Out-Null
    Write-Output ("CHANGED {0}: now {1} {4}-- {2} {3}" -f $task.TaskName, $exe, $plan.Program, $plan.Inner, $(if ($plan.Detach) { "--detach " } else { "" }))
    $changed++
  } catch {
    Write-Output ("FAIL  {0}: {1}" -f $task.TaskName, $_.Exception.Message)
    $notHidden++
  }
}
if ($notHidden -gt 0) {
  Write-Output ("HIDDEN_TASKS=FAIL {0} task(s) still start a visible window{1}" -f $notHidden, $(if ($Check) { " (run this script without -Check)" } else { " (if the reason is 'access denied', run it again from an administrator PowerShell)" }))
  exit 1
}
Write-Output ("HIDDEN_TASKS=PASS {0} Rick task(s) checked, {1} changed" -f $tasks.Count, $changed)
