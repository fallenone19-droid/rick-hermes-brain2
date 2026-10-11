/**
 * Hidden prompt. Writes RICK_YOUTUBE_API_KEY into the Hermes .env.
 * Never prints or logs the key.
 */
param(
  [string]$HermesHome = $(Join-Path $env:LOCALAPPDATA "hermes"),
  [switch]$SelfTest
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
    if ($line -match ("^\s*" + [regex]::Escape($Name) + "\s*=")) { continue }
    $kept.Add($line)
  }
  $kept.Add("$Name=$Value")
  $utf8 = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($EnvFile, (($kept -join "`r`n").TrimEnd() + "`r`n"), $utf8)
}

$plain = ""
if ($SelfTest) {
  $plain = "youtube-test-key-not-real"
} else {
  $secure = Read-Host -AsSecureString -Prompt "YouTube Data API key"
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try {
    $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
  } finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
  }
}
if (-not $plain) {
  Write-Output "RICK_YOUTUBE_API_KEY=MISSING"
  exit 2
}
$envFile = Join-Path $HermesHome ".env"
Set-RickEnvLine -Name "RICK_YOUTUBE_API_KEY" -Value $plain -EnvFile $envFile
$plain = ""
Remove-Variable plain -ErrorAction SilentlyContinue
Write-Output "RICK_YOUTUBE_API_KEY=PRESENT"
Write-Output "RICK_YOUTUBE_API_KEY_LOGGED=NEVER"
