# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-09T12:55:00Z
CURRENT_STAGE=PC_MERGE_WAKE_FIXES
BRANCH=cursor/pc-merge-wake-fixes-693d
BASE=main
WALLS=BOG_CLOSED Decision_D=NOT_AUTHORIZED HOURLY_UNATTENDED_POLLING=OFF
LAND_WITHOUT_APPROVED_GATE=FORBIDDEN
```

# Current Status

Post-PR448 wake/PC-merge fixes: origin bin pin, merge-report stderr/exit, draft publish, auto-dispatch wake worktree + PASS_NOTHING_PENDING, same-wake auto-sync after PC merge.

# Behavior

| Fix | Behavior |
| --- | --- |
| Origin bin | `RICK_ORIGIN_BIN` pin; default `/home/omni/.local/bin/origin`; wake exports it |
| Merge report | `origin_exit_code` + `origin_stderr` + `origin_bin` on CC report |
| Draft | Publish before gate mint when origin available; PC merge always publishes first |
| Auto-dispatch | Planner from `.rick-controller-wake-run`; no pending → `PASS_NOTHING_PENDING` |
| Post-merge | Same wake queues + drains post-approve auto-sync → CONSUMED without manual sync |

# Authority Walls

BOG CLOSED · Decision D NOT_AUTHORIZED · HOURLY_UNATTENDED_POLLING=OFF · No land without Discord Approve

# Next Exact Action

Freeze → Supervisor → publish PR (not draft) → mint gate → FULL INLINE → Michael Approve → PC wake merges alone (test).
