# RICK SECURITY — 95 GAP ANALYSIS

**Date:** 2026-09-07  
**Current scores:** Network/Host **89** · Action safety **92**  
**Target:** 95+ both

---

## How to read

| Column | Meaning |
|--------|---------|
| Current control | What exists now |
| Current state | IMPLEMENTED / TESTED / ENFORCED / VERIFIED / SIMULATED / EXTERNAL_OPS_REQUIRED |
| Needed for 95 | Evidence bar |
| Can be fixed in repo? | Code-only |
| Requires Michael? | Human decision/ops |
| Requires cloud provider? | AWS/GCP/Azure/hosting console |
| Requires production host? | Michael Windows/Ubuntu (not Cursor ephemeral pod) |

---

## Gaps blocking Network / Host 95

| Current control | Current state | Needed for 95 | Repo? | Michael? | Cloud provider? | Prod host? |
|-----------------|---------------|---------------|------:|---------:|----------------:|-----------:|
| Host firewall | FIREWALL_NOT_ENFORCED / INSTALLATION_REQUIRED | REAL_ENFORCED + OS verify + rollback verify | Partial (path exists) | YES approve apply | No | **YES** |
| Cloud SG/NSG/VPC | UNKNOWN attestation | VERIFIED publicPorts=[] for 3847/11434 | Record only | YES attest | **YES** | YES |
| Two-layer perimeter | App policy only effective here | Cloud + host + app | No | YES | YES | YES |
| Worker isolation | PARTIAL_ISOLATION | STRONG (Docker/bwrap/Windows Sandbox) tested | Partial | YES choose runtime | No | YES |
| Cloud↔Local transport | EXTERNAL_SYNC_SECURITY_DEPENDENCY | TLS + auth’d sync or private VPN verified | Docs/design | YES configure sync/VPN | Maybe | YES |
| Reverse proxy HTTPS entry | Not deployed | Authenticated HTTPS if remote UI needed | Possible | YES | Maybe | YES |
| Dedicated `rick` user | Documented | Applied + verified | Partial | YES | No | YES |
| External alerting | Local queue only | At least one real sink (email/push) tested | Adapter ready | YES credentials | Maybe | No |
| Prod backup restore | Isolated drill only | Restore of real non-secret state on prod host | Drill yes | YES | No | YES |
| Windows Defender REAL_ENFORCED | Plans only | Applied+verified on Local Rick | Plans yes | YES | No | **YES (Windows)** |

---

## Gaps blocking Action Safety 95

| Current control | Current state | Needed for 95 | Repo? | Michael? | Cloud provider? | Prod host? |
|-----------------|---------------|---------------|------:|---------:|----------------:|-----------:|
| Autonomy gate | ENFORCED in main process | Same + all workers always mediated | Mostly done | Review | No | No |
| Capability grants | IMPLEMENTED | Used by all future workers in prod | Extend when workers ship | Review | No | No |
| Approval endpoint auth | Loopback-oriented | Remote admin requires strong auth/CSRF | Possible | YES | No | If remote |
| Audit immutability | Durable JSON, not tamper-proof | Detect corruption OK; crypto ledger optional | Optional | Decide | No | No |
| Security policy mutation | Gated ACCOUNT_CHANGE | No silent model path (holds) | Done | Ongoing | No | No |
| Post-condition depth | Good for tools | Deeper verify for firewall REAL apply on prod | Partial | YES | No | YES |
| Cross-process authority | Worker deny + grants | Full coding worker using only grants | When coding engine built | YES | No | YES |

---

## What Stage 4 already closed (toward 95)

- Worker sandbox with **tested** network DENY / secret exclusion / timeout / path block  
- Alert visibility + dedupe  
- Backup restore **drill**  
- Pen-test suite + `security:regression`  
- Vault≠authorization + node spoof denial  
- Honest firewall capability labeling (no fake REAL_ENFORCED)  
- Provider gate requires regression + sandbox + healthy firewall for live path  

---

## Brave activation gate (still NO)

Blocked by **all** of:

1. FIREWALL_NOT_ENFORCED  
2. Cloud perimeter UNKNOWN  
3. STOP policy (Stage 4 must not activate)  
4. Even if healthy: `NOT_IMPLEMENTED_ACTIVATION` until Michael + ChatGPT explicit go  

Fake key must never bypass this.

---

## Recommended sequence to reach 95 (ops order)

1. Michael verifies cloud SG: no public 3847/11434 → `recordManualCloudAttestation`  
2. On durable Ubuntu or Windows host: install/enable native firewall → approve → apply → verify → rollback test → `REAL_ENFORCED`  
3. Deploy worker runtime with STRONG isolation (Docker or Windows Sandbox)  
4. Confirm Obsidian Sync / VPN trust model in writing  
5. Wire one real alert sink  
6. Run `security:regression` on that host green  
7. Re-score with evidence — only then consider 95  

---

## Non-goals (still STOP)

Brave live key · Etsy/YouTube/KDP APIs · payments · scheduler · autonomy level increase · auto-spend · auto-publish
