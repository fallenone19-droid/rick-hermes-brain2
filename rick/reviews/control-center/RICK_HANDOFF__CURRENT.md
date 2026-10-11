# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-11T00:20:00Z
CURRENT_STAGE=phone-app
ROADMAP_ITEM=rick-phone-tailscale
BRANCH=cursor/phone-app
BASE=main
GATE_TYPE=PR_MERGE
REQUESTED_ACTION=MERGE_APPROVED_PR
SCOPE=ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD
MERGE_AUTHORIZED=NO
```

# Current Status

Command Center accepts connections from this PC and from Tailscale addresses only. A session lasts 12 hours. Eight wrong passwords lock that address for 15 minutes. Home has a kill switch that stops workers, launches, posting, and spending until Michael turns it back on.

# Exact Bind

The merge gate is published after this commit. Its base is current origin/main. Its head is this commit.

# Next Exact Action

Publish the phone-app gate. Michael installs Tailscale on Windows, Ubuntu, and Android before the phone can open Command Center.
