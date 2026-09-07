# RICK SECURITY — 95 FINAL GAPS (post–infrastructure inspection)

**Date:** 2026-09-07  
**Companion:** `RICK_INFRASTRUCTURE_SECURITY_CLOSURE_REPORT.md`

```text
NETWORK / HOST CYBERSECURITY:          90 / 100
ACTION SAFETY / AUTONOMY ENFORCEMENT:  95 / 100
```

```text
Ubuntu host firewall:     FIREWALL_NOT_ENFORCED
Cloud perimeter:          UNKNOWN / EXTERNAL_OPS_REQUIRED
Worker isolation:         PARTIAL
Cloud↔Local transport:    EXTERNAL_DEPENDENCY / PARTIAL (OneDrive path)
Windows Local Rick:       NOT_HOST_VERIFIED
```

**Has Network/Host reached 95?** NO  
**Brave activation?** NO  

Rubric **unchanged**. Cap holds: no `REAL_ENFORCED` ⇒ Network/Host cannot be 95.

---

## A. FIXABLE IN CODE

Done in Stages 1–5 (action safety 95, app network policy, honest labels).  
**No further Stage 6 coding** will create host firewall or cloud SG evidence.

---

## B. REQUIRES CURRENT / DURABLE UBUNTU HOST

| Gap | Live finding | Exact remediation |
|-----|--------------|-------------------|
| Host firewall | No ufw/nft/iptables; apt cannot locate `ufw` on this Cursor image without further apt work | On **durable** Cloud Rick Ubuntu (Michael-approved): `apt-get update && apt-get install -y ufw` → deny inbound default → deny 3847/11434 → preserve admin → verify → rollback test → only then `REAL_ENFORCED` |
| Apply on Cursor pod | Admin = Cursor control plane; SSH absent; firewall enable **lockout risk** | **Do not** enable UFW on ephemeral Cursor agent without Cursor-safe plan |
| STRONG isolation | Docker/Podman/bwrap absent; `unshare` = PARTIAL | Install container runtime on durable host; no docker.sock in workers; re-run escape suite |

---

## C. REQUIRES CLOUD PROVIDER

| Gap | Live finding | Exact remediation |
|-----|--------------|-------------------|
| Provider SG | No AWS/GCP/Azure metadata; Cursor env null | In provider/hosting dashboard: confirm **3847** and **11434** not public; record ports/CIDRs/timestamp via manual attestation |

---

## D. REQUIRES LOCAL WINDOWS HOST

| Gap | Status | Exact remediation |
|-----|--------|-------------------|
| Windows verification | NOT_HOST_VERIFIED | Run `RICK_SECURITY_WINDOWS_VERIFICATION.md` on Michael’s PC; return result form |

---

## E. REQUIRES MICHAEL

```text
MICHAEL ACTION REQUIRED — STOPPED ITEMS

1. FIREWALL PACKAGE / APPLY
   - This Cursor pod: ufw/nft/iptables MISSING; `apt-get install ufw` dry-run → package not located.
   - Approve install+apply only on durable Cloud Rick Ubuntu (or decide Cursor pod is out of scope for REAL_ENFORCED).
   - Commands: see RICK_INFRASTRUCTURE_SECURITY_CLOSURE_REPORT.md Part 1.
   - Preserve Cursor/SSH admin path BEFORE enable.

2. CLOUD SECURITY GROUP
   - Inspect hosting dashboard: public inbound must not include 3847 or 11434.
   - Paste non-secret attestation (provider, public IP, allowed ports, CIDRs, time).

3. ONEDRIVE / VAULT SYNC
   - Confirm RickVault under OneDrive is not publicly shared.
   - Confirm no raw API keys in vault (search checklist in Windows doc).

4. WINDOWS LOCAL RICK
   - Execute RICK_SECURITY_WINDOWS_VERIFICATION.md; return HOST_VERIFIED form.

5. AFTER EVIDENCE
   - Re-run: npm run security:regression && npm run smoke:cyber-stage5
   - Re-score Network/Host only with REAL_ENFORCED + VERIFIED perimeter (+ Windows if cross-deploy score matters).
   - Still do NOT auto-activate Brave.
```

---

## Why more code will not hit 95

Missing controls are **host packet filter**, **provider SG**, **strong runtime isolation**, **verified sync**, **Windows evidence**.  
Repo already refuses to mislabel scripts as `REAL_ENFORCED`.

---

## STOP

No Stage 6. No Brave. No silent sudo installs. Infrastructure work is Michael’s next gate.
