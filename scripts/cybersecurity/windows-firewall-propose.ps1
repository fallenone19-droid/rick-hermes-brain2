#Requires -Version 5.1
<#
.SYNOPSIS
  PROPOSE ONLY — Windows Defender Firewall rules for Rick (Cyber Stage 1).

.DESCRIPTION
  Does NOT apply rules automatically. Review then run Apply section intentionally.
  Default posture: block inbound to Rick ports from non-local; allow local loopback.

.NOTES
  Michael must approve before applying. Avoid locking yourself out of RDP/SSH.
#>

param(
  [switch]$Apply,
  [int]$RickPort = 3847,
  [int]$OllamaPort = 11434
)

Write-Host "=== Rick Cyber Stage 1 — Windows Firewall PROPOSAL ===" -ForegroundColor Cyan
Write-Host "RickPort=$RickPort OllamaPort=$OllamaPort Apply=$Apply"
Write-Host ""
Write-Host "Proposed rules (not applied unless -Apply):"
Write-Host " 1) Block inbound TCP $RickPort from Any (Internet/LAN)"
Write-Host " 2) Allow inbound TCP $RickPort from 127.0.0.1 only"
Write-Host " 3) Block inbound TCP $OllamaPort from Any"
Write-Host " 4) Allow inbound TCP $OllamaPort from 127.0.0.1 only"
Write-Host " 5) Do NOT open remote access by default"
Write-Host ""
Write-Host "Remote access recommendation: Tailscale / WireGuard / SSH tunnel — not raw port forward."
Write-Host ""

if (-not $Apply) {
  Write-Host "Dry-run only. Re-run with -Apply after review to create rules." -ForegroundColor Yellow
  exit 0
}

# --- Apply (explicit) ---
$rules = @(
  @{ Name = "Rick-Block-Inbound-$RickPort"; Action = "Block"; Port = $RickPort; Remote = "Any" },
  @{ Name = "Rick-Allow-Local-$RickPort"; Action = "Allow"; Port = $RickPort; Remote = "127.0.0.1" },
  @{ Name = "Ollama-Block-Inbound-$OllamaPort"; Action = "Block"; Port = $OllamaPort; Remote = "Any" },
  @{ Name = "Ollama-Allow-Local-$OllamaPort"; Action = "Allow"; Port = $OllamaPort; Remote = "127.0.0.1" }
)

foreach ($r in $rules) {
  $existing = Get-NetFirewallRule -DisplayName $r.Name -ErrorAction SilentlyContinue
  if ($existing) {
    Write-Host "Exists: $($r.Name) — skip"
    continue
  }
  New-NetFirewallRule `
    -DisplayName $r.Name `
    -Direction Inbound `
    -Action $r.Action `
    -Protocol TCP `
    -LocalPort $r.Port `
    -RemoteAddress $r.Remote `
    -Profile Any | Out-Null
  Write-Host "Created: $($r.Name)"
}

Write-Host "Done. Verify with: Get-NetFirewallRule | Where-Object DisplayName -like 'Rick-*'"
