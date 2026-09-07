# RICK ACTION SAFETY — 95 GAPS (Stage 5)

**Date:** 2026-09-07  
**Prior score:** 92  
**Stage 5 code target:** 95+

---

## What blocked 92 → 95 (audited)

| Gap | Prior state | Stage 5 fix | Status |
|-----|-------------|-------------|--------|
| TOCTOU (approval→execute param mutate) | Hash at find only | Rehash before consume + before invoke; `APPROVAL_INVALIDATED` | **FIXED + TESTED** |
| Concurrent single-use reuse | Soft race possible | File lock (`wx`) around approval store consume | **FIXED + TESTED** |
| Approval replay after restart | Consumed status durable | Consumed persists; replay DENY | **VERIFIED** |
| Approval expiration at boundary | Checked on find | Re-checked under lock at consume | **FIXED** |
| Policy version binding | Absent | `policyVersion` on grants (`rick-autonomy-policy-v5`) | **FIXED** |
| Post-condition depth | SKIPPED/basic | `VERIFIED_SUCCESS` vs `EXECUTED_UNVERIFIED` vs `PACKAGE_ONLY` | **FIXED** |
| Fail-closed corrupt policy | Partial | `SECURITY_POLICY_INVALID` denies consequential | **FIXED + TESTED** |
| Cross-process worker authority | Deny helper | Unchanged + capability grants | **HOLDS** |
| Approval endpoint remote auth | Loopback | Still loopback — OK while UI is local-only | **ACCEPTABLE** |
| Cryptographic audit immutability | Not claimed | Still not claimed (honest) | **N/A** |

---

## Caps

If concurrent approval replay were still possible → Action Safety **cannot** reach 95.  
Stage 5 smoke proves max 1 success under dual concurrent execute.

---

## Remaining non-blocking for Action Safety 95

- Remote admin CSRF if Rick UI ever binds non-loopback (currently local-only)  
- Full coding worker using only capability grants (engine not built)  

These do not keep Action Safety below 95 while UI remains loopback and workers cannot call handlers.
