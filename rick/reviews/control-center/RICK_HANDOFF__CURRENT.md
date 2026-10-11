# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-11T00:10:00Z
CURRENT_STAGE=overnight-batch
ROADMAP_ITEM=overnight-batch
BRANCH=cursor/overnight-batch
BASE=main
GATE_TYPE=PR_MERGE
REQUESTED_ACTION=MERGE_APPROVED_PR
SCOPE=ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD
MERGE_AUTHORIZED=NO
```

# Current Status

While approvals are waiting, Rick keeps launching the next queued task whose files do not overlap the open ones. One worker runs at a time. At most three gates wait at once. The daily launch cap is 8. From 22:00 to 07:00 America/New_York the phone gets urgent alerts only. At 07:00 one push lists everything still waiting. After a land, later pending branches rebase onto the new main. A conflict stays an alert. Nothing merges without Michael's Approve.

# Exact Bind

The merge gate is published after this commit. Its base is current origin/main. Its head is this commit.

# Next Exact Action

Publish the overnight-batch gate, then push it to the phone if it is before 22:00.
