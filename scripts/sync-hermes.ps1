# Sync this repo into Hermes on Windows (PowerShell)
# Run from the repo root:
#   powershell -ExecutionPolicy Bypass -File .\scripts\sync-hermes.ps1

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path (Join-Path $Root "rick\SOUL.md"))) {
  $Root = Get-Location
}

# Hermes on Windows uses %LOCALAPPDATA%\hermes — NOT $HOME\.hermes
$HermesHome = Join-Path $env:LOCALAPPDATA "hermes"
$SkillsSrc = Join-Path $Root ".hermes\skills"
$SoulSrc = Join-Path $Root "rick\SOUL.md"
$ConfigExample = Join-Path $Root "hermes\config.cloud.yaml.example"
$EnvExample = Join-Path $Root "hermes\.env.example"

Write-Host "==> Rick sync"
Write-Host "    repo:   $Root"
Write-Host "    hermes: $HermesHome"

if (-not (Test-Path $HermesHome)) {
  Write-Host "ERROR: Hermes home not found at $HermesHome"
  Write-Host "Install Hermes first, then re-run."
  exit 1
}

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
$config = $config -replace 'qwen3\.5:397b', 'glm-5.3'
$config = $config -replace 'qwen3\.8-max', 'glm-5.3'
Set-Content -Path $ConfigDst -Value $config -Encoding utf8
Write-Host "==> Wrote config.yaml (skills → $skillsAbs)"

# Ensure .env has cloud base URL; never overwrite an existing key
$EnvDst = Join-Path $HermesHome ".env"
if (-not (Test-Path $EnvDst)) {
  Copy-Item $EnvExample $EnvDst
  Write-Host "==> Created .env from example — set OLLAMA_API_KEY"
} else {
  $envText = Get-Content $EnvDst -Raw
  if ($envText -notmatch '(?m)^\s*OLLAMA_BASE_URL\s*=') {
    Add-Content -Path $EnvDst -Value "`nOLLAMA_BASE_URL=https://ollama.com/v1"
    Write-Host "==> Added OLLAMA_BASE_URL to .env"
  }
  Write-Host "==> Keeping existing .env (keys untouched)"
}

Write-Host ""
Write-Host "Next:"
Write-Host "  1. Put a FRESH Ollama Cloud key in:"
Write-Host "     $EnvDst"
Write-Host "     OLLAMA_API_KEY=..."
Write-Host "     OLLAMA_BASE_URL=https://ollama.com/v1"
Write-Host "  2. powershell -ExecutionPolicy Bypass -File .\scripts\verify-ollama.ps1"
Write-Host "  3. hermes model   # Ollama Cloud → glm-5.3"
Write-Host "  4. hermes chat"
Write-Host ""
Write-Host "Done. Cursor edits this repo; re-run sync after git pull."
