# RICK_HANDOFF — TI-D3 Hermes Partition Design

## Run Identity

- STAGE_ID: `rick-tenant-isolation-verification-stage1`
- SEQUENCE: 605
- SUB_PHASE: TI-D3
- BRANCH: `cursor/ti-d3-hermes-partition-design-8b32`
- PR: https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/149
- RUN_ID: `ti-d3-hermes-partition-design`
- TIMESTAMP: `2026-09-18T13-27-35Z`
- CLASSIFICATION: `SENSITIVE_HUMAN_REQUIRED`
- AUTO_MERGE: `false`

## Michael Authorization

```
DECISION = APPROVE_TI_D3_HERMES_PARTITION_DESIGN
TI_D3_AUTHORIZATION = APPROVED_DESIGN_ONLY
SCOPE = shared .hermes durable stores (worker/execution/software-factory/events/scout + related development ledgers)
NOT_AUTHORIZED = TI-D6 execution, live .hermes rewrite, C2B reopen, C3–C5, TI-E/F, BOG open, Decision D, TENANT_ISOLATION_VERIFIED=YES
```

## Current Architecture

Shared Hermes durable stores remain `SHARED_UNSCOPED` / `LEGACY_UNBOUND` in live paths:

- `.hermes/memory/workers/store.json`
- `.hermes/memory/workers/events.jsonl`
- `.hermes/memory/execution/store.json`
- `.hermes/memory/software-factory/store.json`
- `.hermes/memory/scout-runs/*`
- relevant `.hermes/development/*` ledgers

TI-D1 architecture + TI-D2 app.db schema design remain APPROVED. Live mutation remains TI-D6.

## TI-D3 Objective

Design an honest per-tenant partition architecture for Hermes JSON/JSONL durable stores without rewriting live data, without silently binding history to `rick`, and without claiming tenant isolation verified.

## Partition Design

Selected pattern: `DIRECTORY_PER_TENANT_PLUS_LEGACY_BUCKET`

```
.hermes/memory/
  tenants/<tenantId>/workers|execution|software-factory|scout-runs/...
  legacy-unbound/workers|execution|software-factory|scout-runs/...
  _migration/version.json   (fixture-only under D3; live write BLOCKED_BY_TI_D6)
```

- Tenant A and Tenant B paths cannot alias
- Mixed-trust stores forbidden (bound + unbound in same file → `RECONCILE_REQUIRED`)
- Proven `BOUND` records only enter tenant directories

## LEGACY_UNBOUND Handling

- Unprovable historical records remain `LEGACY_UNBOUND` (or fail-closed `QUARANTINED_LEGACY` / `TENANT_BINDING_UNKNOWN` / `RECONCILE_REQUIRED`)
- Forbidden: silently bind to `rick`
- Forbidden: infer tenant merely because default namespace is `rick`
- `BOUND` requires non-null proven `tenant_id`; non-`BOUND` requires null `tenant_id`

## JSON Strategy

- Strategy: `COPY_SPLIT_WRITE_NEW_FILES`
- Deterministic key ordering
- Source file not destroyed under D3 (fixture simulation writes new partition files only)
- Missing tenant → legacy bucket; ambiguous tenant → reconcile
- Duplicate keys detected; cross-tenant references detected

## JSONL Strategy

- Strategy: `ROTATE_SOURCE_THEN_APPEND_SPLIT`
- Rotation suffix: `.pre-d3-partition.jsonl` (copy; source preserved under D3)
- Event ordering preserved as stable subsequences per destination stream
- Line-hash replay protection; partial stream → `RECONCILE_REQUIRED`

## Versioning

- Schema: `hermes.tenant-partition.v1`
- Migration version: `d3-hermes-partition-design-v1`
- Fixture-only markers under D3
- Live marker write / version write → `BLOCKED_BY_TI_D6`
- Version mismatch → fail closed

## Dry Run

- Operates only on fixtures / temp copies
- `wouldMutate=false`, `simulated=true`
- Deterministic evidence hash; repeated dry-run idempotent
- Clearly distinguished from actual migration (blocked by TI-D6)

## Validation

