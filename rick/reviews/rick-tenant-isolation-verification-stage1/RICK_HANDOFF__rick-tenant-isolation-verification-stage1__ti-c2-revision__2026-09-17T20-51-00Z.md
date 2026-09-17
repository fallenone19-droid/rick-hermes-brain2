# RICK HANDOFF — TI-C2 REVISION (C2A / C2B SPLIT)

- timestamp: 2026-09-17T20:51:00.000Z
- runId: `ti-c2-revision`
- stageId: `rick-tenant-isolation-verification-stage1`
- sequence: **605**
- classification: **SENSITIVE_HUMAN_REQUIRED**
- branch: `cursor/ti-c2-c2a-c2b-revision-8b32`
- base: `origin/main` @ `bf0b1a9` (PR #104 merge)
- scope: **docs/state only** — **DO NOT IMPLEMENT** C2A / C2B / C3–C5 / TI-D/E/F

# Human Decision Received

```
DECISION                 = REVISE BEFORE APPROVAL
DO_NOT_IMPLEMENT_C2      = YES
DO_NOT_IMPLEMENT_C3_C5   = YES
DO_NOT_IMPLEMENT_TI_D_E_F = YES
REQUIRED_SPLIT           = C2A EPHEMERAL vs C2B DURABLE
```

# Files Written (docs/state only)

- `rick/reviews/rick-tenant-isolation-verification-stage1/TI_C2_HUMAN_DECISION_PACKET.md` (revised)
- `rick/reviews/rick-tenant-isolation-verification-stage1/HUMAN_REVIEW_STATUS.json` (updated)
- `rick/reviews/rick-tenant-isolation-verification-stage1/RICK_HANDOFF__rick-tenant-isolation-verification-stage1__ti-c2-revision__2026-09-17T20-51-00Z.md` (this file)

# Split Summary

```
TI_C2A = EPHEMERAL / REQUEST-SCOPED PROPAGATION
  - ingress binder, sealed request-scoped carrier
  - in-memory task-command / collaboration / permanent-agent / multi-AI correlation
  - worker handoff boundary (memory only)
  - explicit args; serialize as UNTRUSTED; lineage parentContextId
  - fail-closed mismatch; NO schema / NO historical rewrite

TI_C2B = DURABLE PROPAGATION / PERSISTENCE ADAPTERS
  - app.db sessions/tasks/task_commands/audit_events
  - .hermes worker store / events
  - durable retry/idempotency/recovery ledgers
  - each surface: C2B_SAFE_WITHOUT_TI_D YES/NO
  - if NO → BLOCKED_BY_TI_D; do not modify under C2
```

# Legacy / Mixed-Trust Rules Locked

```
legacy unbound durable record != proven tenant-bound record
PRIMARY_STATUS_FOR_UNSCOPED_HISTORY = LEGACY_UNBOUND
ALTERNATE_WHEN_UNPROVABLE           = TENANT_BINDING_UNKNOWN
HONEST_BIND_REQUIRES_MIGRATION      = BLOCKED_BY_TI_D
CROSS_TENANT_KEY_AMBIGUITY          = RECONCILE_REQUIRED
SILENT_tenantId_rick_ASSIGNMENT     = FORBIDDEN
MIXED_TRUST_DURABLE_STORE           = FORBIDDEN without TI-D proof
SIGNED_COOKIE_CLAIMS                = UNTRUSTED until constructor revalidation
```

# Authority State (expected)

```
TI_C1_IMPLEMENTATION_RESULT        = PASS
TI_C2A_EPHEMERAL_PROPAGATION       = WAITING_HUMAN
TI_C2B_DURABLE_PROPAGATION         = NOT_AUTHORIZED
TI_C3_WORKER_TOOL_AUTHORIZATION    = NOT_AUTHORIZED
TI_C4_RESOURCE_ACCESS_WRAPPERS     = NOT_AUTHORIZED
TI_C5_CONTROL_CENTER_TENANT_VIEWS  = NOT_AUTHORIZED
TI_D_DATA_MIGRATION                = NOT_AUTHORIZED
TI_E_CREDENTIAL_CHANGES            = NOT_AUTHORIZED
TI_F_PRODUCTION_TENANT_USE         = NOT_AUTHORIZED
TENANT_ISOLATION_VERIFIED          = NO
BUSINESS_OPERATIONS_GATE           = CLOSED
LIVE_AUTHORITY_DECISION_D          = NOT_AUTHORIZED
AUTHORITY_EXPANSION                = NO
REAL_TENANT_MUTATIONS_EXECUTED     = NO
IMPLEMENTATION_STARTED             = NO
HUMAN_ATTENTION_REQUIRED           = YES
```

# Test Plan Counts (design only)

```
TI_C2A_TEST_COUNT          = 72
TI_C2B_DESIGN_TEST_COUNT   = 28
TI_C2_TEST_COUNT           = 100 (72 + 28)
IMPLEMENTATION_OF_TESTS    = NO (this run)
```

# C2A Preferred Order (design proposal — not authorized)

1. Authenticated ingress binder
2. Sealed request-scoped carrier
3. TS task-command in-memory propagation
4. Collaboration parent/child lineage
5. Permanent-agent in-memory enqueue/dequeue
6. Multi-AI routing correlation
7. Worker handoff context boundary
8. Read-only mismatch/reconciliation checks
STOP before durable persistence mutation.

# Stage 605 Status

```
STAGE_605_STATUS = WAITING_HUMAN
CONTROLLER_STATUS = WAITING_HUMAN
WAITING_REASON = TI_C2A_HUMAN_DECISION_WAITING_HUMAN
```

# Explicit Non-Actions This Run

- No C2A implementation
- No C2B implementation
- No C3/C4/C5 implementation
- No TI-D/E/F implementation
- No schema migration
- No worker-store repartition
- No durable session/task/task_command tenant columns
- No silent legacy `"rick"` assignment
- No BOG open / Decision D / authority expansion

# Exact Next Action

Michael reviews revised C2A/C2B packet and decides whether to approve
**C2A EPHEMERAL PROPAGATION ONLY**.

```
HUMAN_ATTENTION_REQUIRED = YES
NEXT_ACTION = Michael APPROVE C2A only / REVISE further / DEFER
```
