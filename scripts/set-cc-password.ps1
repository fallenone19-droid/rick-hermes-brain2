# Sets a new Command Center password on this PC. Never prints the password.
param(
  [string]$DbPath = "/home/omni/rick-canonical-runtime/control-center/data/app.db"
)

$ErrorActionPreference = "Stop"
$secure = Read-Host -AsSecureString -Prompt "New Command Center password (min 12 characters)"
$confirm = Read-Host -AsSecureString -Prompt "Confirm password"
$bstr1 = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
$bstr2 = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($confirm)
try {
  $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr1)
  $again = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr2)
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr1)
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr2)
}
if ($plain -ne $again) {
  $plain = ""
  $again = ""
  Write-Output "CC_PASSWORD=MISMATCH"
  exit 2
}
if (-not $plain -or $plain.Length -lt 12) {
  $plain = ""
  $again = ""
  Write-Output "CC_PASSWORD=TOO_SHORT"
  exit 2
}

$scriptDir = $PSScriptRoot
$mjs = Join-Path $scriptDir "set-cc-password.mjs"
if (-not (Test-Path -LiteralPath $mjs)) {
  $plain = ""
  Write-Output "CC_PASSWORD=SCRIPT_MISSING"
  exit 2
}
$wslMjs = $mjs -replace '\\', '/'
if ($wslMjs -match '^([A-Za-z]):/(.*)$') {
  $wslMjs = "/mnt/" + $Matches[1].ToLower() + "/" + $Matches[2]
}
$env:RICK_CC_NEW_PASSWORD = $plain
$env:RICK_CC_DB = $DbPath
$prior = $env:WSLENV
if ($prior) { $env:WSLENV = $prior + ":RICK_CC_NEW_PASSWORD/u:RICK_CC_DB/u" }
else { $env:WSLENV = "RICK_CC_NEW_PASSWORD/u:RICK_CC_DB/u" }
$plain = ""
$again = ""
Remove-Variable plain, again -ErrorAction SilentlyContinue
& wsl.exe -d Ubuntu -e node $wslMjs
$code = $LASTEXITCODE
Remove-Item Env:RICK_CC_NEW_PASSWORD -ErrorAction SilentlyContinue
Remove-Item Env:RICK_CC_DB -ErrorAction SilentlyContinue
if ($prior) { $env:WSLENV = $prior } else { Remove-Item Env:WSLENV -ErrorAction SilentlyContinue }
if ($code -ne 0) { exit $code }
exit 0
