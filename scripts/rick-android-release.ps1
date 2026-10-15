# Builds the signed Rick phone app (build number from the code on main) and puts it where the app's
# "Install update" button finds it. Double-click "Build Rick phone app.cmd" next to this file.
#
# The signing password is stored encrypted for YOUR Windows account only (store-pass.dpapi). This script decrypts it
# in memory, writes it to a temporary file only you can read, builds, and deletes the file. It never prints it.
$ErrorActionPreference = 'Stop'
$release = Join-Path $env:LOCALAPPDATA 'hermes\rick-android-release'
$encFile = Join-Path $release 'store-pass.dpapi'
if (-not (Test-Path $encFile)) { throw "The signing password file is missing: $encFile" }

$tmp = Join-Path $env:TEMP ("rick-sign-" + [guid]::NewGuid().ToString('N') + ".txt")
try {
  $bytes = [IO.File]::ReadAllBytes($encFile)
  if ($bytes.Length -gt 4 -and $bytes[0] -eq 1 -and $bytes[1] -eq 0 -and $bytes[2] -eq 0 -and $bytes[3] -eq 0) {
    # A raw Windows DPAPI blob (how store-pass.dpapi is stored). Only this Windows account can open it.
    Add-Type -AssemblyName System.Security
    $plain = [Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect($bytes, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)).Trim()
  } else {
    # The text form made by ConvertFrom-SecureString.
    $secure = ConvertTo-SecureString ([Text.Encoding]::ASCII.GetString($bytes).Trim())
    $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try { $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
  }
  New-Item -ItemType File -Path $tmp -Force | Out-Null
  & icacls $tmp /inheritance:r /grant:r "$($env:USERNAME):(R,W)" | Out-Null
  [IO.File]::WriteAllText($tmp, $plain)
  $plain = $null
  $wslTmp = (& wsl.exe -d Ubuntu -e wslpath -u ($tmp -replace '\\','/')).Trim()
  # Always use the newest script from main, not an old copy.
  & wsl.exe -d Ubuntu -e bash -c "git -C /home/omni/rick-dev fetch origin main --quiet; git -C /home/omni/rick-dev show origin/main:scripts/rick-android-release.sh > /tmp/rick-android-release.sh; chmod +x /tmp/rick-android-release.sh"
  & wsl.exe -d Ubuntu -e env "RICK_ANDROID_KEYSTORE_PASS_FILE=$wslTmp" bash /tmp/rick-android-release.sh
  if ($LASTEXITCODE -ne 0) { throw "The build stopped (code $LASTEXITCODE). Nothing was installed on the phone." }
  Write-Host ""
  Write-Host "The new Rick build is ready. On the phone: open Rick > Home > Install update." -ForegroundColor Green
}
finally {
  if (Test-Path $tmp) { Remove-Item $tmp -Force }
}
