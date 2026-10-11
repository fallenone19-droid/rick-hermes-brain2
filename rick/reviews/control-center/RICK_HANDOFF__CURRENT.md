# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-11T00:35:00Z
CURRENT_STAGE=tailscale-listen
ROADMAP_ITEM=rick-phone-tailscale
BRANCH=cursor/tailscale-listen
BASE=main
GATE_TYPE=PR_MERGE
REQUESTED_ACTION=MERGE_APPROVED_PR
SCOPE=ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD
MERGE_AUTHORIZED=NO
```

# Current Status

The logon keepalive starts Command Center on 0.0.0.0:8788 so a Tailscale address can reach it. Health checks from this PC still use 127.0.0.1. Every other address is still refused.

# Exact Bind

The merge gate is published after this commit. Its base is current origin/main. Its head is this commit.

# Next Exact Action

Publish this gate. Michael installs Tailscale on Windows, Ubuntu, and Android, then opens Command Center at the Tailscale address.
