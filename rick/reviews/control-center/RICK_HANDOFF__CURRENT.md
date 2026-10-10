# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-10T23:16:37Z
CURRENT_STAGE=income-audit-market-analysis
TASK_ID=rt_fd394d4eadaa
ROADMAP_ITEM=income-audit-market-analysis
BRANCH=cursor/rick-income-audit-market-analysis-7eed
BASE=main
GATE_TYPE=PR_MERGE
REQUESTED_ACTION=MERGE_APPROVED_PR
SCOPE=ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD
MERGE_AUTHORIZED=NO
SUPERVISOR_REVIEW=PENDING
NEW_TOOL=NO
```

# Current Status

Audit only. Market-analysis tools already in the repo and Command Center were read. The result is `RickVault/07 Knowledge/Skills/market-analysis.md` (live vault relative path `07 Knowledge/Skills/market-analysis.md`).

Nothing new was built. The three questions from the worker job (source `01 Human/Goals.md`, file not mounted in this checkout):

- What is selling: not answered for the marketplace. Manual Command Center rows work. Control Deck can read one shop's Etsy receipts only when that process already has client id, token, and shop id. Command Center Sync Now does not call that connector and stores revenue as `NOT_AVAILABLE`.
- Trending: `trend_analyze` classifies evidence. The tool defaults to fixture. Live mode is Brave web evidence, not a trend index, and it does not invent growth percents.
- Which videos get views: not answered. Control Deck can read one channel's lifetime view total when an access token is already present. It does not list videos. Command Center stores views as `NOT_AVAILABLE`.

# Exact Bind

The merge gate is published after this commit. Its base is current origin/main. Its head is this commit. The old details-only gate is superseded and must not be posted.

`bound_diff_sha256` is the COMPLETE diff (`git diff --binary --full-index` of `main..HEAD`) stored on the gate ref. It is not copied here, so this commit can stay the bind.

# PR / Branch / Base / HEAD

- Branch: `cursor/rick-income-audit-market-analysis-7eed`
- Base: `main` at current origin/main
- PR number: filled in the PR body after `gh`/forge create. This file stays free of a post-create edit so the gate SHA does not move.

# COMPLETE Artifact Bind

See the gate bundle. Status PENDING. Requested action MERGE_APPROVED_PR. Scope ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD.

# OpenAI Supervisor Review

Runs at freeze. The gate is created only if the supervisor approves.

# Human Decision Gate

Approve in #ricks-approvals merges this pull at the bound head. The note is the audit. It does not build a tool.

# Authorization Status

BUSINESS_OPERATIONS_GATE=CLOSED
LIVE_AUTHORITY_DECISION_D=NOT_AUTHORIZED
AUTHORITY_EXPANSION=NO

# Discord Human Gate

Channel `#ricks-approvals`. discord_message_id stays null here. The PC poll posts the merge gate.

# Merge Receipt

None.

# Post-Merge Verification

Not merged.

# Windows Runtime / Sync

Live RickVault was not mounted (`/mnt/c/Users/falle/OneDrive/Desktop/RickVault` missing). The note is in git so it can be copied after pull:

```powershell
cd "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
git pull
New-Item -ItemType Directory -Force -Path "C:\Users\falle\OneDrive\Desktop\RickVault\07 Knowledge\Skills" | Out-Null
Copy-Item -LiteralPath ".\RickVault\07 Knowledge\Skills\market-analysis.md" -Destination "C:\Users\falle\OneDrive\Desktop\RickVault\07 Knowledge\Skills\market-analysis.md" -Force
```

`sync-hermes.ps1` does not copy this note. Copy-Item is required. If the git checkout is not the Desktop folder, copy from that checkout instead.

# Discord Activation

No activation in this run.

# E2E Proof

Source read of the connectors, Eyes registry, trend tool default, and Command Center `syncProvider`. No live YouTube or Etsy call (no credentials in this environment; a call would not change the finding that Command Center does not use those connectors).

# Tests

No new test. No new tool. Existing smokes were not re-run; behavior of those modules was not changed.

# Authority Walls

No publish, no spend, no new API client, no invented metrics, no supervisor verdict invented.

# Open Blockers

1. Marketplace "what is selling" has no client.
2. No native trend index.
3. No per-video view report, and Command Center does not store the channel total the Control Deck connector can fetch.
4. Income page matrix says analytics/live sync yes for YouTube and merch while `syncProvider` returns `NOT_AVAILABLE`.

# Superseded / Stale Binds

SUPERSEDED_GATE=dhg_b5abe5cf2a5e7735
SUPERSEDED_REASON=wrong scope and stale base
REUSE_FORBIDDEN for that old ref.

# Durable Gate / Execution Receipt

Gate ref only, after publish. No execution receipt. No merge.

# Next Exact Action

The replacement merge gate publishes from this head. Do not post the old details-only ref.

# Commands Michael Must Run

The Copy-Item block under Windows Runtime / Sync, after this PR is on the machine he pulls. He does not need to merge for the note to be readable on the branch.

# Final Closeout

Not closed until the gate ref exists and `bound_head` matches this commit. Merge stays unauthorized.
