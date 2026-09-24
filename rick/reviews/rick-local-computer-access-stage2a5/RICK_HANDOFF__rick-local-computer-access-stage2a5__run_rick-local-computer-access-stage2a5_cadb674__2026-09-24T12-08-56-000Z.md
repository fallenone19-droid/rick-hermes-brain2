# RICK HANDOFF — rick-local-computer-access-stage2a5

**Stage:** `rick-local-computer-access-stage2a5`  
**RunId:** `run_rick-local-computer-access-stage2a5_cadb674`  
**Timestamp:** `2026-09-24T12-08-56-000Z`  
**Status:** `WAITING_HUMAN` (DO NOT MERGE · DO NOT BUILD INSTALLER · DO NOT RUN FINAL OPENAI SUPERVISOR · DO NOT EXECUTE REAL-MACHINE ACTIONS)

---

## Report

```
PR_NUMBER = 355
BRANCH = cursor/stage2a5-action-reference-intent-94dd
BASE_MAIN = 28308b1f0dcf54de151cd222f4a9db6f4d213884
REMOTE_HEAD = 28308b1f0dcf54de151cd222f4a9db6f4d213884

ROOT_CAUSE_STAGE2A5 =
  matchLocalActionIntent (control-center/lib/local-actions/chat.js) treated
  any exact enabled actionId token from parseExactEnabledActionId as
  execution intent (source: exact_action_id) with no positive-intent gate and
  no explicit-prohibition override. A Stage 1 read-only diagnostic prompt that
  merely mentioned powershell.run_control_center_tests (plus "Do not run any
  Stage 2A action" / "Do not execute the tests again") therefore routed to
  tryLocalActionChatAnswer → executeLocalAction and minted a new evidence ID.
  Secondary path: NL /run_control_center_tests/ could also match the actionId
  suffix if the exact-token path were skipped.

ACTION_REFERENCE_DISTINGUISHED_FROM_EXECUTION = YES
EXPLICIT_NO_EXECUTION_OVERRIDES_REFERENCE = YES
POSITIVE_EXECUTION_INTENT_STILL_WORKS = YES

READ_ONLY_DIAGNOSTIC_PROMPT_EXECUTES_STAGE2A = NO
EXPECTED = NO

STAGE2A4_PRESERVED = YES
STAGE2A3_PRESERVED = YES

NEW_ACTIONS_ADDED = NO
NEW_AUTHORITY_ADDED = NO
NEW_ALLOWED_ROOTS = NONE

ARBITRARY_POWERSHELL_AVAILABLE = NO
ARBITRARY_SHELL_AVAILABLE = NO
MODEL_GENERATED_SHELL_EXECUTABLE = NO

STAGE2A5_FOCUSED_TESTS = 24/24 PASS
STAGE2A4_REGRESSION = 18/18 PASS
STAGE2A3_REGRESSION = 19/19 PASS
PR351_REGRESSION = night-shift-obs 2/2 PASS + RC-ACT-004 / process-intent in stage2a3+2a5 PASS
PR350_REGRESSION = 20/20 PASS
PR349_REGRESSION = 10/10 PASS
PR348_REGRESSION = 25/25 PASS
PR347_REGRESSION = 10/10 PASS
PR346_REGRESSION = 17/17 PASS
PR345_SECURITY_REGRESSION = 28/28 PASS
PR344_RUNTIME_SYNC_REGRESSION = 14/14 PASS
FULL_CONTROL_CENTER_TESTS = 261/261 PASS

FILES_CHANGED =
  control-center/lib/local-actions/chat.js
  control-center/test/local-actions-stage2a5-execution-intent.test.js
  rick/reviews/rick-local-computer-access-stage2a5/RICK_HANDOFF__* (this file)

COMMIT_SHA = 20652d35ae45d0c55288d4b87971a5a42abdce9a
IMPL_COMMIT_SHA = cadb674de951c9b71ad9dba7f9cb34a7d51ab985
TIP_SHA = 20652d35ae45d0c55288d4b87971a5a42abdce9a

BUSINESS_OPERATIONS_GATE = CLOSED
LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
AUTHORITY_EXPANSION = NO

MERGED = NO
INSTALLER_BUILT = NO
REAL_MACHINE_ACTIONS_EXECUTED = NO
DISCORD_ACTIVATED = NO
NIGHT_SHIFT_SESSION_CLOSED = NO
```

---

## Fix summary

1. `hasExplicitLocalActionExecutionProhibition` — Stage 1-only / inspect-only / do-not-run-Stage-2A / do-not-execute-tests-again win over references.
2. `hasPositiveLocalActionExecutionIntent` — requires `actionId = …`, Execute / Run registered action, or Stage 2A broker framing.
3. When an enabled `powershell.*` token is present, exclusive exact-ID path; no NL suffix fallthrough.
4. NL run phrases respect local negation (`Do not run the control center tests`).

---

## Human next steps

1. Review draft PR #355
2. Deploy / real-machine accept after merge (not this run)
3. Do not merge until accepted; no installer; no OpenAI Supervisor final; no real-machine actions from Cursor

---

```
HANDOFF FILE: rick/reviews/rick-local-computer-access-stage2a5/RICK_HANDOFF__rick-local-computer-access-stage2a5__run_rick-local-computer-access-stage2a5_cadb674__2026-09-24T12-08-56-000Z.md
HUMAN ATTENTION REQUIRED: YES
CURRENT STAGE: rick-local-computer-access-stage2a5 / WAITING_HUMAN
NEXT ACTION: Human review draft PR #355; do not merge until accepted; no real-machine action until deployed
```
