<#
  Install-RickGuard.ps1 - run ONCE by Michael, after the checker has read RickOutsideGuard.ps1.
  1. copies RickOutsideGuard.ps1 to %LOCALAPPDATA%\RickGuard\ (outside Rick's folders, so Rick's sync never replaces it)
  2. pins its SHA-256 (the guard refuses to run if the file changes)
  3. builds the hidden launcher RickGuard\bin\RickHidden.exe (a no-window program; needs rick-hidden-launcher.ps1 next to this file)
  4. creates the scheduled task RickOutsideGuard: every 5 minutes, as you, no admin needed, started through the hidden launcher so no
     console window flashes over a game (Task Scheduler starting powershell.exe directly flickers even with -WindowStyle Hidden)
  Undo: schtasks /delete /tn RickOutsideGuard /f   (then delete the RickGuard folder)
#>
$ErrorActionPreference = "Stop"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$dir = Join-Path $env:LOCALAPPDATA "RickGuard"
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$dest = Join-Path $dir "RickOutsideGuard.ps1"
Copy-Item -Force (Join-Path $here "RickOutsideGuard.ps1") $dest
(Get-FileHash -Algorithm SHA256 $dest).Hash.ToLower() | Set-Content (Join-Path $dir "RickOutsideGuard.sha256") -Encoding ASCII
# The helper sits next to this installer (in the repo it is one folder up). The guard keeps its OWN copy of the launcher in RickGuard\bin.
$helper = @((Join-Path $here "rick-hidden-launcher.ps1"), (Join-Path (Split-Path -Parent $here) "rick-hidden-launcher.ps1")) | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
if (-not $helper) { throw "rick-hidden-launcher.ps1 not found next to Install-RickGuard.ps1" }
. $helper
$action = New-RickHiddenTr -HermesHome $dir -Program "powershell.exe" -Arguments @("-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-ExecutionPolicy", "Bypass", "-File", $dest)
schtasks.exe /create /tn RickOutsideGuard /sc minute /mo 5 /tr (ConvertTo-RickSchtasksArg $action) /f | Out-Null
if ($LASTEXITCODE -ne 0) { throw "schtasks /create failed (exit $LASTEXITCODE)" }
Write-Output "Task action: $action"
Write-Output "Installed. Dry run now:  powershell -NoProfile -ExecutionPolicy Bypass -File `"$dest`" -DryRun"
