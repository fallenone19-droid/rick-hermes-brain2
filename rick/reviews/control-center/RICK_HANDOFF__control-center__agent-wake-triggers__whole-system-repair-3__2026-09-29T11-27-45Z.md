# RICK HANDOFF — Control Center Agent Wake Triggers — WHOLE-SYSTEM REPAIR 3

```
STAGE_ID=control-center
RUN_ID=agent-wake-triggers-whole-system-repair-3
TIMESTAMP=2026-09-29T11-27-45Z
ROADMAP_ITEM=8
TASK=control_center_agent_wake_triggers_slice1_whole_system_repair_3
RESULT=PASS
HUMAN_ATTENTION_REQUIRED=YES
BASE_COMMIT=7ede494ab982e5db81634a04fa678faf67936c85
BRANCH=cursor/agent-wake-triggers-implementation-12f1
PR_NUMBER=370
PREVIOUS_REVIEWED_HEAD=71ff4f86fee5b71c6972de8de24a776bc79657cf
PREVIOUS_REVIEWED_DIFF_SHA256=59863038f7bbfc4d3dc5a806769086c5112c628c76596a11c4af074b6ff6abff
OPENAI_REVIEW=REQUEST_CHANGES_WHOLE_SYSTEM_3_ADDRESSED
FAILURE_CLASS=DURABLE_WAKE_ROW_CONTRACT_AND_TERMINALIZATION
FINAL_REMOTE_HEAD=SEE_STOP_PACKET
FINAL_DIFF_HASH=SEE_STOP_PACKET
PRODUCTION_CODE_CHANGES=YES
MERGED=NO
```

---

## Failure class

**DURABLE_WAKE_ROW_CONTRACT_AND_TERMINALIZATION**

Fragmented per-function validation allowed corrupt / unknown-target rows to
poison Slice-1 capacity and left owned CLAIMED rows stranded after publication
integrity rejection.

## Process miss / correction (engineering rule)

```
PROCESS_MISS_ROOT_CAUSE=
Previous whole-system matrix audited states and crash paths but did
not require an exhaustive persisted-row schema/relationship contract.

PROCESS_CORRECTION=
Any durable state machine now requires:
1. row contract matrix
2. one-field corruption matrix
3. cross-field identity matrix
4. capacity-poison analysis
5. terminal-reference integrity
6. claim-time structural validation
7. source-of-truth revalidation

DURABLE_STATE_MACHINE_RULE=
Every new persisted state machine requires a Durable Row Contract
Matrix covering field invariants, cross-field invariants, source
binding, startup sanitation, claim eligibility, terminal cleanup,
capacity effects, and corrupt-row behavior.
```

Applies to FUTURE Rick durable state machines. Scope of PR #370 remains Item #8 Slice-1 only.

---

## Durable Row Contract Matrix (Slice-1)

| FIELD | TYPE/FORMAT | IMMUTABLE? | LEGAL STATES | SOURCE | CROSS-FIELD INVARIANT | CORRUPT DISPOSITION | CAPACITY EFFECT | CLAIM EFFECT | TERMINAL EXPECTATION |
|---|---|---|---|---|---|---|---|---|---|
| id | non-empty text | yes (after insert) | all | projector | PK | STALE / reject | n/a | required | retained |
| event_id | non-empty text | yes | all | marker.eventId | = payload.eventId; unique across resources | STALE / IDENTITY_CONFLICT | occupies if PENDING/CLAIMED Slice-1 | reject claim | = receipt.event_id |
| event_type | `OPPORTUNITY_INTAKE_CREATED` | yes | all | marker.eventType | Slice-1 only | STALE | as above | reject | unchanged |
| resource_type | `opportunity` | yes | all | projector | fixed | STALE | as above | reject | unchanged |
| resource_id | non-empty opp id | yes | all | intake | = payload.opportunityId; drives dedupe | STALE | as above | reject | = envelope.opportunityId |
| dedupe_key | `OPPORTUNITY_INTAKE_CREATED:opportunity:<resource_id>` | yes | all | derived | exact formula | STALE / IDENTITY_CONFLICT | as above | reject | unchanged |
| payload | JSON ≤8192; opportunityId/eventId/createdAt | yes (identity fields) | all | marker+intake | identity binds | STALE | as above | reject | createdAt = marker.createdAt |
| tenant_bind_key | trusted durable bind | yes | all | marker.tenantBindKey | = marker/receipt/envelope | STALE / IDENTITY_CONFLICT | as above | reject | = receipt |
| target_key | `cc.wake.opportunity_intake_evaluator.v1` | yes | all | marker.targetKey | Slice-1 capacity key | non-Slice-1 left alone; Slice-1 wrong→STALE | **only Slice-1 target counts** | reject non-Slice-1 / wrong | = receipt |
| state | PENDING\|CLAIMED\|COMPLETED\|FAILED\|STALE | mutable | those five | machine | unknown→STALE | STALE/FAILED | PENDING+CLAIMED Slice-1 only | executable only P/C | terminal clear claim meta |
| attempt_count | int ≥0; claim++ only | mutable via claim | all | claim path | ≥MAX → FAILED | FAILED | ceiling frees via FAILED | reject ≥MAX | terminal may be FAILED@MAX |
| claim_token | opaque / NULL | mutable | CLAIMED set; terminal NULL | claim | owner+expiry together | demote or STALE | active-slot if valid lease | required to own | **NULL on COMPLETED/FAILED/STALE** |
| claim_owner_instance_id | instance id / NULL | mutable | CLAIMED set; terminal NULL | claim | must match consumer | demote | as lease | fence CLAIM_LOST | **NULL terminal** |
| claim_expires_at | parseable ISO / NULL | mutable | CLAIMED set; terminal NULL | claim | valid lease for MAX_ACTIVE | demote PENDING (sanitize) | invalid ≠ active | reclaimable | **NULL terminal** |
| coalesce_count | int ≥0 | mutable (+1 coalesce only) | all | project exact-dup | exact identity only | ignore / STALE if invalid | none | none | retained |
| created_at | parseable ISO | yes (row projection time) | all | projector clock | ≠ marker createdAt concept | STALE | none | reject invalid | retained |
| claimed_at | ISO / NULL | mutable | CLAIMED+ | claim | observational | clear on demote | none | set on claim | may retain |
| completed_at | ISO / NULL | mutable | terminal | fail/complete/sanitize | set on terminal | set | frees capacity | n/a | set |
| last_error | text / NULL | mutable | non-success | fail paths | audit reason | preserved | none | cleared on claim | preserved |
| result_ref | event_id / NULL | mutable | COMPLETED | publish | = event_id; receipt exists | COMPLETED corrupt→STALE | frees | n/a | receipt-bound |

