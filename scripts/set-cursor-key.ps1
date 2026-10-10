# Hidden prompt. Writes CURSOR_API_KEY into the Hermes .env the launcher reads.
# Never prints or logs the key.
param(
  [string]$HermesHome = $(Join-Path $env:LOCALAPPDATA "hermes"),
  [switch]$SelfTest
)

$ErrorActionPreference = "Stop"

function Set-RickCursorKeyLine {
  param([string]$Value, [string]$EnvFile)
  $dir = Split-Path -Parent $EnvFile
  [System.IO.Directory]::CreateDirectory($dir) | Out-Null
  $lines = @()
  if (Test-Path -LiteralPath $EnvFile) {
    $lines = @(Get-Content -LiteralPath $EnvFile)
  }
  $kept = New-Object System.Collections.Generic.List[string]
  foreach ($line in $lines) {
    if ($line -match '^\s*CURSOR_API_KEY\s*=') { continue }
    $kept.Add($line)
  }
  $kept.Add("CURSOR_API_KEY=$Value")
  $utf8 = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($EnvFile, (($kept -join "`r`n").TrimEnd() + "`r`n"), $utf8)
}

$plain = ""
if ($SelfTest) {
  $plain = "cursor-test-key-not-real"
} else {
  $secure = Read-Host -AsSecureString -Prompt "Cursor API key"
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try {
    $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
  } finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
  }
}
if (-not $plain) {
  Write-Output "CURSOR_API_KEY=MISSING"
  exit 2
}
$envFile = Join-Path $HermesHome ".env"
Set-RickCursorKeyLine -Value $plain -EnvFile $envFile
$plain = ""
Remove-Variable plain -ErrorAction SilentlyContinue
Write-Output "CURSOR_API_KEY=PRESENT"
Write-Output ("CURSOR_API_KEY_FILE=" + $envFile)
Write-Output "CURSOR_API_KEY_LOGGED=NEVER"
