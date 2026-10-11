# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-11T00:26:00Z
CURRENT_STAGE=healthchecks-watchdog
ROADMAP_ITEM=rick-healthchecks-deadman
BRANCH=cursor/healthchecks-watchdog
BASE=main
GATE_TYPE=PR_MERGE
REQUESTED_ACTION=MERGE_APPROVED_PR
SCOPE=ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD
MERGE_AUTHORIZED=NO
```

# Current Status

A permanent watchdog pings healthchecks.io every five minutes and then runs the phone-alert watch. If the ping stops, healthchecks.io tells Michael. The ping URL stays in the Hermes env file and is never printed.

# Exact Bind

The merge gate is published after this commit. Its base is current origin/main. Its head is this commit.

# Next Exact Action

Publish this gate. Michael creates the healthchecks.io check and saves the ping URL with set-healthchecks.ps1, then installs the watchdog schedule.
