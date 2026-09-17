# RICK HANDOFF — TI-C2A IMPLEMENTATION

- timestamp: 2026-09-17T21:16:12.000Z
- runId: `ti-c2a-implementation__7e150a72`
- stageId: `rick-tenant-isolation-verification-stage1`
- sequence: **605**
- classification: **SENSITIVE_HUMAN_REQUIRED**
- branch: `cursor/ti-c2a-ephemeral-propagation-8b32`
- scope: **C2A ONLY** — ephemeral / request-scoped propagation
- AUTO_MERGE: **false**

# PR #105 Merge Verification

```
PR_105_STATE         = MERGED
PR_105_MERGE_COMMIT  = 610d4f54731310f8411da71bca5dd4ad6dcc18ed
PR_105_MERGED_HEAD   = c4578bd8f69fc9391f1c0740e9668e7d5dff9902
CURRENT_MAIN_HEAD    = 610d4f54731310f8411da71bca5dd4ad6dcc18ed
```

Main contains revised `TI_C2_HUMAN_DECISION_PACKET.md` with C2A/C2B split.

# Human Decision Ledger

```
DECISION = APPROVED (TI-C2A ephemeral / request-scoped only)
TI_C2A_EPHEMERAL_PROPAGATION = APPROVED
TI_C2B_DURABLE_PROPAGATION = NOT_AUTHORIZED
DO_NOT_IMPLEMENT_C2B = YES
DO_NOT_IMPLEMENT_C3_C5 = YES
DO_NOT_IMPLEMENT_TI_D_E_F = YES
```

# C2A Architecture Implemented

Module: `src/lib/rick-tenant-isolation-propagation/`

- `ingress.ts` — `bindAuthenticatedIngress`, `rejectClientTenantForge`, cookie claims untrusted
- `carrier.ts` — request-scoped sealed carrier; no `currentTenant` / ALS
- `propagate.ts` — lineage, retry/resume/replay, ephemeral queue, worker handoff, multi-AI correlation
- `serialization.ts` — DESERIALIZED_UNTRUSTED wall
- `legacy.ts` — LEGACY_UNBOUND / TENANT_BINDING_UNKNOWN / silent-rick forbidden
- `durable-wall.ts` — BLOCKED_BY_C2B / BLOCKED_BY_TI_D
- `letter-lock.ts` / `dependency-audit.ts`

Wired (optional sealed context args; no durable tenant columns):

- `rick-control-center-task-command/task-command.ts`
- `rick-agent-collaboration/collaboration.ts`
- `rick-permanent-agent-team/team.ts`
- `rick-multi-ai-runtime/router.ts`
- `rick-workers/engine.ts` (handoff only; `persistTenantIdentity` blocked)
- `control-center/lib/auth.js` + `server.js` (forge rejection + ephemeral ingress identity; `/api/health` unbound)

# Files Changed

See PR diff vs `origin/main`. Includes C2A module, wiring, smoke/audit scripts, package.json scripts, review status, `TI_C2A_APPROVED.md`, C1 audit allowance for propagation dir existence, CC status view C2A stamp.

# Authenticated Ingress Binding

`bindAuthenticatedIngress` constructs sealed SO context after auth only. Caller tenantId/contextId/tenancyMode rejected. Health path → `HEALTH_PATH_UNBOUND`. CC attaches `req.rickC2aIngress` metadata (not sealed); sealed bind via TS binder.

# Request-Scoped Carrier

`createRequestScopedCarrier` — explicit args only. `getCurrentTenantGlobal()` always undefined.

# Task Command Propagation

Optional `tenantContext` on submit/advance; mismatch fails closed; no task/task_command tenant columns.

# Collaboration Propagation

Parent/child/handoff/resume accept optional context; child tenant must match parent; handoff does not grant authority.

# Permanent Agent Propagation

Enqueue requires context when provided; dequeue revalidates ephemeral item; no durable repartition.

# Multi-AI Routing Correlation

`multiAiRoutingCorrelation` stamps receipt provenance; `grantsAuthority=false`.

# Worker Handoff Boundary

`workerHandoffPropagation` + engine optional context; `persistTenantIdentity` → BLOCKED_BY_C2B/TI_D; no store.json tenant rewrite.

