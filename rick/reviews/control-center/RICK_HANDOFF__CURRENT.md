# Rick handoff

CANONICAL_HANDOFF_FILE: rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
OWNER: MICHAEL
CURRENT_STAGE: WAITING_HUMAN
ROADMAP_ITEM: cc-health-fix-button
TASK_ID: rt_042387aca4b6
MERGE_AUTHORIZED: NO
HUMAN ATTENTION REQUIRED: YES

## Current Status

Health Fix buttons are implemented on the Control Center Health page. Poll status, the log tail, and loop-doctor status are on that same page. This run is waiting for a human merge decision.

## Exact Bind

- Branch: `cursor/rick-cc-health-fix-button-bfa1`
- Base: `main`
- HEAD: `f159d6ee8799cbf3ba9926741cf45fc3b1576a73` (implementation). The handoff commit follows this bind and does not change the feature.
- PR: https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/502

## Superseded/Stale Binds

- ROADMAP_ITEM `worker-pr-500` / PR 500: SUPERSEDED for this handoff. That money-ledger run is not this task. REUSE_FORBIDDEN for cc-health-fix-button.

## What landed

- Fix buttons for Discord identity, gate poll, sync, workers, and keepalive.
- Each button runs one fixed script. No merge. No approve. Unknown targets do not spawn.
- Poll status from `rick-gates-ref-poll/HEARTBEAT.json`.
- Log tail from the poll, loop-doctor, and keepalive logs. Secret lines are dropped.
- Loop-doctor status from `rick-loop-doctor/state.json` and its log.
- Worker reconcile script is in the canonical sync archive and the Hermes script pack.

## Tests

PASS: `control-center` `node --test` for `test/health-fix.test.js`, `test/health-ops-status.test.js`, `test/health-fix-page.test.js`.

The page test logged in, checked the five buttons, poll status, log tail, and loop doctor, and confirmed secret lines stay off the page.

## Authority Walls

- MERGE_AUTHORIZED: NO
- APPROVE_AUTHORIZED: NO
- The runtime sync page stays read-only. This Health Fix is not a Force Resync control on that page.
- No secrets are written into the page or the fix result.

## Open Blockers

None in this repo. Windows runtime will not show the new buttons until Michael syncs.

## Next Exact Action

Michael reviews PR 502. This agent does not merge.

## Commands Michael Must Run

After merge, from the Desktop folder (sync only, not the git checkout):

```powershell
cd "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
powershell -ExecutionPolicy Bypass -File .\scripts\sync-hermes.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\rick-status.ps1
```

Then open Health at `http://127.0.0.1:8788/health` and use a Fix button only for the row that is down.

## Final Closeout

Not closed. WAITING_HUMAN. MERGE_AUTHORIZED=NO.
