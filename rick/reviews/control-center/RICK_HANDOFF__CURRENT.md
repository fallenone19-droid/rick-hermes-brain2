# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
ONE_CANONICAL_MARKDOWN_HANDOFF_FILE=YES
STAGE_ID=autonomous-roadmap-execution-mvp-discord-human-gate
RUN_ID=slice-b-discord-transport-not-git-authority
UPDATED_AT=2026-10-03T22-15-00Z
OBJECTIVE=SLICE_B_FINAL_ARCHITECTURE_REPAIR_WINDOWS_DISCORD_TRANSPORT_NOT_GIT_AUTHORITY
CURRENT_STAGE=WAITING_SUPERVISOR
```

# Current Status

```
RESULT=ARCHITECTURE_REPAIR_IMPLEMENTED_AWAITING_SUPERVISOR
ROOT_CAUSE=WINDOWS_LIVE_DISPATCH_HARD_REQUIRED_PROVIDER_GIT_REVALIDATION_BEFORE_DISCORD_POST
REPAIR=PRE_DISPATCH_DURABLE_ONLY_POST;_PREMERGE_THREE_STATE_ON_CANONICAL_CONTROLLER
AUTHORITY_EXPANSION=NO
BUSINESS_OPERATIONS_GATE=CLOSED
LIVE_AUTHORITY_DECISION_D=NOT_AUTHORIZED
MERGE_AUTHORIZED=NO
MERGED=NO
HUMAN_MERGE_AUTHORIZED=NO
LIVE_AUTHORITY_EXECUTED=NO
SLICE_B_COMPLETE=NO
DISCORD_IS_TRANSPORT_ONLY=YES
FRESH_PREMERGE_REVALIDATION_REQUIRED=YES
PRE_DISPATCH_GIT_REVALIDATION_REQUIRED=NO
CURRENT_PR406_GATE_REUSED=NO
PR407_MERGED=NO
PR407_STATUS=SUPERSEDED_UNMERGED_DO_NOT_USE
DO_NOT_MINT_REPLACEMENT_PR406_GATE=YES
DO_NOT_MUTATE_dhg_88516f591d1ee884=YES
DO_NOT_SYNC_WINDOWS=YES
DO_NOT_ACTIVATE_DISCORD=YES
DO_NOT_RUN_LIVE_E2E=YES
DO_NOT_SEND_DISCORD_MESSAGES=YES
DO_NOT_MERGE=YES
```

# Exact Bind (this architecture-repair PR — freeze after push)

```
PR=PENDING_CREATE
BRANCH=cursor/slice-b-discord-transport-not-git-authority-4b54
PR_BASE_REF=main
PR_BASE_SHA=0b7abed3cac9ac7719dd9ec668c9f7b00b1f6d92
FINAL_REMOTE_HEAD=PENDING_AFTER_PUSH
COMPLETE_DIFF_SHA256=ESTABLISHED_EXTERNALLY_AFTER_BRANCH_FREEZE
COMPLETE_DIFF_BYTES=ESTABLISHED_EXTERNALLY_AFTER_BRANCH_FREEZE
COMPLETE_DIFF_LINES=ESTABLISHED_EXTERNALLY_AFTER_BRANCH_FREEZE
COMPLETE_ARTIFACT=ESTABLISHED_EXTERNALLY_AFTER_BRANCH_FREEZE
BASE64_ARTIFACT=ESTABLISHED_EXTERNALLY_AFTER_BRANCH_FREEZE
MACHINE_RECEIPT=ESTABLISHED_EXTERNALLY_AFTER_BRANCH_FREEZE
OPENAI_REVIEW_ID=PENDING
SUPERVISOR_REVIEW_ID=PENDING
SUPERVISOR_STATUS=NOT_YET_RUN_FOR_THIS_FREEZE
POST_FREEZE_GIT_WRITES_ALLOWED=NO
CURRENT_COMPLETE_SUPERVISOR_BIND=INVALID_UNTIL_NEXT_FREEZE
CURRENT_SUPERVISOR_APPROVAL_REUSE=FORBIDDEN
NOTE=Committed handoff MUST NOT claim authoritative COMPLETE Supervisor binding. After push freezes remote HEAD, generate COMPLETE externally and submit Supervisor.
```

# Frozen Slice B contract (unchanged)

```
1_EXACT_WORK_PINNED=YES
2_REAL_ONE_TIME_HUMAN_DISCORD_APPROVAL=YES
3_FRESH_REVALIDATION_IMMEDIATELY_BEFORE_MERGE_AFTER_APPROVE=YES
4_APPROVAL_AUTHORIZES_ONLY_EXACT_MERGE=YES
5_POSTMERGE_PROOF_PLUS_CONSUME=YES
DISCORD=TRANSPORT_ONLY
DURABLE_GATE=AUTHORITY
WINDOWS_TRANSPORT_MACHINE=NOT_GIT_AUTHORITY
```

# Architecture repair (what changed)

## A. PRE-DISPATCH (Windows / Discord transport)

- Live-dispatch may POST Discord after LOCAL/DURABLE exact-gate checks only.
- Removed hard `$reval = Invoke-RickFreshDispatchRevalidation` call that blocked POST when provider/Git observation was UNAVAILABLE.
- Kept `Invoke-RickFreshDispatchRevalidation` function available (diagnostic / reuse); it is no longer a hard pre-POST gate.
- Markers emitted: `DISCORD_IS_TRANSPORT_ONLY=YES`, `PRE_DISPATCH_GIT_REVALIDATION_REQUIRED=NO`, `FRESH_PREMERGE_REVALIDATION_REQUIRED=YES`, `MERGE_AUTHORIZED=NO`, `LIVE_AUTHORITY_EXECUTED=NO`.
- Durable checks retained: exact gate exists, schema/provenance, PENDING, not consumed, exact PR/HEAD/COMPLETE/base/Supervisor/action, correct `#ricks-approvals` channel, valid custom ids, scoped message.

