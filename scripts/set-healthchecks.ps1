# Writes RICK_HEALTHCHECKS_PING_URL into the Hermes .env Rick reads.
# Never prints the URL.
param(
  [string]$HermesHome = $(Join-Path $env:LOCALAPPDATA "hermes"),
  [string]$PingUrl = ""
)

$ErrorActionPreference = "Stop"

function Set-RickEnvLine {
  param([string]$Name, [string]$Value, [string]$EnvFile)
  $dir = Split-Path -Parent $EnvFile
  [System.IO.Directory]::CreateDirectory($dir) | Out-Null
  $lines = @()
  if (Test-Path -LiteralPath $EnvFile) {
    $lines = @(Get-Content -LiteralPath $EnvFile)
  }
  $kept = New-Object System.Collections.Generic.List[string]
  foreach ($line in $lines) {
    if ($line -match ('^\s*' + [regex]::Escape($Name) + '\s*=')) { continue }
    $kept.Add($line)
  }
  $kept.Add($Name + "=" + $Value)
  $utf8 = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($EnvFile, (($kept -join "`r`n").TrimEnd() + "`r`n"), $utf8)
}

if (-not $PingUrl) {
  $PingUrl = Read-Host -Prompt "Paste the healthchecks.io Ping URL"
}
$PingUrl = $PingUrl.Trim().Trim('"').Trim("'")
if ($PingUrl -notmatch '^https://hc-ping\.com/[A-Za-z0-9-]{8,}$') {
  Write-Output "HEALTHCHECKS_URL=REJECTED"
  exit 2
}

$envFile = Join-Path $HermesHome ".env"
Set-RickEnvLine -Name "RICK_HEALTHCHECKS_PING_URL" -Value $PingUrl -EnvFile $envFile
$PingUrl = ""
Remove-Variable PingUrl -ErrorAction SilentlyContinue
Write-Output "HEALTHCHECKS_URL=PRESENT"
Write-Output "HEALTHCHECKS_URL_LOGGED=NO"
