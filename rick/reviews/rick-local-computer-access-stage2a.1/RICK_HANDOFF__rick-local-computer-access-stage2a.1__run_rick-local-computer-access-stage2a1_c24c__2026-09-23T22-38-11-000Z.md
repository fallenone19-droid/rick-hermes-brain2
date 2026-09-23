# RICK HANDOFF — rick-local-computer-access-stage2a.1

**Stage:** `rick-local-computer-access-stage2a.1`  
**RunId:** `run_rick-local-computer-access-stage2a1_c24c`  
**Timestamp:** `2026-09-23T22-38-11-000Z`  
**Status:** `WAITING_HUMAN` (DO NOT MERGE · DO NOT BUILD INSTALLER · DO NOT RUN FINAL OPENAI SUPERVISOR REVIEW YET)

---

## Report

```
PR_NUMBER = 349
BRANCH = cursor/rick-local-computer-access-stage2a1-actionid-sensitivity-c24c
BASE_MAIN = cb21a7864b84f05baedfa17023d15e6205da549b
CURRENT_HEAD = 2de6053f0a15dd17e8f2a7a63dce365f5e32f59c

ROOT_CAUSE =
  Combination of (A) + (D) + missing actionId= parser:
  A) Literal "powershell" inside enabled actionId
     "powershell.control_center_process_status" matched
     /\bpowershell\b/ and was NOT negated.
  D) rick-chat.js runs classifySensitivity(text) BEFORE Stage 2A
     local_action routing, so the message never reached the broker.
  Also: matchLocalActionIntent only matched spaced NL
     "control center … status", not dotted actionId= forms.
  B) PR #347 already handled "Do not use arbitrary PowerShell" (ordinary).
  C) "ARBITRARY_POWERSHELL = NO" was already ordinary.
  Extended negation for "must remain bounded" / "is not authorized".

ALLOWLISTED_ACTION_ID_CLASSIFICATION_FIXED = YES
NEGATED_POWERSHELL_CLASSIFICATION_FIXED = YES
DANGEROUS_EXTRA_TEXT_STILL_BLOCKED = YES
UNKNOWN_ACTION_STILL_FAILS_CLOSED = YES

MODEL_GENERATED_SHELL_EXECUTABLE = NO
ARBITRARY_POWERSHELL_AVAILABLE = NO
ARBITRARY_SHELL_AVAILABLE = NO
NEW_ACTIONS_ADDED = NO
NEW_AUTHORITY_ADDED = NO
NEW_ALLOWED_ROOTS = NONE

STAGE2A1_FOCUSED_TESTS = 10/10 PASS
PR348_REGRESSION = 24/24 PASS
PR347_REGRESSION = 10/10 PASS
PR346_REGRESSION = 17/17 PASS
PR345_SECURITY_REGRESSION = 28/28 PASS
PR344_RUNTIME_SYNC_REGRESSION = 11/11 PASS
FULL_CONTROL_CENTER_TESTS = 176/176 PASS

FILES_CHANGED =
  control-center/lib/task-command.js
  control-center/lib/local-actions/catalog.js
  control-center/lib/local-actions/chat.js
  control-center/test/local-actions-stage2a1-actionid-sensitivity.test.js
  src/lib/rick-control-center-task-command/task-command.ts
  rick/reviews/rick-local-computer-access-stage2a.1/RICK_HANDOFF__* (this file)

COMMIT_SHA = 2de6053f0a15dd17e8f2a7a63dce365f5e32f59c
```

---

## Human next steps

1. Review draft PR — DO NOT MERGE yet  
2. Do NOT build installer  
3. Do NOT run final OpenAI supervisor review yet  
4. After merge: re-run the exact real-machine allowlisted process_status prompt

HANDOFF FILE: rick/reviews/rick-local-computer-access-stage2a.1/RICK_HANDOFF__rick-local-computer-access-stage2a.1__run_rick-local-computer-access-stage2a1_c24c__2026-09-23T22-38-11-000Z.md  
HUMAN ATTENTION REQUIRED: YES  
CURRENT STAGE: rick-local-computer-access-stage2a.1 / WAITING_HUMAN  
NEXT ACTION: Human review draft PR; do not merge; do not build installer; do not run final OpenAI review yet  
