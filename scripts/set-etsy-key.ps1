/**
 * Hidden prompt. Writes RICK_ETSY_API_KEY and, when given, RICK_ETSY_SHARED_SECRET.
 * Never prints or logs either value.
 * Etsy sends the keystring and a shared secret. Paste the keystring first.
 * If Etsy shows a shared secret, paste that second. Leave it blank if you have only one value.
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
  if ($Value) { $kept.Add("$Name=$Value") }
  $utf8 = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($EnvFile, (($kept -join "`r`n").TrimEnd() + "`r`n"), $utf8)
}

function Read-Hidden([string]$Prompt) {
  $secure = Read-Host -AsSecureString -Prompt $Prompt
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try {
    return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
  } finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
  }
}

$key = ""
$secret = ""
if ($SelfTest) {
  $key = "etsy-test-key-not-real"
  $secret = "etsy-test-secret-not-real"
} else {
  $key = Read-Hidden "Etsy keystring"
  $secret = Read-Hidden "Etsy shared secret (press Enter if you do not have one)"
}
if (-not $key) {
  Write-Output "RICK_ETSY_API_KEY=MISSING"
  exit 2
}
$envFile = Join-Path $HermesHome ".env"
Set-RickEnvLine -Name "RICK_ETSY_API_KEY" -Value $key -EnvFile $envFile
Set-RickEnvLine -Name "RICK_ETSY_SHARED_SECRET" -Value $secret -EnvFile $envFile
$key = ""
$secret = ""
Remove-Variable key -ErrorAction SilentlyContinue
Remove-Variable secret -ErrorAction SilentlyContinue
Write-Output "RICK_ETSY_API_KEY=PRESENT"
Write-Output "RICK_ETSY_API_KEY_LOGGED=NEVER"
