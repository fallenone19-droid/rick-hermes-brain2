# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-13T19:30:00Z
CURRENT_STAGE=APP_UPDATE_CHECK_PROOF_WAITING_HUMAN
ROADMAP_ITEM=app-update-check-proof
TASK_ID=rt_26527c3fea67
BRANCH=cursor/rick-app-update-check-proof-74c7
BASE=main
PR=542
PR_URL=https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/542
GATE_ID=PENDING
GATE_STATUS=WAITING_HUMAN
GATE_TYPE=PR_MERGE
MERGE_AUTHORIZED=NO
```

# Current Status

Rick phone app Home checks `/api/app/v1/update?versionCode=` on load and shows a plain install prompt when Command Center has a newer signed `Rick-<n>.apk`. Release APKs are read from `RICK_APP_RELEASE_DIR` or, by default, `%LOCALAPPDATA%\\hermes\\rick-android-release`. Download verifies SHA-256 and matching signer before opening the Android package installer.

# Tests

- `node --test control-center/test/app-api.test.js` — includes update offer, default release dir, and authenticated update + release download
- `node scripts/rick-app-update-check-smoke.mjs` — PASS

# Next Exact Action

Review and merge the pull request when ready. On Windows after merge: drop `Rick-<n>.apk` into the Hermes release folder (or set `RICK_APP_RELEASE_DIR`), sync Hermes, and confirm Home shows the install prompt on the phone.

# Commands Michael Must Run

After merge on `origin/main`:

```powershell
powershell -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\Rick\rick-canonical-sync.ps1"
cd "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
powershell -ExecutionPolicy Bypass -File .\scripts\sync-hermes.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\rick-status.ps1
```

Place newer APKs at `%LOCALAPPDATA%\hermes\rick-android-release\Rick-<versionCode>.apk` (same signing key as the installed app).

```
CANONICAL_HANDOFF_FILE: rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
HUMAN ATTENTION REQUIRED: YES
CURRENT_STAGE: APP_UPDATE_CHECK_PROOF_WAITING_HUMAN
NEXT ACTION: Review the app update check proof pull request and merge when approved.
```

## Superseded

SUPERSEDED as the top of this file. Previous active run was `app-in-app-alerts` (PR 528). History below that block is unchanged archive.
