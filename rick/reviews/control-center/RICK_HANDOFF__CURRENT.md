# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-11T00:30:00Z
CURRENT_STAGE=security-hardening
ROADMAP_ITEM=rick-sec-prompt-injection
BRANCH=cursor/security-hardening
BASE=main
GATE_TYPE=PR_MERGE
REQUESTED_ACTION=MERGE_APPROVED_PR
SCOPE=ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD
MERGE_AUTHORIZED=NO
```

# Current Status

External pages, emails, and messages are labeled as data. Instructions inside them are reported and never followed. A pull request diff that contains a high-confidence secret is refused before the supervisor review. Workers still cannot merge, publish, spend, or send.

# Exact Bind

The merge gate is published after this commit. Its base is current origin/main. Its head is this commit.

# Next Exact Action

Publish this gate. Least privilege tokens, supply-chain pinning, the weekly auditor, and the Discord kill command stay queued after it.
