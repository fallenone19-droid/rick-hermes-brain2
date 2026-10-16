#Requires -Version 5.1
# Runs the queued post-land sync once. The loop doctor starts this hidden after a land.
# Non-admin only. Kills the sync after -LimitMinutes. Writes the result into the queue row.
param(
  [string]$HermesHome = $(Join-Path $env:LOCALAPPDATA "hermes"),
  [int]$LimitMinutes = 25,
  # Test hook: when above 0 it replaces the minutes limit, so a test can let a fake sync write its lock before it is killed.
  [int]$LimitSeconds = 0
)

$ErrorActionPreference = "Stop"
$qDir = Join-Path $HermesHome "rick-post-approve-auto-sync"
$latest = Join-Path $qDir "LATEST_QUEUED.json"
$logDir = Join-Path $qDir "drain-logs"

function Read-Json([string]$Path) {
  $raw = [System.IO.File]::ReadAllText($Path)
  if ($raw.Length -gt 0 -and [int][char]$raw[0] -eq 0xFEFF) { $raw = $raw.Substring(1) }
  return ($raw | ConvertFrom-Json)
}

function Save-Row($Req) {
  $utf8 = New-Object System.Text.UTF8Encoding $false
  $json = ($Req | ConvertTo-Json -Depth 8) + "`n"
  # A newer land may have replaced LATEST while this sync ran. Leave that row QUEUED.
  $cur = $null
  try { $cur = Read-Json $latest } catch { }
  if (-not $cur -or ([string]$cur.request_id -eq [string]$Req.request_id)) {
    [System.IO.File]::WriteAllText($latest, $json, $utf8)
  }
  $one = Join-Path $qDir ([string]$Req.request_id + ".json")
  if (Test-Path -LiteralPath $one) { [System.IO.File]::WriteAllText($one, $json, $utf8) }
}

function Set-Field($Req, [string]$Name, $Value) {
  if ($Req.PSObject.Properties[$Name]) { $Req.$Name = $Value }
  else { $Req | Add-Member -NotePropertyName $Name -NotePropertyValue $Value }
}

$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
  [Security.Principal.WindowsBuiltInRole]::Administrator)
if ($admin) {
  Write-Output "POST_LAND_DRAIN=SKIP_ELEVATED"
  exit 0
}
if (-not (Test-Path -LiteralPath $latest)) {
  Write-Output "POST_LAND_DRAIN=EMPTY"
  exit 0
}
$req = Read-Json $latest
if ([string]$req.status -ne "QUEUED") {
  Write-Output ("POST_LAND_DRAIN=NOTHING status=" + [string]$req.status)
  exit 0
}

$desktop = if ($env:RICK_WINDOWS_RUNTIME) { $env:RICK_WINDOWS_RUNTIME } else { "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain" }
$tool = $null
foreach ($c in @(
  (Join-Path $desktop "scripts\rick-post-approve-auto-sync.ps1"),
  (Join-Path $HermesHome "scripts\rick-post-approve-auto-sync.ps1"),
  (Join-Path $PSScriptRoot "rick-post-approve-auto-sync.ps1")
)) {
  if (Test-Path -LiteralPath $c) { $tool = $c; break }
}
if (-not $tool) {
  Set-Field $req "status" "FAIL"
  Set-Field $req "drain_detail" "POST_APPROVE_AUTO_SYNC_TOOL_MISSING"
  Save-Row $req
  Write-Output "POST_LAND_DRAIN=FAIL detail=TOOL_MISSING"
  exit 1
}

# RUNNING keeps the next doctor pass and the Discord wake from starting a second sync.
Set-Field $req "status" "RUNNING"
Set-Field $req "drain_pid" $PID
Set-Field $req "drain_started_at" ((Get-Date).ToUniversalTime().ToString("o"))
Save-Row $req

New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$stamp = Get-Date -Format "yyyyMMddHHmmss"
$out = Join-Path $logDir ("drain-" + $stamp + ".out.txt")
$err = Join-Path $logDir ("drain-" + $stamp + ".err.txt")
$syncArgs = @("-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", "`"$tool`"")
$merge = [string]$req.merge_commit
if ($merge -match '^[0-9a-f]{40}$') { $syncArgs += @("-ExpectedCommit", $merge) }
if ($req.gate_id) { $syncArgs += @("-GateId", [string]$req.gate_id) }
if ($req.pr_number) { $syncArgs += @("-PrNumber", [string]$req.pr_number) }

$p = Start-Process -FilePath "powershell.exe" -ArgumentList $syncArgs -WindowStyle Hidden -PassThru `
  -RedirectStandardOutput $out -RedirectStandardError $err
$null = $p.Handle
$limitMs = if ($LimitSeconds -gt 0) { $LimitSeconds * 1000 } else { $LimitMinutes * 60 * 1000 }
if ($p.WaitForExit($limitMs)) {
  $code = $p.ExitCode
  $status = if ($code -eq 0) { "PASS" } else { "FAIL" }
  $detail = "exit=" + $code
  $text = ""
  try { $text = [System.IO.File]::ReadAllText($out) } catch { }
  $m = [regex]::Match($text, 'POST_APPROVE_AUTO_SYNC_FAIL=([^\r\n]+)')
  if ($m.Success) { $detail = $m.Groups[1].Value.Trim() }
} else {
  $prev = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  & taskkill.exe /PID $p.Id /T /F 2>$null | Out-Null
  $ErrorActionPreference = $prev
  $status = "TIMEOUT"
  $detail = if ($LimitSeconds -gt 0) { "killed after " + $LimitSeconds + " s" } else { "killed after " + $LimitMinutes + " min" }
}

# Backstop: if the sync was killed (timeout) or died, its lock is still there. Remove it, but only if it is the
# lock of the process this drain started. A lock owned by another process is a newer run and is left alone.
try {
  $lockFile = Join-Path $qDir "RUNNING.json"
  if (Test-Path -LiteralPath $lockFile) {
    $lockObj = Read-Json $lockFile
    if ([int]$lockObj.pid -eq [int]$p.Id) { Remove-Item -LiteralPath $lockFile -Force -ErrorAction SilentlyContinue }
  }
} catch { }

# On a failure, keep the exact error lines the sync printed so the doctor can show them (not only "exit=1").
if ($status -ne "PASS") {
  $errLines = @()
  try {
    foreach ($ln in @(Get-Content -LiteralPath $out -ErrorAction Stop)) {
      $t = ([string]$ln).Trim()
      if ($t -match '^ERROR:' -or $t -match '_NOT_INSTALLED=' -or $t -match '_MISSING=' -or $t -match '^POST_APPROVE_AUTO_SYNC_FAIL=') {
        if ($errLines -notcontains $t) { $errLines += $t }
      }
    }
  } catch { }
  if ($errLines.Count -eq 0) {
    try { $errLines = @(Get-Content -LiteralPath $err -TotalCount 2 -ErrorAction Stop) } catch { }
  }
  Set-Field $req "drain_error" ((($errLines | Select-Object -First 6) -join " | "))
}
Set-Field $req "status" $status
Set-Field $req "drain_detail" $detail
Set-Field $req "drain_log" $out
Set-Field $req "drain_finished_at" ((Get-Date).ToUniversalTime().ToString("o"))
Save-Row $req
Write-Output ("POST_LAND_DRAIN=" + $status + " detail=" + $detail)
if ($status -eq "PASS") { exit 0 }
exit 1
