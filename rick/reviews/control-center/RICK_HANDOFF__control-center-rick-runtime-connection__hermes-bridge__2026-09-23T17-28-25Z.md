# RICK HANDOFF — Control Center Rick runtime connection (credential bridge)

**Stage:** `control-center-rick-runtime-connection`  
**Run:** `hermes-credential-bridge-phase2`  
**Timestamp:** `2026-09-23T17-28-25Z`  
**Status:** IMPLEMENTATION COMPLETE · DESKTOP TESTS PASS · pending human Windows verify / merge  
**DO NOT MERGE · DO NOT BUILD INSTALLER · NO OpenAI final review yet**

## Goal

Electron WSL Control Center backend securely inherits `OLLAMA_API_KEY` from Hermes source of truth `%LOCALAPPDATA%\hermes\.env` via child-process env + `WSLENV` (never argv / bash -lc / persisted CC `.env` / renderer).

## Report

```
PR_NUMBER = 340
BRANCH = cursor/cc-rick-runtime-credential-bridge-9f6d
BASE_MAIN = d23319ccb73b94482de68076a2dc114749e26f84
CURRENT_HEAD = b337afa8ea9754d2c8270ef9fc9645e25ce696bf

HERMES_ENV_STATE = FILE_MISSING (cloud agent; Windows LOCALAPPDATA not mounted)
OLLAMA_CREDENTIAL_STATE = FILE_MISSING (this environment)

BRIDGE_IMPLEMENTED = YES
SOURCE_OF_TRUTH = %LOCALAPPDATA%\hermes\.env

SECRET_PERSISTED = NO
SECRET_IN_COMMAND_LINE = NO
SECRET_EXPOSED_TO_RENDERER = NO
SECRET_LOGGED = NO

WSLENV_PRESERVED = YES
WSL_CHILD_INHERITANCE = PASS (unit)

CHAT_CONNECTION_AFTER_BRIDGE = NOT_VERIFIED_ON_WINDOWS_HOST
MODEL_STATUS_AFTER_BRIDGE = NOT_VERIFIED_ON_WINDOWS_HOST

FULL_DESKTOP_TESTS = 112/112 PASS
COMMIT_SHA = b337afa8ea9754d2c8270ef9fc9645e25ce696bf
```

## Files

- `desktop/rick-control-center/src/hermes-credential-bridge.js` (new)
- `desktop/rick-control-center/src/node-runtime.js` (`buildBackendLaunchPlan`)
- `desktop/rick-control-center/src/main.js` (`startBackend` uses plan.env)
- `desktop/rick-control-center/src/secrets-redact.js` (OLLAMA_API_KEY pattern)
- `desktop/rick-control-center/test/hermes-credential-bridge.test.js` (new)
- `desktop/rick-control-center/test/desktop-security-functional.test.js`

## Next

Owner: install/dev-run desktop on Windows with existing Hermes `.env`; confirm Chat/Model leave UNAVAILABLE only when Hermes key absent; CONNECTED when present + provider OK. Then OpenAI final review.

HANDOFF FILE: rick/reviews/control-center/RICK_HANDOFF__control-center-rick-runtime-connection__hermes-bridge__2026-09-23T17-28-25Z.md  
HUMAN ATTENTION REQUIRED: YES  
CURRENT STAGE: control-center-rick-runtime-connection / BRIDGE_IMPLEMENTED_PENDING_WINDOWS_VERIFY  
NEXT ACTION: Open PR; Windows verify Chat READY when Hermes key PRESENT; do not merge yet.
