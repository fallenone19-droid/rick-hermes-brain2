# Discord paste helper — clipboard + Downloads drop file
# Usage:
#   powershell -ExecutionPolicy Bypass -File "\\wsl$\Ubuntu\home\omni\rick-hermes-brain2\scripts\discord-paste.ps1" -Text "line1`nline2"
#   powershell -ExecutionPolicy Bypass -File "\\wsl$\Ubuntu\home\omni\rick-hermes-brain2\scripts\discord-paste.ps1" -Path ".\drill.txt"
# Then drag %USERPROFILE%\Downloads\rick-discord-paste.txt into Discord (or Ctrl+V if short).

param(
  [Parameter(ParameterSetName = "Text")]
  [string]$Text,

  [Parameter(ParameterSetName = "Path")]
  [string]$Path,

  [string]$OutName = "rick-discord-paste.txt",

  [switch]$NoExplorer
)

$ErrorActionPreference = "Stop"

if ($Path) {
  if (-not (Test-Path -LiteralPath $Path)) {
    Write-Host "ERROR: file not found: $Path"
    exit 1
  }
  $body = Get-Content -LiteralPath $Path -Raw
} elseif ($null -ne $Text -and $Text.Length -gt 0) {
  $body = $Text
} else {
  Write-Host "ERROR: pass -Text or -Path"
  Write-Host 'Example: ...\discord-paste.ps1 -Text "go`n`nOne file only."'
  exit 1
}

# Normalize to Discord-friendly newlines
$body = $body -replace "`r`n", "`n" -replace "`r", "`n"
$body = $body.TrimEnd() + "`n"

$outDir = Join-Path $env:USERPROFILE "Downloads"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
$outPath = Join-Path $outDir $OutName
Set-Content -LiteralPath $outPath -Value $body -Encoding utf8

try {
  Set-Clipboard -Value $body
  $clip = "clipboard OK"
} catch {
  $clip = "clipboard skipped ($($_.Exception.Message))"
}

Write-Host "==> Discord paste kit"
Write-Host "    file:   $outPath"
Write-Host "    chars:  $($body.Length)"
Write-Host "    clip:   $clip"
Write-Host ""
Write-Host "Next: drag the file into Discord (#inbox or work channel),"
Write-Host "      or Ctrl+V for short messages (Shift+Enter for newlines)."

if (-not $NoExplorer) {
  Start-Process explorer.exe -ArgumentList "/select,`"$outPath`""
}

exit 0
