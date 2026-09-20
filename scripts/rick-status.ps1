# Rick status — run anytime:
#   powershell -ExecutionPolicy Bypass -File .\scripts\rick-status.ps1
$ErrorActionPreference = "Continue"
$H = Join-Path $env:LOCALAPPDATA "hermes"
Write-Host "=== Rick status ==="
# Freshness stamp — run date/time with UTC offset, separates fresh run from scrollback.
Write-Host "Checked:      $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss zzz')"
# Freshness stamp — PowerShell engine version running this script.
Write-Host "PS version:   $($PSVersionTable.PSVersion.Major).$($PSVersionTable.PSVersion.Minor)"
# Brain commit — short HEAD sha of the WSL git brain; soft-fails to 'unknown' if wsl/git unavailable.
$HeadSha = (wsl -d Ubuntu -e bash -lc "cd /home/omni/rick-hermes-brain2 && git rev-parse --short HEAD")
if ($LASTEXITCODE -ne 0 -or -not $HeadSha) { $HeadSha = "unknown" } else { $HeadSha = ($HeadSha -join "").Trim() }
Write-Host "Brain HEAD:   $HeadSha"
Write-Host "Hermes home: $H"
Write-Host "SOUL.md:     $(Test-Path (Join-Path $H 'SOUL.md'))"
if (Test-Path (Join-Path $H 'SOUL.md')) {
  $line = (Get-Content (Join-Path $H 'SOUL.md') -TotalCount 1)
  Write-Host "SOUL head:   $line"
}
Write-Host "brain-routing skill: $(Test-Path (Join-Path $H 'skills\brain-routing\SKILL.md'))"
Write-Host "coding-training skill: $(Test-Path (Join-Path $H 'skills\coding-training\SKILL.md'))"
Write-Host "rick-core skill: $(Test-Path (Join-Path $H 'skills\rick-core\SKILL.md'))"
Write-Host "obsidian-vault skill: $(Test-Path (Join-Path $H 'skills\obsidian-vault\SKILL.md'))"
Write-Host "rick-research skill: $(Test-Path (Join-Path $H 'skills\rick-research\SKILL.md'))"
$ActivePhase = "unknown"
try {
  # Prefer sync-folder / env override; fall back to known WSL brain paths.
  $phaseCandidates = @()
  if ($env:RICK_CANONICAL_REPO) {
    $phaseCandidates += (Join-Path $env:RICK_CANONICAL_REPO "rick\ACTIVE-PHASE.md")
  }
  $phaseCandidates += @(
    "\\wsl$\Ubuntu\home\omni\rick-hermes-brain2\rick\ACTIVE-PHASE.md",
    "\\wsl$\Ubuntu\home\falle\rick-hermes-brain2\rick\ACTIVE-PHASE.md"
  )
  foreach ($phasePath in $phaseCandidates) {
    if (-not (Test-Path $phasePath)) { continue }
    # ACTIVE-PHASE.md uses **Current:** (not **Active)
    $hit = Select-String -Path $phasePath -Pattern '^\*\*Current:' | Select-Object -First 1
    if ($hit) {
      $ActivePhase = $hit.Line.Trim()
      break
    }
  }
} catch { }
Write-Host "Active phase: $ActivePhase"
Write-Host "Foundation:   Phase 0–2 Research — factories STRAY until Phase 3+"
$envPath = Join-Path $H ".env"
$key = $null
if (Test-Path $envPath) {
  $m = Select-String -Path $envPath -Pattern '^\s*OLLAMA_API_KEY\s*=\s*(.+)\s*$' | Select-Object -Last 1
  if ($m) { $key = $m.Matches.Groups[1].Value.Trim() }
  if ($key) { Write-Host "API key len: $($key.Length)" } else { Write-Host "API key len: missing" }
} else { Write-Host "API key len: missing (no .env)" }
try {
  if ($key) {
    Invoke-RestMethod -Uri "https://ollama.com/v1/models" -Headers @{ Authorization = "Bearer $key" } | Out-Null
    Write-Host "Ollama auth: OK"
  } else { Write-Host "Ollama auth: no key" }
} catch {
  $code = $null
  if ($_.Exception.Response) { $code = [int]$_.Exception.Response.StatusCode }
  Write-Host "Ollama auth: FAIL $code"
}
Write-Host "Exit code:   0"
Write-Host "=== done ==="
