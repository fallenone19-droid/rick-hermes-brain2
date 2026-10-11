# Rick handoff

CANONICAL_HANDOFF_FILE: rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
OWNER: MICHAEL
CURRENT_STAGE: WAITING_HUMAN
ROADMAP_ITEM: cc-roadmap-view
TASK_ID: rt_9e11c0b6ddf9
MERGE_AUTHORIZED: NO
HUMAN ATTENTION REQUIRED: YES

## Current Status

The Control Center Roadmap page groups the durable task ledger. Running, Waiting on you, and Next stay visible. Blocked, retry, stopped, done, and unknown states appear when those tasks exist. This run is waiting for a human merge decision.

## Exact Bind

- Branch: `cursor/rick-cc-roadmap-view-3cc2`
- Base: `main`
- HEAD: `12be1cbe8b9e7a1201e18a96b47c1af3a0135f71` (implementation). The handoff commit follows this bind and does not change the feature.
- PR: https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/503

## Superseded/Stale Binds

- ROADMAP_ITEM `cc-health-fix-button` / PR 502: SUPERSEDED for this handoff. That Health Fix run is already on main. REUSE_FORBIDDEN for cc-roadmap-view.

## What landed

- `/roadmap` renders `control-center/lib/roadmap-view.js`.
- Tasks are grouped and sorted by priority.
- The page is read only. It has no approve, merge, or launch control.
- Secret-like titles and notes render as `redacted`.
- A repo fallback ledger stays labeled NOT LIVE.

## Tests

PASS: `control-center` `node --test test/roadmap-view.test.js`.

The page test logged in, checked Running / Waiting / Blocked sections, confirmed a secret note stayed off the page, and confirmed POST `/roadmap` does not succeed.

## Authority Walls

- MERGE_AUTHORIZED: NO
- APPROVE_AUTHORIZED: NO
- The Roadmap page does not write the task ledger.
- No secrets are written into the page.

## Open Blockers

None in this repo. Windows runtime will not show the grouped page until Michael syncs.

## Next Exact Action

Michael reviews PR 503. This agent does not merge.

## Commands Michael Must Run

After merge, from the Desktop folder (sync only, not the git checkout):

```powershell
cd "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
powershell -ExecutionPolicy Bypass -File .\scripts\sync-hermes.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\rick-status.ps1
```

Then open Roadmap at `http://127.0.0.1:8788/roadmap`.

## Final Closeout

Not closed. WAITING_HUMAN. MERGE_AUTHORIZED=NO.
