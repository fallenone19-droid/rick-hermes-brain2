#Requires -Version 5.1
<#
  Start Rick Control Center on Windows (localhost only).

  powershell -ExecutionPolicy Bypass -File .\scripts\start-control-center.ps1

  Binds HOST=127.0.0.1 PORT=8788 -- never 0.0.0.0 / LAN / public.
#>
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
  if ($here -match '::(.+)$') { $here = $Matches[1] }
  if (Test-Path (Join-Path $here "rick\SOUL.md")) {
    return $here
  }
  throw "Could not find Windows Rick runtime (rick\SOUL.md missing). cd to C:\Users\falle\OneDrive\Desktop\rick-hermes-brain first."
}

$Root = Get-RepoRoot
$CcDir = Join-Path $Root "control-center"
$ServerJs = Join-Path $CcDir "server.js"
$HostBind = "127.0.0.1"
$Port = 8788

Write-Host "==> Rick Control Center launcher"
Write-Host "    runtime: $Root"
Write-Host "    center:  $CcDir"

if (-not (Test-Path $ServerJs)) {
  Write-Host "ERROR: Control Center missing at $CcDir"
  Write-Host "Run sync first:"
  Write-Host '  powershell -ExecutionPolicy Bypass -File .\scripts\sync-hermes.ps1'
  Write-Host "That copies control-center into this Windows runtime folder."
  exit 1
}

$Pkg = Join-Path $CcDir "package.json"
if (-not (Test-Path $Pkg)) {
  Write-Host "ERROR: missing $Pkg"
  exit 1
}

$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) {
  Write-Host "ERROR: node not found on PATH. Install Node.js 22+ (needed for node:sqlite)."
  exit 1
}

$nodeVer = & node -p "process.versions.node" 2>$null
Write-Host "    node:    $nodeVer ($($node.Source))"

# Smoke-check node:sqlite (bundled; no npm install required for Control Center)
$sqliteOk = $false
try {
  $null = & node --input-type=module -e "import('node:sqlite').then(()=>process.exit(0)).catch(()=>process.exit(2))"
  if ($LASTEXITCODE -eq 0) { $sqliteOk = $true }
} catch { }
if (-not $sqliteOk) {
  Write-Host "ERROR: node:sqlite unavailable. Upgrade to Node.js 22+ (Control Center uses built-in SQLite)."
  exit 1
}

# Refuse non-localhost binds if caller overrode HOST incorrectly
if ($env:HOST -and $env:HOST -ne "127.0.0.1" -and $env:HOST -ne "localhost") {
  Write-Host "ERROR: HOST=$($env:HOST) refused. Control Center is localhost-only (127.0.0.1)."
  exit 1
}

$env:HOST = $HostBind
$env:PORT = "$Port"
# Never allow raw getDb seal bypass by default on Windows launcher
if (-not $env:RICK_C4_ALLOW_RAW_GETDB) {
  # leave unset -- production seal stays closed
}

# Live durable state = %LOCALAPPDATA%\hermes (not repo .hermes/development).
$hermesHome = $null
if ($env:LOCALAPPDATA) {
  $hermesHome = Join-Path $env:LOCALAPPDATA "hermes"
}
if ($hermesHome -and (Test-Path -LiteralPath $hermesHome)) {
  $env:HERMES_HOME = $hermesHome
  $env:RICK_CONTROLLER_USE_HERMES_STATE = "1"
  Write-Host "    HERMES_HOME: $hermesHome"
  Write-Host "    RICK_CONTROLLER_USE_HERMES_STATE: 1 (live AppData)"
} else {
  Write-Host "    HERMES_HOME: missing - UI will label repo fallback as NOT LIVE"
}

Write-Host ""
Write-Host "Starting Control Center (localhost only)..."
Write-Host "URL: http://${HostBind}:${Port}"
Write-Host "Stop with Ctrl+C"
Write-Host ""

Set-Location $CcDir
& node --no-warnings server.js
exit $LASTEXITCODE
