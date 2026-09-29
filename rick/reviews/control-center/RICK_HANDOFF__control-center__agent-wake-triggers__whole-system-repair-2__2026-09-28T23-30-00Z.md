# RICK HANDOFF — Control Center Agent Wake Triggers — WHOLE-SYSTEM REPAIR 2

```
STAGE_ID=control-center
RUN_ID=agent-wake-triggers-whole-system-repair-2
TIMESTAMP=2026-09-28T23-30-00Z
ROADMAP_ITEM=8
TASK=control_center_agent_wake_triggers_slice1_whole_system_repair_2
RESULT=PASS
HUMAN_ATTENTION_REQUIRED=YES
BASE_COMMIT=7ede494ab982e5db81634a04fa678faf67936c85
BRANCH=cursor/agent-wake-triggers-implementation-12f1
PR_NUMBER=370
PREVIOUS_REVIEWED_HEAD=751bac948d7e8c850f8106137dab79bc00dbb45f
PREVIOUS_REVIEWED_DIFF_SHA256=fe270987cbf83303684c4a4217760090b77bfc3d2c136e3daeb5615db3b6077b
OPENAI_REVIEW=REQUEST_CHANGES_WHOLE_SYSTEM_2_ADDRESSED
FAILURE_CLASS=DURABLE_CORRUPTION_AND_STARTUP_POISON_ISOLATION
FINAL_REMOTE_HEAD=SEE_STOP_PACKET
FINAL_DIFF_HASH=SEE_STOP_PACKET
PRODUCTION_CODE_CHANGES=YES
MERGED=NO
```

---

## Failure class

**DURABLE_CORRUPTION_AND_STARTUP_POISON_ISOLATION**

One poisoned durable marker must fail closed for THAT item without aborting
startup recovery / READY for healthy wakes.

## Root cause addressed

Projector looked up only `dedupe_key`. Cross-resource duplicate `event_id`
reached INSERT → UNIQUE throw → reconcile aborted → `runWakeStartupRecovery`
rejected → `wakeConsumerReady` stayed false → healthy PENDING never drained.

## Class repairs

1. Dual-axis identity: dedupe_key + event_id before INSERT; UNIQUE → controlled IDENTITY_CONFLICT
2. Reconcile validates existing identity; exact match does NOT coalesce++; conflict audited
3. Per-marker try/catch; ITEM_LOCAL vs GLOBAL_INFRASTRUCTURE boundary
4. No createdAt wall-clock synthesis — require durable parseable createdAt
5. MAX_ACTIVE occupancy uses valid token/owner/parseable non-expired lease only
6. `sanitizeCorruptDurableWakesOnce`: unknown→STALE; ceiling PENDING/CLAIMED→FAILED; malformed claim→PENDING; COMPLETED missing result_ref→STALE
7. Global infra failure → NOT_READY + WAKE_STARTUP_RECOVERY_FAILED

## Preserve Repair 1

Orphan→PENDING no phantom attempts; claim-only attempt++; no ACTIVE_SLOT spin;
result/receipt binding; await-safe drain; deterministic evaluator — retained.

## Tests

| Suite | Count | Result |
|---|---|---|
| Focused Item #8 | 48 | PASS |
| Opportunity | 16 | PASS |
| Chat | 21 | PASS |
| Approvals+batch | 34 | PASS |
| Stage1+Stage2A | 247 | PASS |
| Full CC | 564 | PASS |
| Hermes | 2 | PASS |
| Phase9 base/branch | 7/7 | PASS |

MALFORMED_CLASS_TESTS includes R2 suite cases 1–13 class coverage (9 focused R2 its + related).

ZERO_TEST_FALSE_PASS=NO

## NEXT

```
NEXT_ACTION=OpenAI Supervisor exact whole-system re-review
MERGED=NO
```
