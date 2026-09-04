# Sync this repo into Hermes on Windows (PowerShell)
# Run from the repo root:
#   .\scripts\sync-hermes.ps1

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path (Join-Path $Root "rick\SOUL.md"))) {
  $Root = Get-Location
}

$HermesHome = Join-Path $env:USERPROFILE ".hermes"
$SkillsSrc = Join-Path $Root ".hermes\skills"
$SoulSrc = Join-Path $Root "rick\SOUL.md"
$ConfigExample = Join-Path $Root "hermes\config.cloud.yaml.example"
$EnvExample = Join-Path $Root "hermes\.env.example"

Write-Host "==> Rick sync"
Write-Host "    repo:   $Root"
Write-Host "    hermes: $HermesHome"

New-Item -ItemType Directory -Force -Path $HermesHome | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $HermesHome "skills") | Out-Null

# Backup + install SOUL
$SoulDst = Join-Path $HermesHome "SOUL.md"
if (Test-Path $SoulDst) {
  $bak = "$SoulDst.bak.$((Get-Date).ToString('yyyyMMddHHmmss'))"
  Copy-Item $SoulDst $bak
  Write-Host "==> Backed up SOUL.md → $bak"
}
Copy-Item $SoulSrc $SoulDst -Force
Write-Host "==> Installed Rick SOUL.md"

# Write config.yaml with absolute skills path
$ConfigDst = Join-Path $HermesHome "config.yaml"
if (Test-Path $ConfigDst) {
  $bak = "$ConfigDst.bak.$((Get-Date).ToString('yyyyMMddHHmmss'))"
  Copy-Item $ConfigDst $bak
  Write-Host "==> Backed up config.yaml → $bak"
}
$skillsAbs = (Resolve-Path $SkillsSrc).Path -replace '\\', '/'
$config = Get-Content $ConfigExample -Raw
$config = $config -replace '/ABS/PATH/TO/hermes-brain/\.hermes/skills', $skillsAbs
$config = $config -replace 'qwen3\.5:397b', 'qwen3.8-max'
Set-Content -Path $ConfigDst -Value $config -Encoding utf8
Write-Host "==> Wrote config.yaml (skills → $skillsAbs)"

# Ensure .env exists (do not overwrite key)
$EnvDst = Join-Path $HermesHome ".env"
if (-not (Test-Path $EnvDst)) {
  Copy-Item $EnvExample $EnvDst
  Write-Host "==> Created .env from example — set OLLAMA_API_KEY"
} else {
  Write-Host "==> Keeping existing .env"
}

Write-Host ""
Write-Host "Next:"
Write-Host "  1. Confirm key in $EnvDst"
Write-Host "     OLLAMA_API_KEY=..."
Write-Host "     OLLAMA_BASE_URL=https://ollama.com/v1"
Write-Host "  2. hermes model   # Ollama Cloud → qwen3.8 max"
Write-Host "  3. hermes chat"
Write-Host ""
Write-Host "Done. Cursor can keep editing this repo; re-run this script to apply."
