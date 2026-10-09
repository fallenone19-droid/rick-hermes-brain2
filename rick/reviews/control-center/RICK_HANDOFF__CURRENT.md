# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-09T16:50:00Z
CURRENT_STAGE=RICK_GATES_POLL_PS51_FIX
BRANCH=cursor/rick-gates-poll-ps51-fix-693d
BASE=main
WALLS=BOG_CLOSED Decision_D=NOT_AUTHORIZED HOURLY_UNATTENDED_POLLING=OFF
LAND_WITHOUT_APPROVED_GATE=FORBIDDEN
```

# Current Status

PR453: fix `rick-gates-ref-poll.ps1` for PS 5.1 + planner ignore non-PR/APPROVED/CONSUMED.

1. `-InstallSchedule`: query before delete; missing task not fatal; create with `-WindowStyle Hidden` + `/RL LIMITED`
2. WSL invoke: write `rick-gates-ref-poll-runner.sh` (LF, UTF-8 no BOM) and `wsl.exe -e bash <file>`; fail closed on non-zero (no false PASS)
3. Planner: ignore non-PR / APPROVED / CONSUMED → `NO_PENDING_GATE_READY` → `PASS_NOTHING_PENDING`
4. Scheduled task runs hidden (no window flash)

# Superseded / Consumed

| Gate | Note |
| --- | --- |
| `dhg_e6ddd6e02a436370` | PR452 CONSUMED. REUSE_FORBIDDEN. |
| `dhg_9c9e06ec0120dc62` / `dhg_5b2d97bd7744db85` | SUPERSEDED / CONSUMED. REUSE_FORBIDDEN. |

# Exact Bind

(filled externally at freeze — base must equal `origin/main` = `cabde6d1…`)

# Next Exact Action

Freeze → Supervisor → new gate → `refs/rick-gates/<id>` → Michael posts via ref script (last INLINE) → Approve → PC merge → then re-run `-InstallSchedule`. Next gate after land = Approve-only test.

# Authorization Status

WAITING_FREEZE → WAITING_HUMAN. Never land without Approve.