## B. APPROVE click

- Unchanged contract: Michael's authorized Discord identity may only attach one-time human approval to the exact durable gate/message.
- APPROVE does not merge. DETAILS never approves. DENY never approves. Replay fails.

## C. Authoritative revalidation (canonical controller)

- New `preMergeAuthoritativeRevalidate` in `remote-revalidate.ts` reuses PR408 three-state MATCH|MISMATCH|UNAVAILABLE (provider first; Git remote exact fallback).
- Wired into live `executeAuthorizedMerge` AFTER Discord APPROVE and IMMEDIATELY BEFORE MERGE.
- MATCH → exact merge may proceed.
- MISMATCH → no merge; mark gate stale; require new approval.
- UNAVAILABLE → no merge; do not falsely claim drift; do not consume as success.

## D–E. Merge + post-merge

- Unchanged: exact validated approval + fresh MATCH only; post-merge fresh origin/main containment; consume once; replay rejected.

# Prior live canary (PR406) — DO NOT MUTATE during this repair

```
PR_NUMBER=406
BRANCH=cursor/slice-b-live-gate-e2e-canary-4b54
BASE_SHA=0b7abed3cac9ac7719dd9ec668c9f7b00b1f6d92
HEAD=d95e78add850a651292b5da45519d85cf944dc31
COMPLETE_SHA256=56980acfbc9255e42360ec77022e68f0037a99e60a769592b3699a2145ba44cc
SUPERVISOR_REVIEW_ID=sup_b53d9522c03e06d2
CURRENT_GATE_ID=dhg_88516f591d1ee884
CURRENT_GATE_STATUS=PENDING
CURRENT_GATE_CONSUMED=NO
CURRENT_GATE_STALE=NO
DISCORD_MESSAGE_SENT=NO
NOTE=Once this architecture repair merges and main advances, PR406 gate/base become unusable for final live proof; refresh PR406 against new main and mint a new exact gate THEN. Do not mint during this repair.
```

# Superseded / Stale Binds (REUSE_FORBIDDEN)

```
PR407=SUPERSEDED_UNMERGED_DO_NOT_USE
TRANSFER_CAPSULE_PATH=SUPERSEDED
GATE_dhg_b63b181a45289d58=DO_NOT_REVIVE
PRIOR_WINDOWS_GIT_AS_AUTHORITY_ATTEMPTS=WRONG_BOUNDARY_REUSE_FORBIDDEN
UNC_WSL_DRIVE_MAP_APPROACH=WRONG_BOUNDARY_REUSE_FORBIDDEN
```

# Authority Walls

```
WALLS_RESTATED=BUSINESS_OPERATIONS_GATE_CLOSED+DECISION_D_NOT_AUTHORIZED+AUTHORITY_EXPANSION_NO
SUPERVISOR_APPROVE_IS_NOT_MERGE_AUTH=YES
DISCORD_APPROVE_IS_NOT_MERGE_AUTH=YES
DISCORD_IS_TRANSPORT_ONLY=YES
DURABLE_GATE_IS_AUTHORITY=YES
WINDOWS_TRANSPORT_IS_NOT_GIT_AUTHORITY=YES
TEST_ONLY_TRANSPORT_CANNOT_AUTHORIZE_REAL_WORK=YES
```

# Open Blockers

```
1=SUPERVISOR_REVIEW_OF_THIS_ARCHITECTURE_REPAIR_COMPLETE
2=MICHAEL_EXPLICIT_HUMAN_AUTHORIZATION_TO_MERGE_THIS_REPAIR
3=AFTER_REPAIR_MERGED_REFRESH_PR406_AGAINST_NEW_MAIN_AND_MINT_NEW_GATE
4=THEN_WINDOWS_SYNC_PLUS_LIVE_DISCORD_DISPATCH_E2E
```

# Tests

```
rick-discord-transport-not-git-authority-smoke=PASS
rick-discord-human-gate-dispatch-revalidate-smoke=PASS
rick-autonomous-roadmap-mvp-slice-b-smoke=PASS (83/83)
AUTHORITY_EXPANSION=NO
```

# Next Exact Action

```
NEXT_EXACT_ACTION=Freeze COMPLETE on remote HEAD after push; run exact-bind OpenAI Supervisor; do NOT merge without Supervisor APPROVE + Michael explicit human authorization.
```

# Commands Michael Must Run

```
NONE_YET — wait for Supervisor APPROVE of this architecture repair, then explicit merge authorization.
After this repair is merged to main (future step, not now):
  1. Refresh PR406 against new main + mint new exact gate
  2. Windows sync + live Discord dispatch E2E
```

# Final Closeout

```
MERGED=NO
SLICE_B_LIVE_E2E=NOT_YET
HANDOFF_MODE=ONE_CANONICAL_MD_ONLY
```
