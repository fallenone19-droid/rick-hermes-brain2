# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-09T18:00:00Z
CURRENT_STAGE=GATES_POLL_DISPATCH_PACKAGING
BRANCH=cursor/gates-poll-dispatch-packaging-693d
BASE=main
WALLS=BOG_CLOSED Decision_D=NOT_AUTHORIZED HOURLY_UNATTENDED_POLLING=OFF
LAND_WITHOUT_APPROVED_GATE=FORBIDDEN
APPROVE_ONLY_RETEST=YES
INLINE_DISPATCH=FORBIDDEN
```

# Current Status

PR455 Approve-only failed at Discord dispatch (materialized PENDING, never posted). This PR fixes three root causes; **this PR's gate is the Approve-only retest**.

1. **Hermes scripts pack** — sync + InstallSchedule install `rick-gates-ref-poll.ps1`, `rick-discord-auto-dispatch-gates.ps1`, `rick-discord-auto-dispatch-planner-wsl.sh`, `rick-discord-human-gate-live-dispatch.ps1` into `%LOCALAPPDATA%\hermes\scripts\`; poll also looks up Desktop runtime
2. **PENDING retry** — `AUTO_DISPATCH_NEEDED=YES` when any PENDING PR_MERGE gate has `discord_message_id=null` (not only newly materialized)
3. **Rolling logs** — scheduled launcher redirects stdout/stderr to `%LOCALAPPDATA%\hermes\rick-gates-ref-poll-logs\poll-<stamp>.log` + `LATEST.log`

# Exact Bind

(filled at freeze)

# Authorization Status

WAITING_FREEZE → WAITING_SUPERVISOR → WAITING_HUMAN.

# Next Exact Action

Freeze → Supervisor → mint → publish `refs/rick-gates/<id>` only → PC poll posts to #ricks-approvals → Michael Approves only.

# Superseded / Stale

PR455 gate `dhg_00bae06704182a57` — Michael posting via ref script this one time (manual). New gate on this PR is the retest.
