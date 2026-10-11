# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-11T01:20:00Z
CURRENT_STAGE=close-landed-jobs
ROADMAP_ITEM=income-audit-market-analysis
BRANCH=cursor/close-landed-jobs
BASE=main
GATE_TYPE=PR_MERGE
REQUESTED_ACTION=MERGE_APPROVED_PR
SCOPE=ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD
MERGE_AUTHORIZED=NO
```

# Current Status

A consumed merge gate closes the running worker job that produced that pull request. The match is the pull request number, the branch, or the task id. The phone does not ask for a new approval when that pull request already landed. An alert is sent only after the same problem is seen twice, and a recovered message only after it stays clear twice.

# Exact Bind

The merge gate is published after this commit. Its base is current origin/main. Its head is this commit.

# Next Exact Action

Publish this gate. The market-analysis job is closed as succeeded, and the next ready task can launch.
