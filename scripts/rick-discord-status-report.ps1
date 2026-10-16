# Dot-source only. Discord status posts for land, failure, heal, and the daily summary.
# Channel is transport. No merge. No approve.

$script:RickStatusChannelId = "1555002829209600060"

function Get-RickStatusBotToken {
  param([string]$HermesHome)
  $envFile = Join-Path $HermesHome ".env"
  if (-not (Test-Path -LiteralPath $envFile)) { return $null }
  foreach ($line in Get-Content -LiteralPath $envFile) {
    if ($line -match '^\s*DISCORD_BOT_TOKEN\s*=\s*(.+)\s*$') {
      return $Matches[1].Trim().Trim('"').Trim("'")
    }
  }
  return $null
}

function Add-RickStatusEvent {
  param(
    [string]$HermesHome,
    [string]$Kind,
    [string]$Detail,
    [string]$PrNumber = "",
    [string]$GateId = "",
    [string]$Commit = "",
    [string]$DiscordState = "",
    [switch]$SkipVault
  )
  if (-not $HermesHome) { return }
  $dir = Join-Path $HermesHome "rick-discord-status"
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
  $obj = [ordered]@{
    at = (Get-Date).ToUniversalTime().ToString("o")
    kind = $Kind
    pr = $PrNumber
    gate_id = $GateId
    commit = $Commit
    discord_state = $DiscordState
    detail = $Detail
  }
  $line = (($obj | ConvertTo-Json -Compress) + "`n")
  $path = Join-Path $dir "events.jsonl"
  $utf8 = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::AppendAllText($path, $line, $utf8)
  Write-Output ("DISCORD_STATUS_EVENT=" + $Kind)
  if ($SkipVault) { return }
  try {
    $vaultKind = "status"
    if ($Kind -match 'RECOVER') { $vaultKind = "recovered" }
    elseif ($Kind -match 'LAND') { $vaultKind = "land" }
    elseif ($Kind -match 'FAIL') { $vaultKind = "failure" }
    elseif ($Kind -match 'HEAL') { $vaultKind = "self-heal" }
    elseif ($Kind -match 'DECISION') { $vaultKind = "decision" }
    $commitNorm = ([string]$Commit -replace '\s', '').ToLowerInvariant()
    $detailFlat = (([string]$Detail -replace '[\r\n]+', ' ') -replace '\s+', ' ').ToLowerInvariant()
    $alreadyCurrent = ([string]$DiscordState) -eq "ACTIVE_VERIFIED_CURRENT" -and $commitNorm -and $detailFlat.Contains($commitNorm)
    if ($vaultKind -eq "failure" -and $alreadyCurrent) { $vaultKind = "recovered" }
    $journal = Join-Path $PSScriptRoot "rick-vault-journal.ps1"
    if (-not (Test-Path -LiteralPath $journal)) {
      $journal = Join-Path (Split-Path -Parent $PSScriptRoot) "scripts\rick-vault-journal.ps1"
    }
    if (Test-Path -LiteralPath $journal) {
      & $journal -Kind $vaultKind -Summary $Detail
      if ($vaultKind -ne "land" -and $PrNumber -and ($commitNorm -match '^[0-9a-f]{40}$')) {
        $idPath = Join-Path $HermesHome "DISCORD_RICK_IDENTITY.json"
        $verified = ""
        $idState = ""
        if (Test-Path -LiteralPath $idPath) {
          try {
            $idRaw = [System.IO.File]::ReadAllText($idPath)
            if ($idRaw.Length -gt 0 -and [int][char]$idRaw[0] -eq 0xFEFF) { $idRaw = $idRaw.Substring(1) }
            $id = $idRaw | ConvertFrom-Json
            $idState = [string]$id.activationState
            $verified = ([string]$id.verifiedCommit).Trim().ToLowerInvariant()
          } catch { }
        }
        if ($idState -eq "ACTIVE_VERIFIED_CURRENT" -and $verified -eq $commitNorm) {
          $short = $commitNorm.Substring(0, 8)
          & $journal -Kind land -Summary ("PR " + $PrNumber + " landed on " + $short)
        }
      }
    } else {
      Write-Output "VAULT_JOURNAL=SKIP_TOOL_MISSING"
    }
  } catch {
    Write-Output ("VAULT_JOURNAL=FAIL " + $_.Exception.Message)
  }
}

function Send-RickStatusMessage {
  param(
    [string]$HermesHome,
    [string]$Content,
    [switch]$DryRun
  )
  if ($DryRun -or $env:RICK_DISCORD_STATUS_DRY_RUN -eq "1" -or $env:RICK_CLOUD_LAND_DISCORD_REPORT -eq "0") {
    Write-Output "DISCORD_STATUS_DRY_RUN=YES"
    Write-Output "---- DISCORD_STATUS_BODY ----"
    Write-Output $Content
    Write-Output "---- END_DISCORD_STATUS_BODY ----"
    return "DRY_RUN"
  }
  if ($env:RICK_DISCORD_ENABLED -ne "1") {
    Write-Output "DISCORD_STATUS_POST=DISCORD_RETIRED"
    return "DISCORD_RETIRED"
  }
  $token = Get-RickStatusBotToken -HermesHome $HermesHome
  if (-not $token) {
    Write-Output "DISCORD_STATUS_POST=FAIL_NO_TOKEN"
    return "FAIL_NO_TOKEN"
  }
  $bodyObj = @{ content = $Content }
  $json = $bodyObj | ConvertTo-Json -Compress
  try {
    Invoke-RestMethod -Method POST `
      -Uri ("https://discord.com/api/v10/channels/" + $script:RickStatusChannelId + "/messages") `
      -Headers @{ Authorization = "Bot $token"; "Content-Type" = "application/json" } `
      -Body $json | Out-Null
    Write-Output "DISCORD_STATUS_POST=PASS"
    return "PASS"
  } catch {
    Write-Output "DISCORD_STATUS_POST=POST_FAIL"
    return "POST_FAIL"
  }
}

function Test-RickStatusDedup {
  param(
    [string]$HermesHome,
    [string]$Key
  )
  $dir = Join-Path $HermesHome "rick-discord-status"
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
  $path = Join-Path $dir "dedup-heal.txt"
  if (Test-Path -LiteralPath $path) {
    $prev = ((Get-Content -LiteralPath $path -Raw) -replace '\s', '')
    if ($prev -eq $Key) { return $true }
  }
  return $false
}

function Set-RickStatusDedup {
  param(
    [string]$HermesHome,
    [string]$Key
  )
  $dir = Join-Path $HermesHome "rick-discord-status"
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
  $path = Join-Path $dir "dedup-heal.txt"
  $utf8 = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($path, $Key, $utf8)
}
