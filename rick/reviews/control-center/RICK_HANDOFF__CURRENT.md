# Rick handoff

CANONICAL_HANDOFF_FILE: rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
OWNER: MICHAEL
CURRENT_STAGE: WAITING_SUPERVISOR
ROADMAP_ITEM: cc-page-audit-polish
TASK_ID: rt_774bca118e8c
MERGE_AUTHORIZED: NO
HUMAN ATTENTION REQUIRED: NO

## Current Status

Command Center pages read the reconciler. Live Operations shows the current worker, the next queued job, the last land, and gates waiting on Michael. Older controller text sits under Details. Night Shift, the old team roster, and the old event stream are archived. Phone layout stays one column, and the footer art does not cover buttons. The live server must run main, not a hot-patch. This branch is not merged.

## Exact Bind

- Branch: `cursor/cc-pages-from-reconciler`
- Base: `main` at `18868f50` (pull request 503)
- Gate `dhg_6cb68b7f096b63ce` is SUPERSEDED. It is bound to `215959eb`, which does not include the phone tap fix. Do not approve that gate.
- This pull request is not merged.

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
