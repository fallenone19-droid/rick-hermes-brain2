# OpenAI Supervisor Packet — Roadmap Item #8 Agent Wake Triggers — WHOLE-SYSTEM REPAIR 1

**Task:** `control_center_agent_wake_triggers_slice1_whole_system_repair_1`  
**Roadmap item:** `8`  
**Mode:** CLASS-LEVEL REPAIR (OpenAI REQUEST_CHANGES)  
**Result:** `PASS`  
**OPENAI_REVIEW:** `REQUEST_CHANGES_WHOLE_SYSTEM_1_ADDRESSED`  
**BASE_COMMIT:** `7ede494ab982e5db81634a04fa678faf67936c85`  
**PREVIOUS_REVIEWED_HEAD:** `20c17dab81690b9286ec3539c56cda7647941818`  
**PREVIOUS_REVIEWED_DIFF_SHA256:** `50e7ccb02197d309a7b5c53ad09b30026ac79e66e30b81e9c9af02c63836f1fb`  
**BRANCH:** `cursor/agent-wake-triggers-implementation-12f1`  
**PR_NUMBER:** `370`  
**MERGED:** `NO`  
**DO_NOT_MERGE:** `YES`  
**AWAITING_OPENAI_REVIEW:** `YES`

Canonical handoff:

`rick/reviews/control-center/RICK_HANDOFF__control-center__agent-wake-triggers__whole-system-repair-1__2026-09-28T22-46-56Z.md`

Prior QG / implementation handoffs remain historical and SUPERSEDED for review identity.

---

## Status walls

```
PRODUCTION_CODE_CHANGES=YES
OPENAI_WHOLE_SYSTEM_REPAIR_CLASSES=4
OPENAI_WHOLE_SYSTEM_REPAIR_PASS=4/4
QUALITY_GATE_CATEGORIES=20
QUALITY_GATE_PASS=20/20
BUSINESS_OPERATIONS_GATE=CLOSED
LIVE_AUTHORITY_DECISION_D=NOT_AUTHORIZED
AUTHORITY_EXPANSION=NO
HOURLY_UNATTENDED_POLLING=OFF
ROADMAP_ITEM_4_STARTED=NO
ROADMAP_ITEM_9_STARTED=NO
ROADMAP_ITEM_10_STARTED=NO
ROADMAP_ITEM_11_STARTED=NO
ARBITRARY_SHELL_ADDED=NO
ARBITRARY_POWERSHELL_ADDED=NO
AUTO_MERGE_ADDED=NO
STATIC_SETINTERVAL_ADDED=NO
STATIC_RECURRING_TIMER_ADDED=NO
MERGED=NO
```

---

## Four class repairs (not symptom patches)

1. **orphan_execution_lifecycle** — demote orphans to PENDING (no phantom attempt++); claim-only attempt grant; no ACTIVE_SLOT busy spin; await-safe drain.
2. **durable_wake_identity_binding** — IDENTITY_CONFLICT; result event/resource/authority binding; receipt wake_intent_id binding; marker mismatch fail-closed.
3. **reconcile_backlog_and_determinism** — exact remainingEligible once; remove evaluator `evaluatedAt`.
4. **concurrency_test_sufficiency** — real single-flight drain/reconcile proofs with deferred scheduler.

Honest note: first quality-gate pass did **not** find these; this repair addresses OpenAI whole-system REQUEST_CHANGES.

---

## Tests / counts

| Suite | Count | Result |
|---|---|---|
| Focused Item #8 | 39 | PASS |
| Opportunity intake | 16 | PASS |
| Chat lifecycle | 21 | PASS |
| Approvals + batch | 34 | PASS |
| Stage1 + Stage2A | 247 | PASS |
| Full Control Center | 555 | PASS |
| Hermes intake preserve | 2 | PASS |
| Phase9 base / branch | 7 / 7 | PASS / PASS |

```
ZERO_TEST_FALSE_PASS=NO
ASYNC_SINGLE_FLIGHT_CONTRACT=AWAIT_SAFE
```

---

## Static search hits

| Hit | Explanation |
|---|---|
| `db.exec(BEGIN/COMMIT/ROLLBACK)` | SQLite TX only |
| `runOpportunityScan` near opportunity-engine | Pre-existing; wake evaluator does not call |
| `createTaskFromOpportunity` / `setOpportunityDisposition` in server imports | Pre-existing HTTP routes |
| Assert strings forbidding scan/child_process | Tests |
| `raw.exec` in migration test | Test harness |

No setInterval(, child_process, powershell, pwsh, axios, wake-path fetch( added.

---

## Machine-readable

```
TASK=control_center_agent_wake_triggers_slice1_whole_system_repair_1
ROADMAP_ITEM=8
RESULT=PASS
OPENAI_REVIEW=REQUEST_CHANGES_WHOLE_SYSTEM_1_ADDRESSED
BASE_COMMIT=7ede494ab982e5db81634a04fa678faf67936c85
BRANCH=cursor/agent-wake-triggers-implementation-12f1
PR_NUMBER=370
FOCUSED_TESTS=39/PASS
FULL_CONTROL_CENTER_TESTS=555/PASS
OPENAI_MD_COMPLETE=YES
MERGED=NO
READY_FOR_OPENAI_SUPERVISOR=YES
```

```
FINAL_REMOTE_HEAD=SEE_STOP_PACKET
FINAL_DIFF_HASH=SEE_STOP_PACKET
FINAL_DIFF_HASH_CANONICALIZATION=sha256(git diff --binary --full-index 7ede494...FINAL_REMOTE_HEAD)
PACKET_IDENTITY_NOTE=Authoritative FINAL_* in STOP + /opt/cursor/artifacts/PR370-final-exact.diff.
```

**STOP. DO NOT MERGE. DO NOT DEPLOY.**
