# Verify Ollama Cloud auth from Hermes .env (never prints the key)
#   powershell -ExecutionPolicy Bypass -File .\scripts\verify-ollama.ps1

$ErrorActionPreference = "Stop"
$EnvPath = Join-Path $env:LOCALAPPDATA "hermes\.env"

if (-not (Test-Path $EnvPath)) {
  Write-Host "ERROR: Missing $EnvPath"
  Write-Host "Create it with:"
  Write-Host "  OLLAMA_API_KEY=your_key"
  Write-Host "  OLLAMA_BASE_URL=https://ollama.com/v1"
  exit 1
}

$key = $null
$base = "https://ollama.com/v1"
Get-Content $EnvPath | ForEach-Object {
  if ($_ -match '^\s*OLLAMA_API_KEY\s*=\s*(.+)\s*$') {
    $key = $Matches[1].Trim().Trim('"').Trim("'")
  }
  if ($_ -match '^\s*OLLAMA_BASE_URL\s*=\s*(.+)\s*$') {
    $base = $Matches[1].Trim().Trim('"').Trim("'").TrimEnd('/')
  }
}

if ([string]::IsNullOrWhiteSpace($key)) {
  Write-Host "ERROR: OLLAMA_API_KEY is empty in $EnvPath"
  exit 1
}

Write-Host "==> Checking key (length $($key.Length), not printed)"
Write-Host "==> GET $base/models"

try {
  $headers = @{ Authorization = "Bearer $key" }
  $resp = Invoke-RestMethod -Uri "$base/models" -Headers $headers -Method Get
  $ids = @()
  if ($resp.data) { $ids = $resp.data | ForEach-Object { $_.id } }
  elseif ($resp.models) { $ids = $resp.models | ForEach-Object { $_.name } }
  Write-Host "OK — authenticated. Models available: $($ids.Count)"
  if ($ids -contains "glm-5.3") {
    Write-Host "OK — glm-5.3 is in the list"
  } else {
    Write-Host "NOTE — glm-5.3 not listed; pick one you see in: hermes model"
    $ids | Select-Object -First 12 | ForEach-Object { Write-Host "  - $_" }
  }
  exit 0
} catch {
  $code = $null
  if ($_.Exception.Response) { $code = [int]$_.Exception.Response.StatusCode }
  Write-Host "FAIL — HTTP $code"
  Write-Host $_.Exception.Message
  if ($code -eq 401) {
    Write-Host ""
    Write-Host "Fix: create a NEW key at https://ollama.com/settings/keys"
    Write-Host "Paste the FULL secret into $EnvPath as OLLAMA_API_KEY=..."
    Write-Host "Do NOT paste the key into Cursor chat."
  }
  exit 1
}
