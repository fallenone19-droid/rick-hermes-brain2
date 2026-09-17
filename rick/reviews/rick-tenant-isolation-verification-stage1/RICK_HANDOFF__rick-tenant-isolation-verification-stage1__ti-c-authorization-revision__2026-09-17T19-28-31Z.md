# Run Identity

- timestamp: 2026-09-17T19:28:31.000Z
- runId: `ti-c-authorization-revision`
- stageId: `rick-tenant-isolation-verification-stage1`
- sequence: **605**
- classification: **SENSITIVE_HUMAN_REQUIRED**
- branch: `cursor/ti-c-authorization-revision-8b32`
- base: `origin/main` @ `489dad112a3148eee8d7f24159b1a177588d38e2`
- TI-C implementation: **NO**

# TI-C Revision Decision

```
DECISION = REVISE BEFORE APPROVAL
```

Michael accepts TI-C direction in principle. Current decision packet was too broad to authorize implementation. This run prepares a revised **TI-C IMPLEMENTATION AUTHORIZATION PACKET ONLY**.

# Current Durable State

```
TI_A_DESIGN = APPROVED
TI_B_VERIFICATION_TOOLING = APPROVED
TI_B_IMPLEMENTATION_RESULT = PASS
TI_C_LIVE_ENFORCEMENT = WAITING_HUMAN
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

# C1-C5 Sub-Boundaries

| ID | Scope |
|---|---|
| C1 | Tenant-context enforcement framework |
| C2 | Request/job/task/session propagation enforcement |
| C3 | Worker/tool/approval/action tenant authorization enforcement |
| C4 | Live read/write/list/delete access-control wrappers |
| C5 | Control Center tenant-view enforcement |

Dependencies: C1→C2→C5; C1→C2→C3→C4; C1→C3 for sync gates. Approving TI-C later must name which of C1–C5 — silent all-of-C forbidden. Does not authorize TI-D/E/F.

# Single-Operator Compatibility

Modes: `SINGLE_OPERATOR` (default) | `MULTI_TENANT_ENFORCEMENT`.

Never auto-inferred; caller cannot enable; config string alone ≠ authority; `"rick"` legacy-only; missing tenant in MT mode fails closed; no silent `tenantId="rick"` in MT authz; SINGLE_OPERATOR legacy context only from trusted internal binder.

# Tenant Security Context

Canonical immutable bind: tenantId, principalId, userId, organizationId?, sessionId, taskId, runId, workerId, resourceId, authorityContext, tenancyMode.

# Tenant Context Immutability

No mid-request / queue / retry / child-worker / caller authorityContext replacement. Mismatch → DENY / RECONCILE_REQUIRED. No process-global currentTenant.

# Live Enforcement Surfaces

Inspected actual paths (see packet §6), including:

- `control-center/server.js`, `lib/db.js`, `task-command.js`, `tasks.js`, `auth.js`, `audit.js`, `tenant-isolation-status.js`
- `src/lib/rick-control-center-task-command/task-command.ts`
- `src/lib/rick-agent-collaboration/collaboration.ts`
- `src/lib/rick-workers/*`, permanent agent team, multi-agent supervisor
- `src/lib/rick-cyber/worker-sandbox.ts`
- `src/lib/rick-memory-curator/*`, `rick-core/obsidian.ts`, `rick-research/*`
- `src/lib/rick-autonomy/enforcement.ts`, `skills.ts`
- `src/lib/rick-approval-gate-ordering/*`, `rick-mutation-scope/*`, `rick-action-verification/*`
- `src/lib/rick-identity-boundary/*`, `rick-business-operations-gate/*` (CLOSED — no mutate)
- `src/lib/rick-monitoring-alerting-foundation/*`, `rick-recovery-validation/*`

Each row records TI_C_ELIGIBLE / TI_D_REQUIRED / TI_E_REQUIRED.

# TI-D Data Migration Hard Wall

No schema migration, historical rewrite, `.hermes` repartition, customer-data migration. Unenforceable without migration → `BLOCKED_BY_TI_D`.

# TI-E Credential Hard Wall

No create/move/rotate/vault/redesign/scope-broaden/value inspection. Needs architecture → `BLOCKED_BY_TI_E`.

# Platform / Admin Authority

`TENANT_PRINCIPAL` vs `PLATFORM_OPERATOR`. role≠authority; auth≠tenant-authz; no silent ALLOW_ALL_TENANTS; no production impersonation; cross-tenant ops need explicit authz+receipt+scope+provenance+human where required.

# Async / Retry / Concurrency Safety

Binding retained across async/retry/idempotency/resume/restart; no cross-tenant cache reuse; no concurrent leak; no mutable global tenant.

# Failure Model

TENANT_CONTEXT_MISSING/UNKNOWN/AMBIGUOUS/MISMATCH · CROSS_TENANT_ACCESS_DENIED · AUTHORITY/RESOURCE_TENANT_MISMATCH · BLOCKED_BY_TI_D/E · EXTERNAL_VERIFICATION_REQUIRED · RECONCILE_REQUIRED. No shared-access fallback.

# Dependency / Authority Boundary

No reach to migration writers, credential mutation, firewall, BOG mutation, standing-authority, Decision D, onboarding, money, customer publish, destructive live recovery. Require import-graph tests.

# Control Center Boundary

Scoped views only. Forbidden: Create/Delete/Merge Tenant, Move Data, Impersonate, Grant Cross-Tenant, Create Credential, Migrate DB, Enable Production Customers, casual mode toggle.

# Rollback Safety

ROLLBACK MUST NEVER WIDEN ACCESS. Fail closed. May return to approved SINGLE_OPERATOR only.

# Acceptance Test Plan

Design list **1–110** in packet (§13). Not executed this run.

# Proposed Implementation Sequence

C1 → C2 → C3 → C4 (stop for TI-D where needed) → C5. Forced stops for TI-D/TI-E/BOG/Decision D/YES claim.

# Files Expected To Change

Only if later APPROVED: future `src/lib/rick-tenant-isolation-enforcement/*` + minimal hooks in CC/AGO/workers/etc. (see packet §15).

# Files Forbidden To Change

`gate-state.ts`, `standing-authority.ts`, `auto-approval-policy.ts`, `merge-policy.ts`, `firewall-manager.ts`, `firewall-enforce.ts`, `rick/CHARTER.md`, production migration/credential vault writers.

# OpenAI Review Requirements

Future implement PRs: LIVE OpenAI APPROVE + exact hash bind (`REVIEWED==FINAL==CURRENT`).

# Merge Policy

```
SENSITIVE_HUMAN_REQUIRED
AUTO_MERGE = false
HUMAN MERGE required
```

# Security / Authority

```
TENANT_ISOLATION_VERIFIED = NO
BUSINESS_OPERATIONS_GATE = CLOSED
LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
AUTHORITY_EXPANSION = NO
TI_C/D/E/F implementation = NOT STARTED / NOT AUTHORIZED (C waiting human)
REAL_TENANT_MUTATIONS_EXECUTED = NO
```

# Real External Actions

- Inspected repository live surfaces (read-only)
- Wrote revised authorization packet + status + this handoff
- Docs-only PR for human review
- **No** TI-C/D/E/F code, tenants, migration, credentials, BOG

# Implementation Status

```
TI_C_LIVE_ENFORCEMENT = WAITING_HUMAN
TI_C_PACKET_STATUS = READY_FOR_HUMAN_REVIEW
TI_C_REVISION_STATUS = PASS
IMPLEMENTATION_STARTED = NO
```

# Human Attention Required

```
HUMAN_ATTENTION_REQUIRED = YES
```

# Exact Next Action

**Michael reviews revised TI-C implementation authorization packet and decides APPROVE / REVISE / DEFER.**
