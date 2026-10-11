# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-11T00:50:00Z
CURRENT_STAGE=sync-instruction-scripts
ROADMAP_ITEM=rick-healthchecks-deadman
BRANCH=cursor/sync-instruction-scripts
BASE=main
GATE_TYPE=PR_MERGE
REQUESTED_ACTION=MERGE_APPROVED_PR
SCOPE=ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD
MERGE_AUTHORIZED=NO
```

# Current Status

Sync copies every script named in `scripts/RICK_INSTRUCTION_SCRIPTS.txt` onto the Desktop runtime and into Hermes scripts. If one is missing, sync stops with `INSTRUCTION_SCRIPT_NOT_INSTALLED` instead of printing `SYNC_RESULT=PASS`.

Live activation re-reads the identity file before it promotes a commit. If a newer sync replaced that file, the older activation stops with `IDENTITY_SUPERSEDED` and does not stamp the previous commit as current.

# Exact Bind

The merge gate is published after this commit. Its base is current origin/main. Its head is this commit.

# Next Exact Action

After this lands and syncs, Michael reruns phone-setup.ps1. To choose a new Command Center password he runs set-cc-password.ps1. The existing password cannot be displayed.
