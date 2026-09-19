# TI-D6C HUMAN DECISION PACKET — HERMES REPARTITION ONLY

**Status:** PARKED_HUMAN (awaiting named Michael decision)  
**Stage:** `rick-tenant-isolation-verification-stage1` (sequence 605)  
**Classification:** SENSITIVE_HUMAN_REQUIRED  
**Prepared:** 2026-09-18 (post TI-D6B PASS / PR #158 merge + live schema)  
**Clarity refresh:** 2026-09-18 Night Shift NS-P46 (read-only packet completeness; **no D6C authorization**)  
**Tip refresh:** 2026-09-19 Night Shift NS-P72 (read-only; tip `7004d84…` / PR #214; **no D6C authorization**)  
**Prerequisite:** TI-A APPROVED · TI-B PASS · TI-C1 PASS · TI-C2A PASS · TI-C2B = `DEFERRED_BLOCKED_BY_TI_D` · TI-D1–D5 PASS · TI-D6A PASS · **TI-D6B PASS** · `TENANT_ISOLATION_VERIFIED=NO`

```
TI_D1_STATUS                       = PASS
TI_D2_STATUS                       = PASS
TI_D3_STATUS                       = PASS
TI_D4_STATUS                       = PASS
TI_D5_STATUS                       = PASS
TI_D6A_STATUS                      = PASS
TI_D6B_STATUS                      = PASS
TI_D6B_CLOSEOUT_STATUS             = PASS
TI_D6B_COMPLETION_FINGERPRINT      = fp-pr-158
TI_D6B_AUTHORIZATION               = APPROVED_SCHEMA_MIGRATION_ONLY
TI_D6C_STATUS                      = NOT_AUTHORIZED
TI_D6D_STATUS                      = NOT_AUTHORIZED
TI_D6E_STATUS                      = NOT_AUTHORIZED
TI_D6_MIGRATION_EXECUTION          = NOT_AUTHORIZED
TI_C2B_DURABLE_PROPAGATION         = DEFERRED_BLOCKED_BY_TI_D
TENANT_ISOLATION_VERIFIED          = NO
BUSINESS_OPERATIONS_GATE           = CLOSED
GATE_OPEN_DECISION_C               = KEEP_CLOSED
LIVE_AUTHORITY_DECISION_D          = NOT_AUTHORIZED
AUTHORITY_EXPANSION                = NO
REAL_HERMES_REPARTITION            = would become YES only under authorized D6C
REAL_LEDGER_MIGRATION              = NO (D6D)
REAL_HISTORICAL_BACKFILL           = NO (D6E)
STAGE_605_STATUS                   = PARKED_HUMAN
HUMAN_ATTENTION_REQUIRED           = YES
AUTO_MERGE                         = false
```

---

## 0. Purpose (authorization packet ONLY)

TI-D6C would repartition Hermes durable memory / identity surfaces onto the tenant model designed in TI-D3. It does **not** migrate ledger keys (D6D) or bind historical ownership (D6E).

```
THIS PACKET = REVIEW / AUTHORIZATION ONLY
TI_D6C_STATUS = NOT_AUTHORIZED (until named APPROVE_TI_D6C_*)
REAL_HERMES_REPARTITION = would become YES only under authorized D6C
TI_D6D / TI_D6E = SEPARATE (not authorized by D6C)
```

**Do not treat this packet as permission to execute.**  
Approving D6B did **not** authorize D6C.

---

## 1. Exact live surfaces (candidate inventory)

| Path | Role |
|---|---|
| `.hermes/memory/**/*.json` | Hermes memory JSON |
| `.hermes/memory/**/*.jsonl` | Hermes memory JSONL |
| Other Hermes partition roots named in TI-D3 design | Per D3 design packet |

Control Center `app.db` is **out of scope** for D6C (already migrated under D6B).

### Prerequisite evidence (read-only links)

| Artifact | Path |
|---|---|
| TI-D3 approved design | `rick/reviews/rick-tenant-isolation-verification-stage1/TI_D3_APPROVED.md` |
| TI-D3 closeout | `rick/reviews/rick-tenant-isolation-verification-stage1/TI_D3_CLOSEOUT.md` |
| TI-D6A backup/verify pattern | `rick/reviews/rick-tenant-isolation-verification-stage1/TI_D6A_APPROVED.md` |
| TI-D6A closeout | `rick/reviews/rick-tenant-isolation-verification-stage1/TI_D6A_CLOSEOUT.md` |
| TI-D6B completion fingerprint | `fp-pr-158` in `src/lib/rick-night-shift/completed-fingerprints.ts` |

---

## 2. What D6C would do (if later APPROVED)

- Repartition Hermes stores per TI-D3 design
- Preserve LEGACY_UNBOUND / null semantics until D6E
- Require fresh D6A-style backup/verify of Hermes surfaces before mutation
- Quiesce writers; WAL/consistency checks where applicable

---

## 3. Forbidden under D6C

```
tenant_id="rick" silent inference
historical tenant bind (D6E)
ledger / processedKeys / recovery migration (D6D)
re-opening C2B
BOG open / Decision D
TENANT_ISOLATION_VERIFIED=YES
authority/security policy rewrite
```

---

## 4. Preconditions before any future D6C implementation

1. Named `APPROVE_TI_D6C_*` from Michael  
2. Fresh backup/verify of Hermes surfaces (D6A-style)  
3. Writers quiesced; no uncertain WAL/state  
4. Live OpenAI exact-hash APPROVE on the D6C implementation PR  
5. STOP BEFORE MERGE until human merge of that PR  

---

## 5. Explicit non-authorization (this packet)

```
TI_D6C implementation            = NOT AUTHORIZED by this packet alone
TI_D6D ledger/recovery           = NOT_AUTHORIZED
TI_D6E historical bind           = NOT_AUTHORIZED
TI_C2B reopen                    = DEFERRED_BLOCKED_BY_TI_D
TI_C3 / C4 / C5                  = NOT_AUTHORIZED
TI_E / TI_F                      = NOT_AUTHORIZED
BOG OPEN                         = KEEP_CLOSED
Decision D                       = NOT_AUTHORIZED
TENANT_ISOLATION_VERIFIED=YES    = FORBIDDEN
```

---

## 6. Decision options for Michael

| Option | Effect |
|---|---|
| `APPROVE_TI_D6C_HERMES_REPARTITION_ONLY` | Authorize D6C implementation PR (Hermes repartition only) |
| `DEFER_TI_D6C` | Keep NOT_AUTHORIZED; remain PARKED_HUMAN |
| `REJECT_TI_D6C` | Record rejection; do not implement |

---

## 7. Prepared test plan (NOT authorized to run live)

Read-only / dry-run only until `APPROVE_TI_D6C_*`:

1. Inventory Hermes memory paths vs TI-D3 design roots  
2. Prove backup/verify checksums for each surface (D6A pattern)  
3. Fixture: empty / LEGACY_UNBOUND / mixed tenant_id samples  
4. Dry-run repartition into temp directory — assert no source mutation  
5. Exact-hash OpenAI review on implementation PR before any merge  

---

## 8. Prepared rollback plan (NOT authorized to execute)

1. Keep pre-D6C D6A-style backup untouched until post-D6C verify PASS  
2. On failure: restore from backup; leave `TI_D6C_STATUS=NOT_AUTHORIZED` until re-reviewed  
3. Never claim `TENANT_ISOLATION_VERIFIED=YES` from a failed or partial D6C  
4. Record RECONCILE_REQUIRED if external effect is unknown  

---

## 9. Risk analysis (read-only)

| Risk | Why it matters | Mitigation (if later authorized) |
|---|---|---|
| Wrong partition root | Silent data loss / duplicate identity | TI-D3 path inventory + dry-run |
| Writer concurrent mutation | Corrupt mid-repartition | Quiesce + WAL check |
| Inferring `tenant_id="rick"` | Authority / isolation violation | Forbidden; LEGACY_UNBOUND until D6E |
| Scope creep into D6D/D6E | Ledger/history mutation | Hard walls in this packet |
| Treating packet as execute grant | Unauthorized live change | Status remains NOT_AUTHORIZED |

---

## Exact next action

Await Michael’s named decision.  
Do **not** implement TI-D6C until `APPROVE_TI_D6C_*`.  
Do **not** open BOG or set `TENANT_ISOLATION_VERIFIED=YES`.
