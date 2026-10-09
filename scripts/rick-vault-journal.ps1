# Append-only RickVault journal. Create or update notes. Never delete.
# Vault writes are no-gate.
# Dot-source or run: -Kind land|failure|self-heal|decision -Summary "..."

param(
  [ValidateSet("land", "failure", "self-heal", "decision", "status")]
  [string]$Kind = "status",
  [string]$Summary = "",
  [string]$VaultPath = ""
)

$ErrorActionPreference = "Stop"

function Resolve-RickVaultPath {
  param([string]$Explicit)
  if ($Explicit) { return $Explicit }
  if ($env:RICK_VAULT_PATH) { return $env:RICK_VAULT_PATH }
  $desk = [Environment]::GetFolderPath("Desktop")
  return (Join-Path $desk "RickVault")
}

function Add-RickVaultJournalLine {
  param(
    [string]$Rel,
    [string]$Heading,
    [string]$Line
  )
  $root = Resolve-RickVaultPath -Explicit $VaultPath
  $path = Join-Path $root ($Rel -replace '/', '\')
  $dir = Split-Path -Parent $path
  if (-not (Test-Path -LiteralPath $dir)) {
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
  }
  $utf8 = New-Object System.Text.UTF8Encoding $false
  if (-not (Test-Path -LiteralPath $path)) {
    $body = "---`ntitle: $Heading`nupdated: $((Get-Date).ToUniversalTime().ToString('yyyy-MM-dd'))`n---`n`n# $Heading`n`n## Journal`n`n- $Line`n"
    [System.IO.File]::WriteAllText($path, $body, $utf8)
    Write-Output ("VAULT_NOTE_CREATED=" + $Rel)
    return
  }
  $existing = [System.IO.File]::ReadAllText($path)
  if ($existing -notmatch '(?m)^## Journal\s*$') {
    $existing = $existing.TrimEnd() + "`r`n`r`n## Journal`r`n"
  }
  $existing = $existing.TrimEnd() + "`r`n- $Line`r`n"
  [System.IO.File]::WriteAllText($path, $existing, $utf8)
  Write-Output ("VAULT_NOTE_UPDATED=" + $Rel)
}

function Update-RickVaultCurrentState {
  param([string]$Block)
  $root = Resolve-RickVaultPath -Explicit $VaultPath
  $rel = "02 Current State\Current State.md"
  $path = Join-Path $root $rel
  if (-not (Test-Path -LiteralPath $path)) {
    Add-RickVaultJournalLine -Rel "02 Current State/Current State.md" -Heading "Current State" -Line $Block
    return
  }
  $existing = [System.IO.File]::ReadAllText($path)
  $start = "<!-- RICK_AUTO_START -->"
  $end = "<!-- RICK_AUTO_END -->"
  $replacement = $start + "`r`n" + $Block.Trim() + "`r`n" + $end
  $i0 = $existing.IndexOf($start)
  $i1 = $existing.IndexOf($end)
  if ($i0 -ge 0 -and $i1 -gt $i0) {
    $existing = $existing.Substring(0, $i0) + $replacement + $existing.Substring($i1 + $end.Length)
    Write-Output "VAULT_CURRENT_STATE_UPDATED=YES"
  } else {
    $existing = $existing.TrimEnd() + "`r`n`r`n" + $replacement + "`r`n"
    Write-Output "VAULT_CURRENT_STATE_UPDATED=APPENDED_BLOCK"
  }
  $utf8 = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($path, $existing, $utf8)
}

if (-not $Summary) { $Summary = $Kind }
$stamp = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
$line = $stamp + " " + $Kind + ": " + ($Summary -replace '[\r\n]+', ' ')

switch ($Kind) {
  "land" {
    Update-RickVaultCurrentState -Block ("Updated: " + $stamp + "`r`nLast land: " + $Summary)
    Add-RickVaultJournalLine -Rel "02 Current State/Current State.md" -Heading "Current State" -Line $line
    Add-RickVaultJournalLine -Rel "09 History/Lands.md" -Heading "Lands" -Line $line
  }
  "failure" {
    Add-RickVaultJournalLine -Rel "07 Knowledge/Lessons.md" -Heading "Lessons" -Line $line
    Add-RickVaultJournalLine -Rel "02 Current State/Current State.md" -Heading "Current State" -Line $line
  }
  "self-heal" {
    Add-RickVaultJournalLine -Rel "02 Current State/Current State.md" -Heading "Current State" -Line $line
    Add-RickVaultJournalLine -Rel "06 Procedures/Self-Heal.md" -Heading "Self-heal" -Line $line
  }
  "decision" {
    Add-RickVaultJournalLine -Rel "05 Decisions/Decision Log.md" -Heading "Decision log" -Line $line
  }
  default {
    Add-RickVaultJournalLine -Rel "02 Current State/Current State.md" -Heading "Current State" -Line $line
  }
}

Write-Output ("VAULT_JOURNAL=" + $Kind)
Write-Output "VAULT_DELETE=NO"
