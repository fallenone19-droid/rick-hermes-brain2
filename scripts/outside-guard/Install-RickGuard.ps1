<#
  Install-RickGuard.ps1 - run ONCE by Michael, after the checker has read RickOutsideGuard.ps1.
  1. copies RickOutsideGuard.ps1 to %LOCALAPPDATA%\RickGuard\ (outside Rick's folders, so Rick's sync never replaces it)
  2. pins its SHA-256 (the guard refuses to run if the file changes)
  3. creates the scheduled task RickOutsideGuard: every 5 minutes, as you, no admin needed
  Undo: schtasks /delete /tn RickOutsideGuard /f   (then delete the RickGuard folder)
#>
$ErrorActionPreference = "Stop"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$dir = Join-Path $env:LOCALAPPDATA "RickGuard"
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$dest = Join-Path $dir "RickOutsideGuard.ps1"
Copy-Item -Force (Join-Path $here "RickOutsideGuard.ps1") $dest
(Get-FileHash -Algorithm SHA256 $dest).Hash.ToLower() | Set-Content (Join-Path $dir "RickOutsideGuard.sha256") -Encoding ASCII
$action = "powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$dest`""
schtasks.exe /create /tn RickOutsideGuard /sc minute /mo 5 /tr $action /f | Out-Null
Write-Output "Installed. Dry run now:  powershell -NoProfile -ExecutionPolicy Bypass -File `"$dest`" -DryRun"
