# RICK SECURITY — 95 FINAL GAPS (Stage 5)

**Date:** 2026-09-07

```text
CURRENT HOST CYBERSECURITY:     90 / 100  (capped — FIREWALL_NOT_ENFORCED)
CROSS-DEPLOYMENT CYBERSECURITY: 84 / 100  (Windows NOT HOST-VERIFIED + cloud SG unknown)
ACTION SAFETY:                  95 / 100
```

Main headline Network/Host uses **conservative current-host score: 90** (not 95).

---

## A. FIXABLE IN CODE — done in Stage 5

- Approval TOCTOU / concurrent lock / replay  
- Policy fail-closed  
- Alert OPEN/ACK/RESOLVED + health coupling  
- Post-condition VERIFIED_SUCCESS vs EXECUTED_UNVERIFIED  
- Symlink escape / docker.sock path deny  
- Security95Readiness + install plan artifacts  
- `smoke:cyber-stage5` + regression inclusion  

---

## B. REQUIRES CURRENT UBUNTU HOST

| Blocker | Remediation |
|---------|-------------|
| FIREWALL_NOT_ENFORCED | Follow `FIREWALL_INSTALL_REQUIRED` plan on **durable** Ubuntu (not blind Cursor pod): install ufw/nft, preserve admin path, deny 3847/11434, verify OS state, rollback test → only then `REAL_ENFORCED` |
| STRONG_ISOLATION | Deploy Docker/Podman **without** docker.sock in workers, or bwrap rootfs pivot; re-test escape suite |

---

## C. REQUIRES CLOUD PROVIDER

| Blocker | Remediation |
|---------|-------------|
| Cloud SG UNKNOWN | In AWS/GCP/Azure/hosting console: confirm no public 3847/11434; record `recordManualCloudAttestation` with publicPorts=[] |

---

## D. REQUIRES LOCAL WINDOWS HOST

| Blocker | Remediation |
|---------|-------------|
| Windows NOT HOST-VERIFIED | On Michael’s Windows: apply Defender plan, verify binds, choose sandbox runtime, run `security:regression` |

---

## E. REQUIRES MICHAEL

```text
MICHAEL ACTION REQUIRED

1. Do NOT install firewall packages on ephemeral Cursor agents without review.
2. On production Cloud Rick Ubuntu: authorize UFW/nftables install + apply (see getFirewallInstallPlan()).
3. Preserve SSH/console admin path BEFORE enable.
4. Verify: ufw status / nft list + external port probe; paste evidence into attestation.
5. Verify cloud security group: 3847 & 11434 not public.
6. Confirm Obsidian Sync / VPN trust model in writing.
7. On Local Windows: apply Defender rules + pick sandbox strategy; run regression.
8. Only after A–D evidence: reconsider Network/Host 95 and Brave activation with ChatGPT.
```

---

## Why Network/Host cannot be 95 yet

Explicit cap:

```text
FIREWALL_NOT_ENFORCED → Network/Host score cannot reach 95
```

Also: cloud perimeter UNKNOWN, worker PARTIAL, transport EXTERNAL_UNVERIFIED, Windows unverified for cross-deploy.

---

## STOP

No Stage 6 auto-start. Remaining blockers are **infrastructure / Michael**, not endless theoretical layers.
