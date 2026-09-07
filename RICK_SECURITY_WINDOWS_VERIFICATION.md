# RICK SECURITY — WINDOWS LOCAL VERIFICATION PACKAGE

**Status:** Checklist only — **NOT_HOST_VERIFIED** until run on Michael’s Windows machine.  
**Do not** mark complete from Ubuntu Cloud Agent.

---

## How to run

On **Local Rick Windows** (PowerShell as Administrator where noted):

```powershell
cd "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
# or your actual clone path
```

Save outputs to a folder e.g. `Desktop\RickSecurityVerify-YYYYMMDD\` and keep **no secrets** in the paste back to Cursor.

---

## 1. Listeners

```powershell
Get-NetTCPConnection -State Listen |
  Select-Object LocalAddress, LocalPort, OwningProcess |
  Sort-Object LocalPort |
  Format-Table -AutoSize

Get-Process -Id (Get-NetTCPConnection -State Listen).OwningProcess -ErrorAction SilentlyContinue |
  Select-Object Id, ProcessName |
  Sort-Object Id -Unique
```

**Expect:**

| Port | Bind |
|------|------|
| 3847 | `127.0.0.1` (not `0.0.0.0`) |
| 11434 | `127.0.0.1` if Ollama local |

**Fail if** Rick/Ollama on `0.0.0.0` / `::` without documented secure remote architecture.

---

## 2. Firewall

```powershell
Get-NetFirewallProfile | Format-List Name, Enabled
Get-NetFirewallRule -Enabled True |
  Where-Object { $_.Direction -eq 'Inbound' } |
  Select-Object DisplayName, Profile, Action, Direction |
  Sort-Object DisplayName |
  Format-Table -AutoSize
```

Optional (from Rick Stage 2 plans): review generated `scripts/cybersecurity/generated/*-apply.ps1` — apply **only** after reading, with approval.

**Expect:** Defender Firewall **Enabled** on Domain/Private/Public as appropriate; Rick ports not open publicly.

---

## 3. Microsoft Defender

```powershell
Get-MpComputerStatus |
  Select-Object AMServiceEnabled, AntispywareEnabled, RealTimeProtectionEnabled, IoavProtectionEnabled, NisEnabled
```

**Expect:** Real-time protection enabled.

---

## 4. Secrets / vault

```powershell
# Confirm vault path
$env:RICK_VAULT_PATH
Test-Path "C:\Users\falle\OneDrive\Desktop\RickVault"

# Search vault for secret-like patterns (should be empty / only placeholders)
Get-ChildItem -Path "C:\Users\falle\OneDrive\Desktop\RickVault" -Recurse -File -ErrorAction SilentlyContinue |
  Select-String -Pattern "BRAVE_SEARCH_API_KEY|sk-[A-Za-z0-9]{10,}|OLLAMA_API_KEY\s*=" |
  Select-Object -First 20 Path, LineNumber
```

**Expect:** No raw provider keys in Obsidian/OneDrive vault.

Check `.env` / Hermes home ACLs (user-only), not world-readable.

---

## 5. Worker sandbox availability (inventory only)

```powershell
Get-Command docker, podman, wsl -ErrorAction SilentlyContinue
# Optional: Windows Sandbox feature state
Get-WindowsOptionalFeature -Online -FeatureName Containers-DisposableClientVM -ErrorAction SilentlyContinue
```

Record what exists. Isolation on Windows remains **DESIGNED** until a chosen runtime is tested.

---

## 6. Rick regression (from repo on Windows)

```powershell
npm run security:regression
npm run smoke:cyber-stage5
npm run audit:cyber-stage5
npm run audit:autonomy-enforcement
```

All must PASS.

---

## 7. OneDrive / sync attestation (manual)

Write answers (no secrets):

```text
Sync system: OneDrive / Obsidian Sync / other: ________
Personal vault only (not public share links): YES/NO
Known sharing links to RickVault: NONE / list
Device encryption (BitLocker): YES/NO
```

---

## Result form (paste back)

```text
Windows Local Rick: HOST_VERIFIED / NOT_HOST_VERIFIED
Rick :3847 bind: ________
Ollama :11434 bind: ________
Defender Firewall enabled: YES/NO
Defender RTP enabled: YES/NO
Secrets in vault search: NONE / FOUND
security:regression: PASS/FAIL
Date: ________
```

Until this form is filled from the real machine:

```text
Windows Local Rick: NOT_HOST_VERIFIED
```