### Capacity ownership (frozen)

- `MAX_PENDING` counts **only** rows with `target_key = WAKE_TARGET_KEY` and `state IN (PENDING,CLAIMED)`.
- Recognized Slice-1 valid nonterminal: occupies until terminal.
- Corrupt Slice-1: occupies until sanitize/claim structural → STALE/FAILED (fail-closed; frees capacity).
- Unknown / future target: **not mutated** by Slice-1; **does not** occupy Slice-1 capacity.
- Hypothetical future target: outside this contract; must ship its own row contract later.

### Claim integrity failure lifecycle (frozen)

- **A. CLAIM_LOST** (stale worker): do not mutate.
- **B. Current owner + publish/eval integrity failure**: `failWakeClaim` → PENDING if attempts < MAX; FAILED if ≥ MAX; always clear token/owner/expiry.

### Marker / source binding (immutable)

`schemaVersion`, `item8WakeEnabled`, `eventId`, `eventType`, `targetKey`, `tenantBindKey`, `createdAt` — evaluator + identity compare bind all. Observational stage/researchStatus are NOT immutable identity.

---

## Class repairs (Repair 3)

1. `wake-slice1-row-contract.js` — single `validateSlice1DurableWakeRow` + payload/receipt helpers + capacity predicate + identity+createdAt
2. Capacity scoped to Slice-1 target
3. Claim-time structural validation (ignore reclaimable claim-meta; no attempt++ on structural STALE)
4. Evaluator binds `eventType` + `createdAt`
5. Project/reconcile identity includes payload marker `createdAt`
6. `processClaimedWake` terminalizes publication integrity rejects via `failWakeClaim`
7. COMPLETED/FAILED/STALE clear claim metadata
8. Sanitize: structural STALE; COMPLETED receipt integrity → STALE no re-exec; unknown target untouched

## Preserve Repair 1 + 2

Orphan→PENDING; claim-only attempt++; no ACTIVE_SLOT spin; dual-axis identity; poison isolation; no createdAt synthesis; malformed claim sanitize; unknown state STALE; attempt-ceiling cleanup; global infra NOT_READY — retained and re-tested.

## Tests

| Suite | Count | Result |
|---|---|---|
| Focused Item #8 | 57 | PASS |
| Opportunity | 16 | PASS |
| Chat lifecycle | 21 | PASS |
| Approvals+batch | 34 | PASS |
| Stage1+Stage2A | 249 | PASS |
| Full CC | 573 | PASS |
| Hermes intake preserve | 2 | PASS |
| Phase9 tip | 7 | PASS |

```
DURABLE_ROW_CONTRACT_MATRIX=PASS
ONE_FIELD_CORRUPTION_MATRIX=PASS
CROSS_FIELD_IDENTITY_MATRIX=PASS
CAPACITY_POISON_100_ROWS_TEST=PASS
MARKER_EVENTTYPE_DRIFT_TEST=PASS
MARKER_CREATEDAT_DRIFT_TEST=PASS
FINAL_ATTEMPT_INTEGRITY_FAILURE_TEST=PASS
COMPLETED_RECEIPT_CORRUPTION_TESTS=6/PASS
REPAIR1_REGRESSION=PASS
REPAIR2_REGRESSION=PASS
QUALITY_GATE_CATEGORIES=20
QUALITY_GATE_PASS=20/20
DURABLE_ROW_GATE=PASS
ZERO_TEST_FALSE_PASS=NO
```

## Static review (production wake diff)

| Pattern | Result |
|---|---|
| setInterval( | none added |
| setTimeout( | none added |
| child_process / spawn / powershell / pwsh | none |
| fetch / axios / http(s).request | none |
| runOpportunityScan / createTaskFromOpportunity in wake modules | none (hits are existing opportunity-engine/server context only) |
| db.exec | SQLite transactions only |

Walls unchanged: BOG=CLOSED, Decision D=NOT_AUTHORIZED, HOURLY_UNATTENDED_POLLING=OFF, evaluator AUTHORITY=NONE.

## NEXT

```
NEXT_ACTION=OpenAI Supervisor exact whole-system re-review of PR #370
MERGED=NO
DO_NOT_DEPLOY=YES
```
