# Run Identity

- timestamp: 2026-09-17T19:36:12.000Z
- runId: `ti-c1-authorization`
- stageId: `rick-tenant-isolation-verification-stage1`
- sequence: **605**
- classification: **SENSITIVE_HUMAN_REQUIRED**
- branch: `cursor/ti-c1-authorization-packet-8b32`
- base: `origin/main` @ `d8aebdb078d8063041358b4519520b07ab2459a6`
- TI-C1 implementation: **NO**
- C2–C5 / TI-D/E/F implementation: **NO**

# PR #101 Merge Verification

```
PR_101_STATE         = MERGED
PR_101_MERGE_COMMIT  = d8aebdb078d8063041358b4519520b07ab2459a6
PR_101_MERGED_HEAD   = b9797515fd33 (pre-merge tip of cursor/ti-c-authorization-revision-8b32)
CURRENT_MAIN_HEAD    = d8aebdb078d8063041358b4519520b07ab2459a6
```

Provider: Origin PR #101 — `docs(tenant): revise TI-C implementation authorization packet (C1–C5)` — state **merged**.

Confirmed on `CURRENT_MAIN`:

- `rick/reviews/rick-tenant-isolation-verification-stage1/TI_C_IMPLEMENTATION_AUTHORIZATION_PACKET.md` present
- Records `TI_C_LIVE_ENFORCEMENT = WAITING_HUMAN`
- C1–C5 remain individually gated

# Current Durable State

```
TI_A_DESIGN = APPROVED
TI_B_VERIFICATION_TOOLING = APPROVED
TI_B_IMPLEMENTATION_RESULT = PASS
TI_C_LIVE_ENFORCEMENT = WAITING_HUMAN
TI_C1_CONTEXT_FRAMEWORK = WAITING_HUMAN
TI_C2_PROPAGATION = NOT_AUTHORIZED
TI_C3_WORKER_TOOL_AUTHORIZATION = NOT_AUTHORIZED
TI_C4_RESOURCE_ACCESS_WRAPPERS = NOT_AUTHORIZED
TI_C5_CONTROL_CENTER_TENANT_VIEWS = NOT_AUTHORIZED
TI_D_DATA_MIGRATION = NOT_AUTHORIZED
TI_E_CREDENTIAL_CHANGES = NOT_AUTHORIZED
TI_F_PRODUCTION_TENANT_USE = NOT_AUTHORIZED
TENANT_ISOLATION_VERIFIED = NO
IMPLEMENTATION_STARTED = NO
REAL_TENANT_MUTATIONS_EXECUTED = NO
BUSINESS_OPERATIONS_GATE = CLOSED
GATE_OPEN_DECISION_C = KEEP_CLOSED
LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
AUTHORITY_EXPANSION = NO
STAGE_605_STATUS = WAITING_HUMAN
```

# C1 Purpose

Establish the canonical tenant security-context framework and validation primitives used by later C2–C5. Not broad live enforcement.

Defines: tenancy mode · canonical immutable context · trusted constructors · fail-closed validation · mismatch detection · authority-context binding · SINGLE_OPERATOR compatibility · denial/error model · evidence/receipts · read-only hooks · reusable guards (defined, not broadly wired).

# C1 Allowed Scope

New bounded module under `src/lib/rick-tenant-isolation-enforcement/` (types, mode, trusted construction, validation, mismatch, provenance, guards, receipts, read-only facade, dependency-graph tests) + deterministic module tests + minimal self-proof only. May consume TI-B read-only. Does **not** change broad production runtime behavior.

# C1 Forbidden Scope

No broad wiring into queues/jobs/workers/tools/CRUD/FS/memory/CC tenant views (C2–C5). No schema/migration/customer data (TI-D). No credentials/vaults/secret inspection (TI-E). No production tenants (TI-F). No BOG / Decision D / standing authority / merge policy changes. No `TENANT_ISOLATION_VERIFIED=YES`. No default enable of `MULTI_TENANT_ENFORCEMENT`.

# Tenancy Mode Model

```
SINGLE_OPERATOR (default)
MULTI_TENANT_ENFORCEMENT
```

Never self-enable; caller cannot enable; config string alone ≠ MT authority; no casual public toggle; trusted internal authority boundary only; unknown mode fails closed; do not change current production/customer behavior under C1.

# Legacy Namespace Rule

`DEFAULT_TENANT_NAMESPACE = "rick"` — legacy SINGLE_OPERATOR only. Never MT fallback. Missing/unknown/ambiguous tenant in MT → fail closed. Caller supplying `"rick"` does not gain MT authority. Legacy context only via trusted internal constructor.

# Canonical Tenant Security Context

Immutable structure: tenancyMode, tenantId, principalId, userId, organizationId?, sessionId?, taskId?, runId?, workerId?, resourceId?, authorityContext, issuedAt, provenance, contextId (+ optional parentContextId / requestId / correlationId if bounded).

