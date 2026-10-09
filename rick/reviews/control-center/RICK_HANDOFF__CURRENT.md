# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-09T17:20:00Z
CURRENT_STAGE=RICK_GATES_SUPERSEDE_SAFETY
BRANCH=cursor/rick-gates-supersede-safety-693d
BASE=main
WALLS=BOG_CLOSED Decision_D=NOT_AUTHORIZED HOURLY_UNATTENDED_POLLING=OFF
LAND_WITHOUT_APPROVED_GATE=FORBIDDEN
```

# Current Status

PR454: safety for rick-gates poll/planner + short InstallSchedule TR + activate output capture.

1. Delete superseded/consumed `refs/rick-gates/*` on Origin; poll/planner mark SUPERSEDED (STALE) when PR merged/closed, tip drift, or base ≠ origin/main — never leave PENDING
2. Dedupe gate_ids; batch Discord dispatch stays OFF (`BATCH_DISPATCH_ENABLED=false`)
3. InstallSchedule: short `/TR` via `%LOCALAPPDATA%\hermes\rick-gates-ref-poll-launch.vbs`
4. Post-approve auto-sync: capture live-activate stdout/stderr (no empty exit=2)

Deleted from Origin (REUSE_FORBIDDEN): `dhg_5fe530b33419a273`, `dhg_9c9e06ec0120dc62`, `dhg_5b2d97bd7744db85`, `dhg_e6ddd6e02a436370`, `dhg_845078f0e1933c11`.

# Exact Bind

(filled externally at freeze — base must equal `origin/main` = `3cd2279e…`)

# Next Exact Action

Freeze → Supervisor → new gate → `refs/rick-gates/<id>` → Michael posts via ref script → Approve → Rick PC-merges (like PR453) → re-run `-InstallSchedule`.

# Authorization Status

WAITING_FREEZE → WAITING_HUMAN. Never land without Approve.
