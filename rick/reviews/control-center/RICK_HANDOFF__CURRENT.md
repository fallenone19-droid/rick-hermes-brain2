# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-12T13:15:00Z
CURRENT_STAGE=APP_IN_APP_ALERTS_WAITING_HUMAN
ROADMAP_ITEM=app-in-app-alerts
TASK_ID=rt_f99d236b5126
BRANCH=cursor/rick-app-in-app-alerts-21c1
BASE=main
PR=528
PR_URL=https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/528
GATE_ID=PENDING
GATE_STATUS=WAITING_HUMAN
GATE_TYPE=PR_MERGE
MERGE_AUTHORIZED=NO
```

# Current Status

Fresh branch from `origin/main` after the dead-end in-app alerts pull requests were closed.

Phone approvals and urgent problems now land in a Hermes inbox (`rick-app-alerts/inbox.json`) instead of ntfy. `scripts/rick-ntfy-watch.mjs` writes that inbox; `control-center/lib/app-alerts.js` and `/api/app/v1/alerts` serve shaped rows to the Rick Android app. The watch service polls every two minutes, shows notifications, and opens the right screen (`Approvals`, `Stop`, `Alerts`). Android `versionCode` is 2.

**Protected paths not edited (worker rule):** `scripts/rick-sentinel.ps1`, `scripts/rick-permanent-watchdog.ps1`, `scripts/sync-hermes.ps1`. Sentinel urgent pushes may still use ntfy until a separate protected-path job queues inbox rows. Canonical sync archive includes `rick-app-alerts.mjs`; Hermes desktop sync list still needs `sync-hermes.ps1` when that path is open.

# Tests

- `node --test control-center/test/app-api.test.js` — 5/5 pass
- `node scripts/rick-app-alerts-smoke.mjs` — PASS
- `node scripts/rick-ntfy-push-smoke.mjs` — PASS

# Next Exact Action

Review and merge the pull request when ready. On Windows after merge: canonical sync, rebuild/install Rick-2.apk if you ship a new binary, and confirm alerts appear in the app without ntfy.

# Commands Michael Must Run

After merge on `origin/main`:

```powershell
powershell -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\Rick\rick-canonical-sync.ps1"
cd "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
powershell -ExecutionPolicy Bypass -File .\scripts\sync-hermes.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\rick-status.ps1
```

Install `Rick-2.apk` from OneDrive when the release folder is updated.

```
CANONICAL_HANDOFF_FILE: rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
HUMAN ATTENTION REQUIRED: YES
CURRENT STAGE: APP_IN_APP_ALERTS_WAITING_HUMAN
NEXT ACTION: Review the in-app alerts pull request and merge when approved.
```

## Superseded

SUPERSEDED as the top of this file. Previous active run was `cc-bak-cleanup` (PR 508). History below that block is unchanged archive.