Layers distinct: AUTHENTICATED_IDENTITY · TENANT_AUTHORIZATION · ACTION_AUTHORITY — not interchangeable.

# Trusted Context Construction

`createSingleOperatorContext(...)` / `createTenantContext(...)` (or equivalent). No arbitrary cast; runtime validation; provenance recorded; caller data not auto-trusted; creation grants neither action authority nor BOG open nor Decision D.

# Context Immutability

Protect tenantId, tenancyMode, principalId, authorityContext, resource binding, provenance. No currentTenant global / mutable singleton / ambient process-global. Changes require NEW validated context with explicit prior relationship. No in-place switch.

# Context Mismatch Model

```
TENANT_CONTEXT_MISSING
TENANT_CONTEXT_UNKNOWN
TENANT_CONTEXT_AMBIGUOUS
TENANT_CONTEXT_MISMATCH
TENANCY_MODE_INVALID
PRINCIPAL_TENANT_MISMATCH
AUTHORITY_TENANT_MISMATCH
RESOURCE_TENANT_MISMATCH
CONTEXT_PROVENANCE_INVALID
CONTEXT_STALE
RECONCILE_REQUIRED
```

Never fall back to shared access or `"rick"` in MT mode.

# C1 vs C2-C5 Boundary

C1 may define `requireTenantContext` / `assertTenantMatch` / `assertResourceTenant` / `assertAuthorityTenant` / `validateTenantContext`. Must not broadly wire into task queues, job propagation, worker spawn, child workers, all tool calls, all data CRUD, filesystem, memory retrieval, or Control Center tenant views.

# TI-D Hard Wall

No production schema/column migration, historical rewrite, `.hermes` repartition, memory/log/recovery migration, customer data touch → `BLOCKED_BY_TI_D`.

# TI-E Hard Wall

No credential create/rotate, secret storage change, per-tenant vaults, secret value inspection, provider scope change → `BLOCKED_BY_TI_E`.

# Authority Hard Wall

No mutate BUSINESS_OPERATIONS_GATE, GATE_OPEN_DECISION_C, LIVE_AUTHORITY_DECISION_D, standing authority, auto-approval policy, merge policy, security authority semantics. Context ≠ authority.

# Dependency Graph Boundary

C1 module must not depend on DB migration writers, tenant provisioning, credential mutation, firewall/network mutation, BOG/Decision D mutation, standing authority, customer onboarding, money/spend, publishing, destructive recovery. Require import-graph tests (TI-B pattern).

# Proposed Files

```
src/lib/rick-tenant-isolation-enforcement/
  types.ts
  tenancy-mode.ts
  tenant-context.ts
  trusted-context.ts
  validation.ts
  mismatch.ts
  provenance.ts
  guards.ts
  receipts.ts
  read-only-facade.ts
  dependency-graph.ts
  index.ts
scripts/rick-tenant-isolation-enforcement-c1-smoke.ts
```

**Not created this run.** Out of C1: CC tasks/server binders, workers, collaboration, autonomy/AGO/mutation-scope/action-verification, memory curator (C2–C5).

# Acceptance Test Plan

`TI_C1_TEST_COUNT = 75` deterministic design tests (see packet §16): mode, trusted construction, immutability, authority layering, mismatch/deny, guards, receipts, fixtures, hard walls, letter locks, dependency-graph.

# Future OpenAI Review Requirement

LIVE OpenAI Development Supervisor · APPROVE · nonempty review id/model · exact diff-hash bind · HASH_MATCH=PASS · REVIEW_INVALIDATED=NO · no source changes after APPROVE.

# Merge Policy

```
CLASSIFICATION = SENSITIVE_HUMAN_REQUIRED
AUTO_MERGE = false
HUMAN MERGE only
```

# Security / Authority

```
BUSINESS_OPERATIONS_GATE = CLOSED
GATE_OPEN_DECISION_C = KEEP_CLOSED
LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
AUTHORITY_EXPANSION = NO
TENANT_ISOLATION_VERIFIED = NO
```

# Real External Actions

```
NONE
No production tenants
No migration
No credentials
No network/security infra mutation
No BOG / Decision D
```

# Implementation Status

```
IMPLEMENTATION_STARTED = NO
REAL_TENANT_MUTATIONS_EXECUTED = NO
TI_C1_PACKET_STATUS = READY_FOR_HUMAN_REVIEW
```

Docs-only this run:

- `TI_C1_IMPLEMENTATION_AUTHORIZATION_PACKET.md`
- this immutable handoff
- `HUMAN_REVIEW_STATUS.json` update

# Human Attention Required

```
HUMAN_ATTENTION_REQUIRED = YES
```

# Exact Next Action

Michael reviews TI-C1 implementation authorization packet and decides APPROVE / REVISE / DEFER.
