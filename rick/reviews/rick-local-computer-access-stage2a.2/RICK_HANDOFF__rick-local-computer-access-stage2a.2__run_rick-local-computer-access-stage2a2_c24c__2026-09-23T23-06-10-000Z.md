# RICK HANDOFF — rick-local-computer-access-stage2a.2

**Stage:** `rick-local-computer-access-stage2a.2`  
**RunId:** `run_rick-local-computer-access-stage2a2_c24c`  
**Timestamp:** `2026-09-23T23-06-10-000Z`  
**Status:** `WAITING_HUMAN` (DO NOT MERGE · DO NOT BUILD INSTALLER · DO NOT RUN FINAL OPENAI SUPERVISOR · DO NOT EXECUTE REAL-MACHINE ACTIONS)

---

## Report

```
PR_NUMBER = (pending create)
BRANCH = cursor/rick-local-computer-access-stage2a2-param-routing-c24c
BASE_MAIN = 974aaf131fe9277712f7c1fe555848da4d761d15
CURRENT_HEAD = (pending commit)

ROOT_CAUSE =
  tryLocalActionChatAnswer always called executeLocalAction with
  validatedParams: {} after Stage 2A.1 exact actionId match.
  matchLocalActionIntent returned only {actionId, authorityClass, source}.
  No schema-aware chat param parser existed, so target never reached
  actionFileSha256 → TARGET_REQUIRED (broker fail-closed correctly).

FILE_SHA256_EXPECTED_PARAMS = target | relative | path (catalog paramKeys)
VALIDATED_PARAMS_ROUTING_FIXED = YES
WINDOWS_PATH_PRESERVED = YES
UNKNOWN_PARAMETER_REJECTED = YES
DUPLICATE_PARAMETER_REJECTED = YES

FILE_SHA256_ROOT_POLICY_CHANGED = NO
SECRET_POLICY_CHANGED = NO
NEW_ALLOWED_ROOTS = NONE
NEW_ACTIONS_ADDED = NO
NEW_AUTHORITY_ADDED = NO

ARBITRARY_POWERSHELL_AVAILABLE = NO
ARBITRARY_SHELL_AVAILABLE = NO
MODEL_GENERATED_SHELL_EXECUTABLE = NO

FILES_CHANGED =
  control-center/lib/local-actions/params.js (new)
  control-center/lib/local-actions/chat.js
  control-center/test/local-actions-stage2a2-param-routing.test.js (new)
  rick/reviews/rick-local-computer-access-stage2a.2/RICK_HANDOFF__* (this file)
```

---

## Fix summary

- Schema-aware extraction of registered param keys only (`params.js`)
- Supports `validatedParams:` / `target = <path>` forms
- Forbidden / unknown / duplicate conflicting keys fail closed
- Path-like `target` values mapped to broker `path` param
- Approved Rick Windows paths → existing WSL mount representation only
- Handler / root / secret policy untouched

## Human next steps

1. Review draft PR — DO NOT MERGE yet  
2. Do NOT build installer  
3. Do NOT run final OpenAI supervisor yet  
4. Do NOT execute real-machine Stage 2A actions from this agent  

HANDOFF FILE: rick/reviews/rick-local-computer-access-stage2a.2/RICK_HANDOFF__rick-local-computer-access-stage2a.2__run_rick-local-computer-access-stage2a2_c24c__2026-09-23T23-06-10-000Z.md  
HUMAN ATTENTION REQUIRED: YES  
CURRENT STAGE: rick-local-computer-access-stage2a.2 / WAITING_HUMAN  
NEXT ACTION: Human review draft PR; do not merge; do not build; do not run OpenAI supervisor yet  
