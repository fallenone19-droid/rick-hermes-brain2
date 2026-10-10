# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-10T23:05:00Z
CURRENT_STAGE=CURSOR_LAUNCHER_FRESH_AGENT
MAIN=61a86e50
PR_479=LANDED nav Coming soon
PR_480=LANDED stamp repair
PR_481=LANDED nightly backups
MERGE_AUTHORIZED=NO
ONE_GATE_AT_A_TIME=YES
```

# Current Status

The launcher was sending every task as a follow-up on the old agent "FAC wake env contract repair" (`bc-d76fcb4f-44a3-4612-8599-9389ed284b54`). A new task now creates its own cloud agent named `rick: <roadmap item>`.

Nav job `wj_255c95027d45` was run `run-8707b655-ddb6-452b-8b8b-33bc001b3467` on that FAC agent, branch `cursor/cc-nav-coming-soon-4b54`, PR 479 (landed). Backups job `wj_c6e48221f42a` was run `run-d5dd0933-4da2-4b16-8051-96ab26fa7e7c` on the same agent, branch `cursor/rick-backups-4b54`, PR 481 (landed). PR 480 was the stamp repair, not the nav task.

The FAC agent's original PR 426 is closed. Older open PRs from that agent stay on their own branches and do not contain the nav or backup files.

# Next Exact Action

Gate this fresh-agent launcher change. The next worker task must show up as its own agent on cursor.com/agents.
