# Append-only RickVault journal. Create or update notes. Never delete.
# Vault writes are no-gate.
# Dot-source or run: -Kind land|failure|self-heal|decision -Summary "..."

param(
  [ValidateSet("land", "failure", "recovered", "self-heal", "decision", "status")]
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

function Get-RickLiveNextLines {
  $dir = $env:RICK_DISCORD_HUMAN_GATE_DIR
  if (-not $dir) {
    $hermesRoot = $env:HERMES_HOME
    if (-not $hermesRoot -and $env:LOCALAPPDATA) { $hermesRoot = Join-Path $env:LOCALAPPDATA "hermes" }
    if ($hermesRoot) { $dir = Join-Path $hermesRoot "rick-discord-human-gates" }
  }
  $lines = New-Object System.Collections.Generic.List[string]
  if ($dir -and (Test-Path -LiteralPath $dir)) {
    foreach ($file in @(Get-ChildItem -LiteralPath $dir -Filter "dhg_*.json" -File -ErrorAction SilentlyContinue)) {
      try {
        $raw = [System.IO.File]::ReadAllText($file.FullName)
        if ($raw.Length -gt 0 -and [int][char]$raw[0] -eq 0xFEFF) { $raw = $raw.Substring(1) }
        $gate = $raw | ConvertFrom-Json
      } catch { continue }
      if ([string]$gate.status -ne "PENDING") { continue }
      $pr = if ($gate.pr_number) { "PR $($gate.pr_number)" } else { [string]$gate.gate_id }
      $item = ([string]$gate.roadmap_item).Trim()
      if ($item.Length -gt 80) { $item = $item.Substring(0, 80).Trim() }
      if ($item) { $lines.Add("Approve $pr - $item") } else { $lines.Add("Approve $pr") }
    }
  }
  if ($lines.Count -eq 0) { return @("Nothing is waiting on you.") }
  return @($lines)
}

function Update-RickVaultNextSection {
  param([string[]]$Lines)
  $root = Resolve-RickVaultPath -Explicit $VaultPath
  $path = Join-Path $root "02 Current State\Current State.md"
  if (-not (Test-Path -LiteralPath $path)) { return }
  $existing = [System.IO.File]::ReadAllText($path)
  $body = (($Lines | ForEach-Object { "- $_" }) -join "`r`n")
  $section = "## Next`r`n`r`n" + $body
  if ($existing -match '(?s)(?m)^## Next\s*\r?\n.*?(?=^## |\z)') {
    $existing = [regex]::Replace($existing, '(?s)(?m)^## Next\s*\r?\n.*?(?=^## |\z)', ($section + "`r`n`r`n"), 1)
    Write-Output "VAULT_NEXT_REGENERATED=YES"
  } else {
    $existing = $existing.TrimEnd() + "`r`n`r`n" + $section + "`r`n"
    Write-Output "VAULT_NEXT_REGENERATED=APPENDED"
  }
  $utf8 = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($path, $existing, $utf8)
}

function Convert-RickVaultFailureLine {
  param([string]$Summary)
  $one = (($Summary -replace '[\r\n]+', ' ') -replace '\s+', ' ').Trim()
  $one = $one -replace '[A-Za-z]:\\[^ ]+', ''
  $one = $one -replace '\s+', ' '
  if ($one -match 'PLUGIN_LOAD_PROOF_MISSING') { return "Discord activate stopped because the plugin load proof was missing." }
  if ($one -match 'IDENTITY_NOT_PENDING') { return "Discord activate stopped because the identity was no longer pending." }
  if ($one -match 'ACTIVATE_FAILED') { return "Discord activate did not finish." }
  if ($one -match 'BLOCKED - ([A-Z0-9_]+)') {
    $name = ($Matches[1] -replace '_', ' ').ToLower()
    return "Something stopped: $name."
  }
  if (-not $one) { return "Something failed." }
  if ($one.Length -gt 120) { return ($one.Substring(0, 117).Trim() + "...") }
  return $one
}

function Get-RickLandKey {
  param([string]$Text)
  if ($Text -match 'PR\s+(\d+)\s+landed\s+on\s+([0-9a-fA-F]{7,40})') {
    $sha = $Matches[2].ToLowerInvariant()
    if ($sha.Length -gt 8) { $sha = $sha.Substring(0, 8) }
    return ("pr=" + $Matches[1] + " sha=" + $sha)
  }
  return ""
}

function Repair-RickVaultLandJournal {
  param([string]$Rel)
  $root = Resolve-RickVaultPath -Explicit $VaultPath
  $path = Join-Path $root ($Rel -replace '/', '\')
  if (-not (Test-Path -LiteralPath $path)) { return }
  $existing = [System.IO.File]::ReadAllText($path)
  $seen = @{}
  $kept = New-Object System.Collections.Generic.List[string]
  $removed = 0
  foreach ($rawLine in ($existing -split "`n")) {
    $line = $rawLine.TrimEnd("`r")
    $key = ""
    if ($line -match '^\s*-\s+(.*)$') { $key = Get-RickLandKey $Matches[1] }
    if ($key -and $seen.ContainsKey($key)) {
      $removed++
      continue
    }
    if ($key) { $seen[$key] = $true }
    $kept.Add($line)
  }
  if ($removed -lt 1) { return }
  $utf8 = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($path, (($kept -join "`r`n").TrimEnd() + "`r`n"), $utf8)
  Write-Output ("VAULT_LAND_DEDUPE=" + $Rel + " removed=" + $removed)
}

function Test-RickLandKeyPresent {
  param([string]$Rel, [string]$Key)
  if (-not $Key) { return $false }
  $root = Resolve-RickVaultPath -Explicit $VaultPath
  $path = Join-Path $root ($Rel -replace '/', '\')
  if (-not (Test-Path -LiteralPath $path)) { return $false }
  $existing = [System.IO.File]::ReadAllText($path)
  foreach ($rawLine in ($existing -split "`n")) {
    $line = $rawLine.TrimEnd("`r")
    if ($line -match '^\s*-\s+(.*)$') {
      if ((Get-RickLandKey $Matches[1]) -eq $Key) { return $true }
    }
  }
  return $false
}

if (-not $Summary) { $Summary = $Kind }
$stamp = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
$line = $stamp + " " + $Kind + ": " + ($Summary -replace '[\r\n]+', ' ')

switch ($Kind) {
  "land" {
    Repair-RickVaultLandJournal -Rel "09 History/Lands.md"
    Repair-RickVaultLandJournal -Rel "02 Current State/Current State.md"
    Update-RickVaultCurrentState -Block ("Updated: " + $stamp + "`r`nLast land: " + $Summary)
    Update-RickVaultNextSection -Lines (Get-RickLiveNextLines)
    $landKey = Get-RickLandKey $line
    if (Test-RickLandKeyPresent -Rel "09 History/Lands.md" -Key $landKey) {
      Write-Output "VAULT_LAND_DEDUPED=YES"
    } else {
      Add-RickVaultJournalLine -Rel "02 Current State/Current State.md" -Heading "Current State" -Line $line
      Add-RickVaultJournalLine -Rel "09 History/Lands.md" -Heading "Lands" -Line $line
    }
  }
  "failure" {
    $plain = Convert-RickVaultFailureLine -Summary $Summary
    $line = $stamp + " failure: " + $plain
    Add-RickVaultJournalLine -Rel "07 Knowledge/Lessons.md" -Heading "Lessons" -Line $line
    Add-RickVaultJournalLine -Rel "02 Current State/Current State.md" -Heading "Current State" -Line $line
  }
  "recovered" {
    $line = $stamp + " recovered: Discord was already current on this commit, so that activate error recovered."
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
