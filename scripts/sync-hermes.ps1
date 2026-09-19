# Sync this repo into Hermes on Windows (PowerShell)
# Run from the repo root:
#   powershell -ExecutionPolicy Bypass -File ./scripts/sync-hermes.ps1
# Prefer forward slashes (./scripts/...) — bash-like shells mangle .\scripts\...

$ErrorActionPreference = "Stop"

function Get-RepoRoot {
  if ($PSScriptRoot) {
    $candidate = Split-Path -Parent $PSScriptRoot
    if (Test-Path (Join-Path $candidate "rick\SOUL.md")) {
      return $candidate
    }
  }

  $here = (Get-Location).ProviderPath
  if (-not $here) { $here = (Get-Location).Path }
  # Strip PowerShell provider prefix: Microsoft.PowerShell.Core\FileSystem::\\wsl$\...
  if ($here -match '::(.+)$') { $here = $Matches[1] }

  if (Test-Path (Join-Path $here "rick\SOUL.md")) {
    return $here
  }

  throw "Could not find repo root (rick\SOUL.md missing). cd to the repo first."
}

$Root = Get-RepoRoot

# Hermes on Windows uses %LOCALAPPDATA%\hermes — NOT $HOME\.hermes
$HermesHome = Join-Path $env:LOCALAPPDATA "hermes"
$SkillsSrc = Join-Path $Root ".hermes\skills"
$SoulSrc = Join-Path $Root "rick\SOUL.md"
$DotEnvExample = Join-Path $Root "hermes\.env.example"

Write-Host "==> Rick sync"
Write-Host "    repo:   $Root"
Write-Host "    hermes: $HermesHome"

if (-not (Test-Path $HermesHome)) {
  Write-Host "ERROR: Hermes home not found at $HermesHome"
  Write-Host "Install Hermes first, then re-run."
  exit 1
}

if (-not (Test-Path $SoulSrc)) {
  Write-Host "ERROR: missing $SoulSrc"
  exit 1
}

New-Item -ItemType Directory -Force -Path (Join-Path $HermesHome "skills") | Out-Null

# Backup + install SOUL (only backup when content actually changes)
$SoulDst = Join-Path $HermesHome "SOUL.md"
$srcHash = (Get-FileHash $SoulSrc -Algorithm SHA256).Hash
$dstHash = $null
if (Test-Path $SoulDst) {
  $dstHash = (Get-FileHash $SoulDst -Algorithm SHA256).Hash
}
if ($dstHash -and ($srcHash -ne $dstHash)) {
  $stamp = Get-Date -Format "yyyyMMddHHmmss"
  $bak = "$SoulDst.bak.$stamp"
  Copy-Item $SoulDst $bak
  Write-Host "==> Backed up SOUL.md -> $bak"
}
if ($srcHash -eq $dstHash) {
  Write-Host "==> SOUL.md unchanged (skip copy)"
} else {
  Copy-Item $SoulSrc $SoulDst -Force
  Write-Host "==> Installed Rick SOUL.md"
}

# Install charter + human model beside SOUL
$extraDocs = @(
  @{ Src = "rick\CHARTER.md"; Dst = "CHARTER.md" },
  @{ Src = "rick\HUMAN-MODEL.md"; Dst = "HUMAN-MODEL.md" },
  @{ Src = "rick\MEMORY-POLICY.md"; Dst = "MEMORY-POLICY.md" }
)
foreach ($doc in $extraDocs) {
  $srcPath = Join-Path $Root $doc.Src
  $dstPath = Join-Path $HermesHome $doc.Dst
  if (Test-Path $srcPath) {
    Copy-Item $srcPath $dstPath -Force
    Write-Host "==> Installed $($doc.Dst)"
  } else {
    Write-Host "==> No $($doc.Src) (skip)"
  }
}

# Copy brain skills into live Hermes skills (top-level skill dirs)
$LiveSkills = Join-Path $HermesHome "skills"
if (Test-Path $SkillsSrc) {
  Get-ChildItem $SkillsSrc -Directory | ForEach-Object {
    $target = Join-Path $LiveSkills $_.Name
    New-Item -ItemType Directory -Force -Path $target | Out-Null
    Copy-Item -Path (Join-Path $_.FullName "*") -Destination $target -Recurse -Force
    Write-Host "==> Synced skill $($_.Name)"
  }
} else {
  Write-Host "==> No repo skills at $SkillsSrc"
}

Write-Host "==> Left config.yaml unchanged (SOUL + skills copied)"

# Ensure .env has cloud base URL; never overwrite an existing key
$DotEnvPath = Join-Path $HermesHome ".env"
if (-not (Test-Path $DotEnvPath)) {
  if (Test-Path $DotEnvExample) {
    Copy-Item $DotEnvExample $DotEnvPath
    Write-Host "==> Created .env from example - set OLLAMA_API_KEY"
  } else {
    Write-Host "==> No .env example found; skipping .env create"
  }
} else {
  $envText = Get-Content $DotEnvPath -Raw
  if ($envText -notmatch "OLLAMA_BASE_URL\s*=") {
    Add-Content -Path $DotEnvPath -Value ""
    Add-Content -Path $DotEnvPath -Value "OLLAMA_BASE_URL=https://ollama.com/v1"
    Write-Host "==> Added OLLAMA_BASE_URL to .env"
  }
  Write-Host "==> Keeping existing .env (keys untouched)"
}

Write-Host ""
Write-Host "Done. Re-run after git pull when Cursor updates the brain."
Write-Host ""
Write-Host "Night Shift session (canonical + Hermes mirror):"
Write-Host "  canonical: rick\reviews\night-shift\RICK_NIGHT_SHIFT_SESSION.json"
Write-Host "  hermes mirror (repo): .hermes\development\night-shift\RICK_NIGHT_SHIFT_SESSION.json"
Write-Host "  syncHermesSessionMirror / saveSessionFile keeps the hermes mirror updated (NS-P67)."
Write-Host "  Do NOT treat Desktop sync folder as Git source checkout."
