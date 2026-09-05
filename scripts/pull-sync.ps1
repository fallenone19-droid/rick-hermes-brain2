# One-shot: git pull in WSL clone, then sync into Hermes + Jeeves.
# Does NOT touch RickVault — vault stays curated (Michael or Cursor→Copy-Item only).
# Run from anywhere in PowerShell:
#   powershell -ExecutionPolicy Bypass -File "\\wsl$\Ubuntu\home\omni\rick-hermes-brain2\scripts\pull-sync.ps1"

$ErrorActionPreference = "Stop"

$RepoUnc = "\\wsl$\Ubuntu\home\omni\rick-hermes-brain2"
$WslPath = "/home/omni/rick-hermes-brain2"

Write-Host "==> git pull (WSL)"
wsl -d Ubuntu -e bash -lc "cd '$WslPath' && git pull --ff-only"
if ($LASTEXITCODE -ne 0) {
  Write-Host "ERROR: git pull failed (exit $LASTEXITCODE)"
  exit $LASTEXITCODE
}

# Short SHA of repo HEAD after pull (informational; never fatal).
$HeadSha = (wsl -d Ubuntu -e bash -lc "cd '$WslPath' && git rev-parse --short HEAD")
if ($LASTEXITCODE -eq 0 -and $HeadSha) {
  Write-Host ("    HEAD: " + ($HeadSha -join " ").Trim())
} else {
  Write-Host "    HEAD: unknown"
}

Write-Host "==> sync into Hermes"
Set-Location $RepoUnc
& powershell -ExecutionPolicy Bypass -File ./scripts/sync-hermes.ps1
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "==> status"
& powershell -ExecutionPolicy Bypass -File ./scripts/rick-status.ps1

Write-Host "==> sync Jeeves shared brain"
& powershell -ExecutionPolicy Bypass -File ./scripts/sync-jeeves.ps1
