# RICK HANDOFF — Control Center Agent Wake Triggers — WHOLE-SYSTEM REPAIR 4

```
STAGE_ID=control-center
RUN_ID=agent-wake-triggers-whole-system-repair-4
TIMESTAMP=2026-09-29T11-55-25Z
ROADMAP_ITEM=8
TASK=control_center_agent_wake_triggers_slice1_whole_system_repair_4
RESULT=PASS
HUMAN_ATTENTION_REQUIRED=YES
BASE_COMMIT=7ede494ab982e5db81634a04fa678faf67936c85
BRANCH=cursor/agent-wake-triggers-implementation-12f1
PR_NUMBER=370
PREVIOUS_REVIEWED_HEAD=85b7f81107ec985ed596105c7d8d796c040d61c4
PREVIOUS_REVIEWED_DIFF_SHA256=8d9be3058a97b157a100f7bf57cd0658ec8b3f7d8537c1591d6e4ca3484120fd
OPENAI_REVIEW=REQUEST_CHANGES_WHOLE_SYSTEM_4_ADDRESSED
FAILURE_CLASS=LEASE_FENCED_CLAIM_OWNERSHIP
QUALITY_EVIDENCE_DEFECT=DURABLE_CORRUPTION_MATRIX_FALSE_POSITIVE
FINAL_REMOTE_HEAD=SEE_STOP_PACKET
FINAL_DIFF_HASH=SEE_STOP_PACKET
PRODUCTION_CODE_CHANGES=YES
MERGED=NO
```

---

## Failure class

**LEASE_FENCED_CLAIM_OWNERSHIP** (+ corruption-fixture false positive)

`failWakeClaim` accepted token+owner without a live lease, while
`publishWakeResultAndComplete` required a live lease. Repair-3 corruption
helper used `||` defaults so intentional `""` never persisted.

## Process miss / correction

```
PROCESS_MISS_ROOT_CAUSE=
Lease ownership was duplicated across mutation paths, and the corruption
fixture used truthiness defaults that masked intentionally invalid
values.

PROCESS_CORRECTION=
For leased durable state machines, one canonical live-claim ownership
predicate governs every worker-owned mutation, and corruption fixtures
must assert the persisted corrupt value before recovery behavior is
tested.
```

## LIVE_CLAIM_OWNERSHIP (frozen)

Canonical `hasLiveClaimOwnership(row, { claimToken, ownerInstanceId, now })`:

- `state == CLAIMED`
- `claim_token` matches
- `claim_owner_instance_id` matches current consumer
- `claim_expires_at` parseable
- `claim_expires_at > now` (strictly live)

Boundary: `leaseExpiry <= now` → expired → CLAIM_LOST.

Used by: `publishWakeResultAndComplete`, `failWakeClaim`, and therefore
publication-integrity terminalization + evaluator-error failure via
`processClaimedWake`.

**Not** used by startup orphan recovery (exclusive listen ownership of a
prior process instance — different authority boundary).

## Expired final attempt

`CLAIMED` + expired/invalid lease + `attempt_count >= MAX_ATTEMPTS`
→ current consumer `claimNextWakeIntent` maintenance → `FAILED`, claim
metadata cleared, capacity freed. No restart. No polling.

Expired non-final: stale worker CLAIM_LOST; normal reclaim mints new
token and `attempt_count + 1`.

## Matrix / code consistency

- `coalesce_count`: integer ≥ 0 (`Number.isInteger`) — matches matrix
- Terminal `completed_at`: sanitize sets machine timestamp if missing on
  COMPLETED/FAILED/STALE
- `tenant_bind_key`: non-empty opaque equality with marker; C5 seals at
  intake via `tenantBindKeyFromOpts` (`LEGACY_UNBOUND:` / `BOUND:<id>`).
  No new format invented.

## One-field matrix mapping (explicit)

| Field | Class |
|---|---|
| id | A/insert required |
| event_id | A corruption + persisted assert |
| event_type | A |
| resource_type | A |
| resource_id | A |
| dedupe_key | A |
| payload | A |
| tenant_bind_key | A nonempty opaque |
| target_key | A unknown-target capacity isolation |
| state | A unknown→STALE |
| attempt_count | A |
| claim_token / owner / expires | A malformed claim sanitize / lease reclaim |
| coalesce_count | A integer |
| created_at | A invalid structural |
| claimed_at | C observational |
| completed_at | A terminal sanitize |
| last_error | C observational |
| result_ref | A completed receipt integrity |

Fixture uses `hasOwnProperty` presence; SELECT-back asserts corrupt values.

## Migration 009

CURRENT `db.js`: only migration v3 is tenant-DDL gated. From schema v8 with
`RICK_TI_D6B_LIVE_DDL` unset and no `allowTenantSchemaV3`, production
`runMigrations({})` applies `009_wake_intents` idempotently. PASS.

## Tests

| Suite | Count | Result |
|---|---|---|
| Focused Item #8 | 67 | PASS |
| Opportunity | 16 | PASS |
| Chat lifecycle | 21 | PASS |
| Approvals+batch | 34 | PASS |
| Stage1+Stage2A | 249 | PASS |
| Full CC | 583 | PASS |
| Hermes | 2 | PASS |
| Phase9 | 7 | PASS |

```
LIVE_CLAIM_PREDICATE_FROZEN=PASS
FAIL_WAKE_LEASE_FENCED=PASS
LEASE_OWNERSHIP_GATE=PASS
DURABLE_ROW_GATE=PASS
QUALITY_GATE_PASS=20/20
ZERO_TEST_FALSE_PASS=NO
```

## NEXT

```
NEXT_ACTION=OpenAI Supervisor exact whole-system re-review of PR #370
MERGED=NO
DO_NOT_DEPLOY=YES
```
