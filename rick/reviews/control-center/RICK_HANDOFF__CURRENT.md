# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-09T13:10:00Z
CURRENT_STAGE=AUTO_DISPATCH_PLANNER_EVIDENCE
BRANCH=cursor/auto-dispatch-planner-evidence-693d
BASE=main
WALLS=BOG_CLOSED Decision_D=NOT_AUTHORIZED HOURLY_UNATTENDED_POLLING=OFF
LAND_WITHOUT_APPROVED_GATE=FORBIDDEN
```

# Current Status

PR450: fix auto-dispatch PLANNER_FAILED (empty detail) after PR449. Root cause = `tsx -e` top-level await under cjs eval; stderr not captured. Also UTF-8 BOM on startup-reconcile JSON.

# Root Cause

| Finding | Detail |
| --- | --- |
| Failure mode | `tsx -e` + top-level await → `Top-level await is currently not supported with the "cjs" output format` |
| Why empty detail | PowerShell `& wsl ...` did not capture WSL stderr into `$planJson` |
| Worktree | After lock release / post-merge, WT may lag origin/main or lose node_modules link — now refresh+relink |

# Fix

1. Planner CLI script (not `tsx -e`) + stderr/exit evidence JSON + CC report
2. Refresh wake worktree to origin/main before planner; re-link deps cache
3. No pending → `AUTO_DISPATCH=PASS_NOTHING_PENDING`
4. startup-reconcile JSON via `UTF8Encoding($false)` WriteAllText (no BOM)

# Authority Walls

BOG CLOSED · Decision D NOT_AUTHORIZED · HOURLY_UNATTENDED_POLLING=OFF · No land without Discord Approve

# Next Exact Action

Sync Desktop → INLINE → Approve → PC wake must merge + sync + CONSUMED alone (real test).