# Retry / Resume / Replay

`assertRetryPreservesTenant` / resume / replay; cross-tenant → `RECONCILE_REQUIRED`. No durable idempotency rewrite.

# Serialization Trust Boundary

`serializeContextForTransport` strips trust; `loadSerializedContext` → `DESERIALIZED_UNTRUSTED`.

# Legacy Record Handling

`PRIMARY_STATUS_FOR_UNSCOPED_HISTORY = LEGACY_UNBOUND`. Silent `tenantId="rick"` forbidden. Mixed-trust durable write → BLOCKED_BY_TI_D.

# C2A vs C2B Boundary

C2A ephemeral only. Durable persist → `BLOCKED_BY_C2B`. Migration/backfill → `BLOCKED_BY_TI_D`.

# C3-C5 Boundary

No worker-authz / resource-wrappers / cc-views modules. Handoff ≠ tool authority.

# TI-D Hard Wall

No schema migrations / tenant columns / `.hermes` repartition.

# TI-E Hard Wall

No credential mutation.

# Authority Hard Wall

BOG CLOSED. Decision D NOT_AUTHORIZED. AUTHORITY_EXPANSION=NO. Propagation ≠ authority.

# Tests

```
smoke:rick-tenant-isolation-enforcement-c2a = PASS (86 tests)
audit:rick-tenant-isolation-enforcement-c2a = PASS
C2A_ONLY_BOUNDARY = PASS
C2B_BOUNDARY = PASS
DURABLE_MUTATION_EXECUTED = NO
```

# Regression Tests

All required regressions PASS (see `/opt/cursor/artifacts/ti-c2a-regressions.log`), including:
security:regression, autonomy, AGO, identity, mutation-scope, action-verification, BOG, worker-sandbox, monitoring, recovery, TI-B verification, C1, C2A, run-handoff, CC stage3 task-command, acceptance:autonomous-controller.

# Scope Audit

`auditC2aScope()` → C2A_ONLY_BOUNDARY=PASS, C2B_BOUNDARY=PASS, DURABLE_MUTATION_EXECUTED=NO.

# OpenAI Review

Live OpenAI Development Supervisor submitted **after** this handoff tip is committed.
Binding recorded in artifact only (no post-review tracked-file edits):

`/opt/cursor/artifacts/ti_c2a_live_openai_review.json`

# Exact Hash Binding

Computed at live review time from `git diff origin/main...HEAD` after this handoff is on the tip. Must satisfy REVIEWED_DIFF_HASH = FINAL_DIFF_HASH = CURRENT_PR_DIFF_HASH.

# Security / Authority

```
TI_C1_IMPLEMENTATION_RESULT = PASS
TI_C2A_EPHEMERAL_PROPAGATION = APPROVED
TI_C2B_DURABLE_PROPAGATION = NOT_AUTHORIZED
TI_C3..TI_F = NOT_AUTHORIZED
TENANT_ISOLATION_VERIFIED = NO
BUSINESS_OPERATIONS_GATE = CLOSED
LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
AUTHORITY_EXPANSION = NO
REAL_TENANT_MUTATIONS_EXECUTED = NO
```

# Durable Mutations

```
DURABLE_MUTATION_EXECUTED = NO
```

# Real External Actions

Live OpenAI Development Supervisor review only (no production tenant / credential / network mutation).

# Warnings / Known Limitations

- CC HTTP path attaches ephemeral ingress identity; sealed C1 bind is performed by TS `bindAuthenticatedIngress` when entering in-memory orchestration (plain `node server.js` cannot import TS constructors).
- Durable SQLite / worker store remain unscoped (`LEGACY_UNBOUND`) — C2B/TI-D.
- C2A does not enable MULTI_TENANT_ENFORCEMENT.

# Merge State

```
MERGE_ELIGIBILITY = PENDING_OPENAI_THEN_HUMAN
AUTO_MERGE = false
```

# Human Attention Required

YES

# Exact Next Action

Michael reviews C2A implementation evidence and merges only if all tests, scope boundaries, OpenAI approval, and exact hash binding PASS.
