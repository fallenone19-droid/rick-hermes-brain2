# RICK HANDOFF — wsl-canonical-control-center-sync-repair

**Stage:** `wsl-canonical-control-center-sync-repair`  
**RunId:** `run_wsl-cc-sync-repair_aa42`  
**Timestamp:** `2026-09-24T17-12-21-000Z`  
**Status:** WAITING_HUMAN (DO NOT MERGE · DO NOT RUN FINAL OPENAI SUPERVISOR YET · DO NOT BUILD INSTALLER · DO NOT SYNC ON REAL MACHINE FROM THIS AGENT)

---

## Report

```
STAGE = wsl-canonical-control-center-sync-repair

BRANCH = cursor/wsl-canonical-cc-sync-repair-aa42
PR_NUMBER = 359

BASE_COMMIT = 0728d67cc59b2955aed63024d5abc3dcb1cf13b3
IMPLEMENTATION_COMMIT = ace302153f2513a546f3ffcc8c725bc641026c45
REMOTE_HEAD = ace302153f2513a546f3ffcc8c725bc641026c45

CONFIRMED_ROOT_CAUSE = sync-hermes only mirrored RICK_RUNTIME_SYNC_MANIFEST.json into /home/omni/rick-canonical-runtime; Sync-ControlCenterFromStaging targeted Windows Desktop only. No WSL canonical control-center payload copy existed, so SYNC_RESULT=PASS while WSL CC stayed on prior PR #357 payload (CONTROL_CENTER_SOURCE_COMMIT=d3b90b7…).

WSL_CANONICAL_CC_COPY_IMPLEMENTED_BEFORE = NO
WSL_CANONICAL_CC_COPY_IMPLEMENTED_AFTER = YES

WSL_CANONICAL_CC_COPY_CALLSITE = Sync-WslCanonicalControlCenterFromStaging in scripts/sync-hermes.ps1 (invoked after Windows CC sync, before runtime manifest write / SYNC_RESULT=PASS)
WSL_CANONICAL_CC_COPY_SOURCE = verified staging control-center (RICK_SYNC_STAGING/control-center via wslpath)
WSL_CANONICAL_CC_COPY_DESTINATION = /home/omni/rick-canonical-runtime/control-center (override RICK_WSL_CANONICAL_RUNTIME)

SYNC_COULD_REPORT_PASS_WITH_STALE_WSL_CC_BEFORE = YES
EXPECTED = YES

SYNC_CAN_REPORT_PASS_WITH_STALE_WSL_CC_AFTER = NO
EXPECTED = NO

DEPLOYED_MANIFEST_UPDATED_AFTER_PAYLOAD_COPY = YES

CANONICAL_RUNTIME_DATA_PRESERVED = YES
CANONICAL_RUNTIME_SECRETS_PRESERVED = YES

WINDOWS_RUNTIME_GIT_PULL_AVAILABLE = NO
EXPECTED = NO

NEW_AUTHORITY_ADDED = NO
EXPECTED = NO

PR358_PROVENANCE_FIX_PRESERVED = YES
PR357_HISTORY_FIX_PRESERVED = YES
PR356_TIMEOUTS_PRESERVED = YES
PR354_CHAT_UX_PRESERVED = YES

ZERO_TEST_PASS_ISSUE_FIXED = NO
EXPECTED = NO

FOCUSED_SYNC_TESTS = PASS (8/8 wsl-canonical-cc-sync-repair + smoke:wsl-canonical-cc-sync-repair)
RUNTIME_SYNC_REGRESSION = PASS (runtime-sync-repair.test.js)
PR358_PROVENANCE_REGRESSION = PASS (rick-chat-diagnostic-provenance.test.js)
HISTORY_REGRESSION = PASS (rick-chat-history-window.test.js)
CHAT_UX_REGRESSION = PASS (rick-chat-ux-lifecycle.test.js)
TIMEOUT_REGRESSION = PASS (rick-chat-provider-timeout.test.js)
STAGE2A_REGRESSION = PASS (116/116 local-actions-stage2a*)
FULL_CONTROL_CENTER_TESTS = PASS (319/319)
DESKTOP_TESTS = PASS (113/113)

CANONICAL_SLICE_A_SMOKE = PASS on sync/PS51 (T02c ACTIVE-PHASE naming FAIL pre-existing; 44/45)
CANONICAL_SLICE_A2_SMOKE = PASS (24/24)
CANONICAL_SLICE_A2_WSL_TRANSPORT = PASS (27/27)
CANONICAL_SLICE_A2_WSL_NATIVE = PASS (35/35)
CANONICAL_SLICE_A3_SMOKE = PASS on sync/PS51 (T11 layout "/runtime-sync" FAIL pre-existing; 56/57)
DISCORD_IDENTITY_SYNC_SMOKE = PASS

CODE_COMPLETE = YES

OPENAI_SUPERVISOR_RUN = NO
MERGED = NO
INSTALLER_BUILT = NO
REAL_MACHINE_ACTIONS_EXECUTED = NO

NEXT_STEP = final OpenAI Supervisor review
```

---

## Trace (pre-repair)

1. `rick-canonical-sync.ps1` — verify origin/main SHA; `git archive` staging export (includes `control-center/lib`, etc.)
2. staged `sync-hermes.ps1` — install Hermes + Windows Desktop destination
3. `Sync-ControlCenterFromStaging` — Windows only: `$WindowsRuntime\control-center`
4. Write `RICK_RUNTIME_SYNC_MANIFEST.json` to Windows + Hermes
5. Mirror **manifest only** to `/home/omni/rick-canonical-runtime/RICK_RUNTIME_SYNC_MANIFEST.json`
6. Print `SYNC_RESULT = PASS`

**WSL_CANONICAL_CC_COPY_IMPLEMENTED = NO** (no callsite refreshed `.../control-center` payload).

Why manifest updated while CC stayed stale: step 5 wrote the sync manifest; steps 3–4 never touched WSL canonical `control-center/`. Desktop installer `runtime-payload.js` is a separate deploy path and was not part of this sync.

---

## Repair

- Added `Sync-WslCanonicalControlCenterFromStaging` (staging → WSL canonical CC; preserve data/node_modules/logs/.env*; atomic stage+promote via bash script file, no `bash -lc`)
- Write `CONTROL_CENTER_DEPLOYED_MANIFEST.json` after payload with `CONTROL_CENTER_SOURCE_COMMIT =` verified export commit
- `Verify-FinalCanonicalSync` gate before `SYNC_RESULT=PASS` (Windows/Hermes/WSL manifests + deployed CC commit + required files + sample hashes + data dir)
- WSL runtime manifest mirror fail-closed
- Helper: `control-center/lib/wsl-canonical-cc-sync.js` (+ TS re-export)
- Focused tests + `smoke:wsl-canonical-cc-sync-repair`

---

## Walls

- BUSINESS_OPERATIONS_GATE = CLOSED
- LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
- AUTHORITY_EXPANSION = NO
- GIT_PULL_ALLOWED_IN_WINDOWS_RUNTIME = NO
- Discord = NOT_ACTIVATED
- Night Shift stale session = UNTOUCHED

---

## STOP

DO NOT MERGE. DO NOT run final OpenAI Supervisor yet. DO NOT install/restart/sync on the real machine from this cloud agent.
