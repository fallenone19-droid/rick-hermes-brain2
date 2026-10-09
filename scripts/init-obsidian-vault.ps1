# Init Obsidian vault from locked Rick plan (Phase 1 layout)
#   powershell -ExecutionPolicy Bypass -File ./scripts/init-obsidian-vault.ps1
#
# Default vault path — change if your Desktop path differs.

$ErrorActionPreference = "Stop"
$Vault = "C:\Users\falle\OneDrive\Desktop\RickVault"
if ($env:RICK_VAULT_PATH) { $Vault = $env:RICK_VAULT_PATH }

Write-Host "==> Vault: $Vault"
Write-Host "SCHEMA=NUMBERED_RICKVAULT"
Write-Host "DELETE=NO"

$dirs = @(
  "00 Agent",
  "01 Human",
  "02 Current State",
  "03 Projects",
  "04 Research",
  "05 Decisions",
  "06 Procedures",
  "07 Knowledge",
  "08 Ideas",
  "09 History",
  "10 Archive"
)

foreach ($d in $dirs) {
  $full = Join-Path $Vault $d
  if (Test-Path -LiteralPath $full) {
    Write-Host ("keep    " + $d)
  } else {
    New-Item -ItemType Directory -Force -Path $full | Out-Null
    Write-Host ("created " + $d)
  }
}

Write-Host "==> Done. Existing notes were not overwritten or deleted."
exit 0
