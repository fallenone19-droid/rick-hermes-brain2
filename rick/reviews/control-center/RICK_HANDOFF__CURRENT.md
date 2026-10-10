# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-10T12:50:00Z
CURRENT_STAGE=GATES_POLL_1_MINUTE
BRANCH=cursor/gates-poll-1min-693d
PR=470
URL=https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/470
HEAD=branch tip containing this handoff
BASE=main
BASE_SHA=b95896c651a8b1fc999e0ce33357a11724795d3e
WALLS=BOG_CLOSED Decision_D=NOT_AUTHORIZED HOURLY_UNATTENDED_POLLING=OFF
MERGE_AUTHORIZED=NO
ONE_GATE_AT_A_TIME=YES
```

# Current Status

PR 469 landed. Gate `dhg_a2cc95c3e9ae80f7` is CONSUMED. Main is `b95896c6`. Live Command Center health reports that commit and `codeMatchesSynced=true`.

This branch changes RickGatesRefPoll from every 5 minutes to every 1 minute (`schtasks /SC MINUTE /MO 1`). Sync recreates the existing Windows task at that interval on land. The `scripts/` and `control-center/lib/` copies match. `HOURLY_UNATTENDED_POLLING` stays OFF.

`dhg_9d1abdb2df26102c` was published against `98a5417f` before the sync schedule refresh. That bind is SUPERSEDED / REUSE_FORBIDDEN (`GATE_SUPERSEDED_HEAD_NOT_PR_TIP`). Approve the replacement gate only.

Vault journal, Health Fix, chat that can act, empty nav, roadmap view, and `.bak` cleanup stay ungated until this lands.

# Superseded

PR 469 / `dhg_a2cc95c3e9ae80f7` — LANDED, CONSUMED, REUSE_FORBIDDEN.

# Next Exact Action

Approve the replacement gate for PR 470 in #ricks-approvals. The next gate (vault journal) waits until this lands.
