# Hidden setup. Writes RICK_NTFY_TOPIC into the Hermes .env Rick reads.
# Prints the topic name so Michael can subscribe. Never prints a token.
param(
  [string]$HermesHome = $(Join-Path $env:LOCALAPPDATA "hermes"),
  [switch]$WithToken,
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
    if ($line -match ('^\s*' + [regex]::Escape($Name) + '\s*=')) { continue }
    $kept.Add($line)
  }
  $kept.Add($Name + "=" + $Value)
  $utf8 = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($EnvFile, (($kept -join "`r`n").TrimEnd() + "`r`n"), $utf8)
}

function Get-RickEnvLine {
  param([string]$Name, [string]$EnvFile)
  if (-not (Test-Path -LiteralPath $EnvFile)) { return "" }
  foreach ($line in @(Get-Content -LiteralPath $EnvFile)) {
    if ($line -match ('^\s*' + [regex]::Escape($Name) + '\s*=\s*(.+)\s*$')) {
      return $Matches[1].Trim().Trim('"').Trim("'")
    }
  }
  return ""
}

function New-RickNtfyTopic {
  $bytes = New-Object byte[] 24
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  $rng.GetBytes($bytes)
  $text = [Convert]::ToBase64String($bytes)
  $text = $text.Replace("+", "-").Replace("/", "_").Replace("=", "")
  return "rick-" + $text
}

$envFile = Join-Path $HermesHome ".env"
$topic = Get-RickEnvLine -Name "RICK_NTFY_TOPIC" -EnvFile $envFile
if ($topic -notmatch '^rick-[A-Za-z0-9_-]{20,}$') {
  $topic = New-RickNtfyTopic
  Set-RickEnvLine -Name "RICK_NTFY_TOPIC" -Value $topic -EnvFile $envFile
}
if (-not (Get-RickEnvLine -Name "RICK_NTFY_SERVER" -EnvFile $envFile)) {
  Set-RickEnvLine -Name "RICK_NTFY_SERVER" -Value "https://ntfy.sh" -EnvFile $envFile
}

if ($WithToken -and -not $SelfTest) {
  $secure = Read-Host -AsSecureString -Prompt "ntfy token"
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try {
    $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
  } finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
  }
  if ($plain) {
    Set-RickEnvLine -Name "RICK_NTFY_TOKEN" -Value $plain -EnvFile $envFile
  }
  $plain = ""
  Remove-Variable plain -ErrorAction SilentlyContinue
  Write-Output "NTFY_TOKEN=PRESENT"
} else {
  Write-Output "NTFY_TOKEN=NOT_USED"
}

Write-Output ("RICK_NTFY_TOPIC=" + $topic)
Write-Output "NTFY_TOPIC_LOGGED=NAME_ONLY"
Write-Output "iPhone: Install ntfy from the App Store. Open it, tap +, choose Subscribe to topic, paste the topic name above, leave the server as ntfy.sh, and allow notifications."
Write-Output "Android: Install ntfy from the Play Store or F-Droid. Open it, tap +, choose Subscribe to topic, paste the topic name above, leave the server as ntfy.sh, and allow notifications."
