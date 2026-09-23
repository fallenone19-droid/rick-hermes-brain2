# RICK HANDOFF — rick-local-computer-access-stage2a

**Stage:** `rick-local-computer-access-stage2a`  
**RunId:** `run_rick-local-computer-access-stage2a_c24c`  
**Timestamp:** `2026-09-23T22-04-54-000Z`  
**Status:** `WAITING_HUMAN` (DO NOT MERGE · DO NOT BUILD/INSTALL WINDOWS APP · DO NOT RUN FINAL OPENAI SUPERVISOR REVIEW YET)

---

## Report

```
PR_NUMBER = 348
BRANCH = cursor/rick-local-computer-access-stage2a-action-broker-c24c
BASE_MAIN = 7d8a3b7f7b09868b5e30b7feb8aa044c16b516db
CURRENT_HEAD = 2165ffbb33930c55c1f250977ec220fcf42776ac

ARCHITECTURE =
  Structured local_action.execute broker under control-center/lib/local-actions/.
  Model supplies actionId + validatedParams only.
  Trusted handlers map to fixed scripts/argv (powershell -File fixed path, npm test,
  npm run desktop:package:win). No -Command, no model shell text, no arbitrary paths.

ACTION_BROKER_IMPLEMENTED = YES

ACTIONS_IMPLEMENTED =
  powershell.rick_canonical_sync          SAFE_LOCAL_OPERATION
  powershell.run_control_center_tests     SAFE_LOCAL_OPERATION
  powershell.build_control_center_installer SAFE_LOCAL_OPERATION
  powershell.copy_verified_installer_to_desktop SAFE_LOCAL_OPERATION
  powershell.control_center_process_status READ_ONLY
  powershell.start_control_center         SAFE_LOCAL_OPERATION
  powershell.restart_control_center       BOUNDED_REPAIR (approval required)
  powershell.file_sha256                  READ_ONLY (Stage 1 roots only)

ACTIONS_DEFERRED =
  git.push_approved_branch (catalog stub only)

GIT_PUSH_CAPABILITY = DEFERRED_STAGE_2B

MODEL_GENERATED_SHELL_EXECUTABLE = NO
EXPECTED = NO

ARBITRARY_POWERSHELL_AVAILABLE = NO
EXPECTED = NO

ARBITRARY_EXECUTABLE_AVAILABLE = NO
EXPECTED = NO

ARBITRARY_SCRIPT_PATH_AVAILABLE = NO
EXPECTED = NO

DIAGNOSTICIAN_EXECUTION_ACCESS = NO
EXPECTED = NO

NEW_ALLOWED_ROOTS = NONE
EXPECTED = NONE

STAGE2A_FOCUSED_TESTS = 24/24 PASS
PR347_REGRESSION = PASS (local-diagnostics-stage1.2-negation-intent)
PR346_REGRESSION = PASS (local-diagnostics-stage1.1-field-routing)
PR345_SECURITY_REGRESSION = PASS (local-diagnostics-stage1)
PR344_RUNTIME_SYNC_REGRESSION = 11/11 PASS
FULL_CONTROL_CENTER_TESTS = 166 pass / 0 fail

FILES_CHANGED =
  control-center/lib/local-actions/** (new broker)
  control-center/lib/local-diagnostics/diagnostician.js
  control-center/lib/rick-chat.js
  control-center/test/local-actions-stage2a.test.js
  rick/reviews/rick-local-computer-access-stage2a/RICK_HANDOFF__* (this file)

COMMIT_SHA = 2165ffbb33930c55c1f250977ec220fcf42776ac
IMPLEMENTATION_SHA = 46ed245a279792160b003a20b1e7f2f6df116352

ISSUES =
  Windows PowerShell actions require real machine / powershell.exe; cloud tests use
  injected trusted runners. Do not treat cloud PASS as Windows live acceptance.

DEFERRED_ITEMS =
  GIT_PUSH_CAPABILITY (Stage 2B)
  Real-machine Windows live acceptance for sync/build/start/restart
  Final OpenAI supervisor review
```

---

## Human next steps

1. Review draft PR — DO NOT MERGE yet  
2. Do NOT build/install the Windows app from this PR yet  
3. Do NOT run final OpenAI supervisor review yet  
4. After merge approval: sync on Windows via trusted canonical bootstrapper only  

```powershell
cd "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
powershell -ExecutionPolicy Bypass -File .\scripts\sync-hermes.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\rick-status.ps1
```

HANDOFF FILE: rick/reviews/rick-local-computer-access-stage2a/RICK_HANDOFF__rick-local-computer-access-stage2a__run_rick-local-computer-access-stage2a_c24c__2026-09-23T22-04-54-000Z.md  
HUMAN ATTENTION REQUIRED: YES  
CURRENT STAGE: rick-local-computer-access-stage2a / WAITING_HUMAN  
NEXT ACTION: Human review draft PR; do not merge; do not build installer; do not run final OpenAI review yet  
