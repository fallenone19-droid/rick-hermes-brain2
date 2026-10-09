# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-10T13:40:00Z
CURRENT_STAGE=HEALTH_FIX
BRANCH=cursor/health-fix-next-693d
PR=pending
HEAD=branch tip containing this handoff
BASE=main
BASE_SHA=0df5cdc095c0929252dc6ca6df09326a07bfe5ab
WALLS=BOG_CLOSED Decision_D=NOT_AUTHORIZED HOURLY_UNATTENDED_POLLING=OFF
MERGE_AUTHORIZED=NO
ONE_GATE_AT_A_TIME=YES
```

# Current Status

PR 472 landed on `0df5cdc0`. Discord is ACTIVE_VERIFIED_CURRENT. PR 471 is reconciled. The vault journal works for the auto block and `09 History/Lands.md`.

This branch adds Health Fix: NONE when the listener is up, probe once when it is installed but down, install then probe when it is not installed. The Fix button is shown only when a fix would run. POST `/health/fix` checks CSRF. MERGE=NO.

# Next Exact Action

Approve this branch's gate in #ricks-approvals.
