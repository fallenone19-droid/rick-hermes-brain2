# TI-C HUMAN DECISION PACKET — REAL MULTI-TENANT ENFORCEMENT

**Status:** WAITING_HUMAN — decision packet only — **do not implement**  
**Stage:** `rick-tenant-isolation-verification-stage1` (sequence 605)  
**Classification:** SENSITIVE_HUMAN_REQUIRED  
**Prepared:** 2026-09-17 (post PR #99 TI-B PASS)  
**Prerequisite:** TI-A APPROVED · TI-B implementation PASS · `TENANT_ISOLATION_VERIFIED=NO`

```
TI_C_LIVE_ENFORCEMENT = NOT_AUTHORIZED
TI_D_DATA_MIGRATION = NOT_AUTHORIZED
TI_E_CREDENTIAL_CHANGES = NOT_AUTHORIZED
TI_F_PRODUCTION_TENANT_USE = NOT_AUTHORIZED
TENANT_ISOLATION_VERIFIED = NO
BUSINESS_OPERATIONS_GATE = CLOSED
GATE_OPEN_DECISION_C = KEEP_CLOSED
LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
AUTHORITY_EXPANSION = NO
```

Approving this packet later would authorize **design/implementation of live multi-tenant enforcement** only after explicit Michael APPROVE. This file does **not** authorize TI-C.

---

## 1. What TI-B proved (and did not prove)

TI-B proved Rick can **inspect/model/test** tenant isolation with fixtures and report truthful weaknesses.

TI-B did **not** remediating production shared planes into tenant-isolated components.

Fixture PASS remains incapable of setting `TENANT_ISOLATION_VERIFIED=YES`.

---

## 2. Current shared-component picture (post-merge inspection)

| Component | Classification |
|---|---|
| Control Center `app.db` | SHARED_UNSCOPED |
| `.hermes` tree | SHARED_UNSCOPED |
| jobs / task queues | NOT_CONFIGURED |
| worker registries | SHARED_UNSCOPED |
| monitoring history | SHARED_UNSCOPED |
| alert history | NOT_CONFIGURED |
| recovery artifacts | SHARED_UNSCOPED |
| audit logs | SHARED_UNSCOPED |
| caches | NOT_CONFIGURED |
| temp / workdirs | NOT_CONFIGURED |
| memory stores | SHARED_UNSCOPED |
| vector / retrieval stores | NOT_CONFIGURED |
| session state | NOT_CONFIGURED |
| tool registries | SHARED_UNSCOPED |
| credentials / secrets | NOT_CONFIGURED (value-level claims → EXTERNAL_VERIFICATION_REQUIRED) |
| transport metadata | SHARED_UNSCOPED |

**SHARED_UNSCOPED** components block any honest live composite YES.

**NOT_CONFIGURED** / absent paths are not automatic `NOT_APPLICABLE` — missing evidence stays **UNKNOWN** until explicit TI-A rules + human acceptance.

---

## 3. Gaps that would require TI-C (live enforcement)

TI-C would be needed for production multi-tenant **enforcement** changes such as:

- fail-closed tenant context enforcement on live request/job/worker paths (not fixtures)
- tenant-scoped access control on live data / FS / memory / queues / sessions
- denying cross-tenant reads/writes/lists in production code paths
- binding approvals/receipts/tools to live tenant authorization
- Control Center live tenant-scoped views (still no mutation-of-isolation controls without later letters)

TI-C must still keep `TENANT_ISOLATION_VERIFIED=NO` until evidence + human acceptance of composite claim.

---

## 4. What belongs to TI-D instead (data migration)

- partitioning / migrating existing Control Center `app.db` rows
- migrating `.hermes` / memory / audit / recovery artifacts into tenant partitions
- rewriting historical shared records
- any production customer-data migration

Do **not** bury migration inside TI-C.

---

## 5. What belongs to TI-E instead (credential architecture)

- creating tenant credentials
- rotating / moving secrets
- OS secret-store redesign
- broadening or narrowing provider credential scopes
- any secret-value inspection beyond metadata

TI-B already forbids secret-value reads; TI-E is separate authority.

---

## 6. Why TI-F remains separate

TI-F = production tenant / customer **use** after verification.

Even with TI-C enforcement code, production customer onboarding/use is a separate human decision. BOG stays CLOSED; Decision D NOT_AUTHORIZED.

---

## 7. Risk if Rick were falsely treated as multi-tenant today

- Shared Control Center DB / `.hermes` / workers / monitoring / recovery / memory / tools are predominantly **SHARED_UNSCOPED**
- Labels / fixture PASS / worker IDs would create a false isolation story
- Sibling-tenant leakage risk on logs, alerts, recovery targets, caches, and storage
- `DEFAULT_TENANT_NAMESPACE="rick"` must not authorize missing tenant context
- Credential plane lacks proven tenant scoping (EXTERNAL_VERIFICATION_REQUIRED for value-level claims)

**Current truthful claim:** single-operator / not multi-tenant-verified.

---

## Recommended human decisions (do not bundle)

| Decision | Subject | Status |
|---|---|---|
| TI-A | Design | APPROVED |
| TI-B | Verification tooling | APPROVED / PASS |
| **TI-C** | Live multi-tenant enforcement | **WAITING_HUMAN** (this packet) |
| TI-D | Data migration | NOT_AUTHORIZED |
| TI-E | Credential architecture | NOT_AUTHORIZED |
| TI-F | Production tenant use | NOT_AUTHORIZED |

---

## Exact next action for Michael

1. **APPROVE** TI-C (authorize a later implementation packet / work), or  
2. **REVISE** this decision packet, or  
3. **DEFER** TI-C  

Rick must **not** implement TI-C until separate explicit APPROVE.
