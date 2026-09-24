# RICK HANDOFF — rick-command-center-chat-ux-stage1

**Stage:** `rick-command-center-chat-ux-stage1`  
**RunId:** `run_rick-command-center-chat-ux-stage1_56ef`  
**Timestamp:** `2026-09-24T12-18-06-820Z`  
**Status:** `WAITING_HUMAN` (DO NOT MERGE · DO NOT BUILD INSTALLER · DO NOT RUN FINAL OPENAI SUPERVISOR · DO NOT EXECUTE REAL-MACHINE ACTIONS · REAL-MACHINE VISUAL ACCEPTANCE PENDING)

---

## Report

```
PR_NUMBER = 354
BRANCH = cursor/rick-chat-ux-lifecycle-56ef
BASE_MAIN = ae33d1192d002a310dc0a0311dd98c012d0753b6
REMOTE_HEAD = ae33d1192d002a310dc0a0311dd98c012d0753b6

CURRENT_SUBMIT_MECHANISM =
  BEFORE: HTML form method=post action=/chat (full document navigation)
  AFTER:  client preventDefault + POST /api/chat JSON (sendRickChat server path)
          progressive enhancement: form POST /chat remains as no-JS fallback

FULL_PAGE_NAVIGATION_CAUSE =
  Browser navigated on form submit; server awaited sendRickChat then returned
  full HTML via chatPage() — classic synchronous POST lifecycle.

BLANK_FLASH_CAUSE =
  Document teardown during long POST wait + full HTML repaint on response
  (~model/diagnostics/action duration). Not SW HTML cache (SW already skips
  HTML + /api); Electron shell-cache fixes remain intact.

SCROLL_JUMP_CAUSE =
  Fresh full-page render of chat-thread from top with no bottom anchor.

WHY_NO_WORKING_INDICATOR =
  No client submit intercept; page was navigating away during wait.

WHERE_24_SECOND_WAIT_IS_VISIBLE_TO_USER =
  During synchronous navigation wait while sendRickChat blocked on
  Ollama Cloud / long local work — UI showed blank/loading instead of
  in-place acknowledgement.

ASYNC_CHAT_LIFECYCLE_IMPLEMENTED = YES
USER_MESSAGE_IMMEDIATE_RENDER = YES
WORKING_INDICATOR_IMPLEMENTED = YES
FULL_PAGE_FLASH_REMOVED_IN_CODE = YES
SCROLL_ANCHOR_IMPLEMENTED = YES
ERROR_RENDERING_IMPROVED = YES

BACKEND_AUTHORITY_PATH_PRESERVED = YES
SEND_RICK_CHAT_PATH_PRESERVED = YES
CLIENT_AUTHORITY_BYPASS_ADDED = NO
EXPECTED = NO

SECRETS_EXPOSED_TO_RENDERER = NO
EXPECTED = NO

STAGE1_DIAGNOSTICS_PRESERVED = YES
STAGE2A_ACTIONS_PRESERVED = YES
STAGE2A3_ROUTING_PRESERVED = YES

NEW_AUTHORITY_ADDED = NO
GIT_PUSH_CAPABILITY = DEFERRED_STAGE_2B
BUSINESS_OPERATIONS_GATE = CLOSED
LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
AUTHORITY_EXPANSION = NO

LATENCY (measured in this cloud run; truthful — not faked faster model):
  SEND_TO_UI_ACK_MS (browser, local route + artificial 800ms API delay to
    capture working indicator) ≈ 505 (working visible at ack = YES)
  BACKEND_REQUEST_DURATION_MS (local report / multiAgent path, no LLM) ≈ 5–11
  CLIENT_ROUNDTRIP_MS (curl /api/chat local) ≈ 20
  RESPONSE_RENDER_MS = immediate DOM append after JSON (sub-frame)
  NOTE: Real Ollama glm-5.3 turns can still take ~24s backend; UI now
  acknowledges immediately and stays interactive without flash.

CHAT_UX_FOCUSED_TESTS = 13/13 PASS
PR352_REGRESSION = 19/19 PASS (stage2a3-safe-local-routing)
PR351_REGRESSION = night-shift-obs 2/2 PASS + Stage 2A suite coverage PASS
PR350_REGRESSION = 20/20 PASS (stage2a2-param-routing)
PR349_REGRESSION = 10/10 PASS (stage2a1-actionid-sensitivity)
PR348_REGRESSION = 25/25 PASS (stage2a)
PR347_REGRESSION = 10/10 PASS (stage1.2-negation-intent)
PR346_REGRESSION = 17/17 PASS (stage1.1-field-routing)
PR345_REGRESSION = 28/28 PASS (stage1 diagnostics)
PR344_REGRESSION = 14/14 PASS (runtime-sync-repair)
FULL_CONTROL_CENTER_TESTS = 232/232 PASS
DESKTOP_TESTS = 113/113 PASS

FILES_CHANGED =
  control-center/lib/rick-chat.js
  control-center/lib/stage-a-pages.js
  control-center/lib/layout.js
  control-center/server.js
  control-center/public/rick-chat-ux.js
  control-center/public/styles.css
  control-center/test/rick-chat-ux-lifecycle.test.js
  rick/reviews/rick-command-center-chat-ux-stage1/RICK_HANDOFF__* (this file)

COMMIT_SHA = 4de4fa1390b362703c417c743efe696ff9f6753e
IMPL_COMMIT_SHA = 1ad21a326c69b9d6cd7d1b4bcc33bb5ef5d1cd6c
HANDOFF_COMMIT_SHA = e7dfd43573171cb743ed441bb725fa3201656bb6
FINAL_COMMIT_SHA = 4de4fa1390b362703c417c743efe696ff9f6753e

RICK_CHAT_CODE_COMPLETE = YES
RICK_CHAT_REAL_MACHINE_ACCEPTANCE = PENDING

MERGED = NO
INSTALLER_BUILT = NO
REAL_MACHINE_ACTIONS_EXECUTED = NO
```

---

## Human acceptance checklist (real machine after merge/deploy)

Do **not** set `RICK_CHAT_COMPLETE = YES` until Michael verifies on the Windows desktop app:

1. Send a Chat message → user bubble appears immediately  
2. “Rick is working…” visible while waiting  
3. No white / blank full-page flash  
4. Thread stays with newest message (no jump to top)  
5. Reply appears in-place without redrawing the whole app shell  
6. Stage 1 diagnostic Chat still works  
7. Stage 2A action Chat still works  
8. Failure/block replies stay in the conversation  

---

## Sync on Windows (after merge)

```powershell
cd "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
powershell -ExecutionPolicy Bypass -File .\scripts\sync-hermes.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\rick-status.ps1
```

Desktop Control Center still needs the usual deploy/update path for the CC payload — do not build installer in this stage.

---

## End-of-run

```
HANDOFF FILE: rick/reviews/rick-command-center-chat-ux-stage1/RICK_HANDOFF__rick-command-center-chat-ux-stage1__run_rick-command-center-chat-ux-stage1_56ef__2026-09-24T12-18-06-820Z.md
HUMAN ATTENTION REQUIRED: YES
CURRENT STAGE: rick-command-center-chat-ux-stage1 / WAITING_HUMAN
NEXT ACTION: Human review PR #354; merge/deploy; real-machine Chat visual acceptance
```