- Missing / ambiguous tenant → fail closed
- Mixed-trust / cross-tenant refs / duplicates → detect; execution validation fails closed
- Silent rick bind forbidden
- `TENANT_ISOLATION_VERIFIED` cannot become YES from TI-D3

## Rollback

- Backup REQUIRED before any future live mutation (D6)
- Deterministic restore-from-backup checksum match (fixture-simulated)
- `rollbackWidensAccess=false`
- Live rollback execution → `BLOCKED_BY_TI_D6`

## Reconcile States

- Partial migration → `RECONCILE_REQUIRED`
- Version mismatch → `VERSION_MISMATCH_FAIL_CLOSED`
- Mixed trust / cross-tenant refs → `RECONCILE_REQUIRED`
- Duplicate processing prevented via idempotent dry-run claim keys

## Fixtures / Tooling

Modules under `src/lib/rick-tenant-data-migration/`:

- `partition-design.ts`, `partition-paths.ts`, `json-partition.ts`, `jsonl-partition.ts`
- `partition-ops.ts`, `hermes-fixtures.ts`, `d3-facade.ts`, `d3-dependency-audit.ts`

Scripts:

- `scripts/rick-tenant-data-migration-d3-smoke.ts`
- `scripts/rick-tenant-data-migration-d3-audit.ts`
- `scripts/rick-tenant-data-migration-d3-live-openai-review.ts`

Deny stubs: `executeHermesRepartition`, `applyHermesPartition`, `migrateHermesStore`, `backfillHermesTenant`, `rewriteLiveHermesStore`, `bindLegacyToRick` → `BLOCKED_BY_TI_D6`

## Tests

- TI-D3 smoke: PASS (125 assertions)
- TI-D3 audit: PASS
- D1/D2 smoke+audit: PASS (letter locks advanced)
- Security / authority regressions: PASS (full required suite)

## OpenAI Review

Interim LIVE review (pre-handoff commit) recorded:

```
OPENAI_DECISION = APPROVE
OPENAI_REVIEW_ID = sup_ae3d3a36a52e8c63
OPENAI_PROVIDER = openai
OPENAI_MODEL = gpt-4.1-mini-2025-04-14
REVIEWED_DIFF_HASH = 0c511baec5cf80b67f8c6e8877731d6b60f887e5372b575cb4e512af6b82afda
```

Final exact-hash review is re-run after this handoff lands so `REVIEWED_DIFF_HASH == FINAL_DIFF_HASH == CURRENT_PR_DIFF_HASH`.

## Exact Hash Binding

Final values are recorded in `/opt/cursor/artifacts/ti_d3_live_openai_review.json` after the post-handoff final review. Source must not change after that final APPROVE.

## Security / Authority

```
BUSINESS_OPERATIONS_GATE = CLOSED
GATE_OPEN_DECISION_C = KEEP_CLOSED
LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
AUTHORITY_EXPANSION = NO
REAL_TENANT_MUTATIONS_EXECUTED = NO
REAL_HERMES_MUTATION = NO
TENANT_ISOLATION_VERIFIED = NO
```

## TI-D6 Status

```
TI_D6_STATUS = NOT_AUTHORIZED
```

Exact D6 prerequisites designed (backup, dry-run on backup copy, validation, human APPROVE_TI_D6, D4/D5 as applicable). Executable path remains disabled under D3.

## TI-C2B Status

```
TI_C2B_STATUS = DEFERRED_BLOCKED_BY_TI_D
```

Completing TI-D3 does **not** reopen C2B. C2B requires its own later explicit human decision.

## Tenant Isolation Status

```
TENANT_ISOLATION_VERIFIED = NO
```

## Human Attention Required

```
HUMAN_ATTENTION_REQUIRED = YES
MERGE_ELIGIBILITY = READY_FOR_HUMAN_MERGE (after final OpenAI APPROVE + hash bind)
AUTO_MERGE = false
```

## Exact Next Action

Michael reviews PR #149 (SENSITIVE). Confirm final OpenAI APPROVE + hash bind. **STOP BEFORE MERGE.** Do not authorize TI-D4/D5/D6, C2B, C3–C5, TI-E/F, BOG open, or Decision D from this PR.
