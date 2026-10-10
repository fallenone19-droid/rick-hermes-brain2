# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-10T15:40:00Z
CURRENT_STAGE=LAND_CURSOR_LOOP
BRANCH=cursor/land-cursor-loop-693d
PR=478
PR_URL=https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/478
HEAD=3067abe35434bab8eeb06cdf4dcc75a0b7605842
BASE=main
BASE_SHA=656037aa3aec34c5b3c05a8c09b33e30d474fea4
WALLS=BOG_CLOSED Decision_D=NOT_AUTHORIZED HOURLY_UNATTENDED_POLLING=OFF
MERGE_AUTHORIZED=NO
ONE_GATE_AT_A_TIME=YES
```

# Current Status

After a land, Rick picks the next roadmap item and launches one Cursor worker. No chat message is required. The chat phrases `launch cursor`, `please launch cursor`, and `cursor job` stay a manual override.

The key is not in the repo. Michael saves it with the hidden prompt. Until that file exists, the loop prints `LAND_CURSOR_LOOP=SKIP_NO_KEY` and the land still succeeds.

Health shows launches today against a cap of 4, a $20 spend cap, one worker, and a stop after 2 failures. The queue order is nav Coming soon, roadmap view, .bak cleanup, then poll status and log tail.

Proof on a temp ledger: the loop launched `cc-nav-coming-soon` once, the next tick waited while that worker was still active, two failures escalated the task, and the daily cap blocked another launch. No live Cursor API call was made.

# Commands Michael Must Run

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File \\wsl.localhost\Ubuntu\home\omni\rick-dev\scripts\set-cursor-key.ps1
```

Create the key at https://cursor.com/dashboard → API Keys. On Billing, set a hard spend limit of $20.

# Next Exact Action

Approve the gate for PR 478 in #ricks-approvals after it is published. Do not merge from chat.
