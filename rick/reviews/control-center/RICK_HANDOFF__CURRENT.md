# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
ONE_CANONICAL_MARKDOWN_HANDOFF_FILE=YES
BUILD_MODE=WAKE_DEPS_AT_ORIGIN_MAIN
RUN_ID=wake-deps-at-origin-main
UPDATED_AT=2026-10-08T18:00:00Z
CURRENT_STAGE=WAITING_WINDOWS_DEPS_AT_COMMIT_VERIFY
AUTHORIZED_SCOPE=PR430_POSTLAND_STALE_WT_REPAIR
LIVE_A_G_RUN_AUTHORIZED=NO
CONTINUOUS_AUTONOMY_CLAIMED=NO
REAL_AI_CODING_WORKER_AUTOLAUNCH=NOT_YET_PROVEN
HOURLY_UNATTENDED_POLLING=OFF
BUSINESS_OPERATIONS_GATE=CLOSED
NO_SPEND=YES
NO_PUBLISH=YES
HUMAN_ACTION_REQUIRED=YES
HUMAN_GATE_REQUIRED=NO
```

# Root cause (confirmed)

```
FAILURE_CLASS=TSX_MISSING_AFTER_NPM_CI
NODE_ENV_BEFORE=unset
REAL_CAUSE=npm_ci_against_stale_WSL_working_tree_after_fetch_only
STALE_WT_EXAMPLE=d77b16c (no tsx in lockfile)
ORIGIN_MAIN_AFTER_PR430=4076ad7d (tsx in dependencies + lockfile)
FETCH_UPDATES_ORIGIN_MAIN_ONLY=YES
CHECKOUT_NEVER_MOVED=YES
```

# Landed binds

```
PR429 MERGE=1add701b HEAD=88ff28b0 COMPLETE=a96d0100 GATE=dhg_f22815d41e8ddd43 CONSUMED
PR430 MERGE=4076ad7d HEAD=32ad04cd COMPLETE=3b1133b5 GATE=dhg_19497478f8e78045 CONSUMED
  (tsx moved to dependencies — insufficient alone while WT stays stale)
```

# Durable runner fix (PR431 — NOT landed; host unblock does not wait on it)

```
PR=431
BRANCH=cursor/wake-deps-at-origin-main-4b54
HEAD=22c736d551f3188d93a53ddff73b6dda2981e7e3
COMPLETE=95af6b90…
SUP=sup_df2f8ea545d1d404 APPROVE
FIX=wake-once installs npm ci into .rick-controller-wake-deps/<ORIGIN_MAIN>
  from wake-run worktree lockfile; prints LOCKFILE_CONTAINS_TSX before npm ci;
  never links stale REPO working-tree node_modules; npm-ci log teed once
```

# Next exact action

Michael pastes ONE Windows PowerShell block (no sudo):
`WINDOWS_SYNC_DEPS_AT_COMMIT_VERIFY`
Artifact: `/opt/cursor/artifacts/WINDOWS_SYNC_DEPS_AT_COMMIT_VERIFY.ps1`
EXPECTED_COMMIT=4076ad7d176349de09815e1baef8f225c3ce9550

That block:
1. fetch origin/main; require ORIGIN_MAIN == EXPECTED
2. canonical sync; manifests == EXPECTED
3. worktree@EXPECTED; print LOCKFILE_COMMIT + LOCKFILE_CONTAINS_TSX BEFORE npm ci
4. npm ci into `.rick-controller-wake-deps/<EXPECTED>`; link REPO + wake-run node_modules to that cache
5. rick-live-wake-startup-verify.ps1 -File against EXPECTED
6. fail-closed; no FAC A-G; no AI worker

DO NOT RUN FAC A-G.
DO NOT start REAL_AI_CODING_WORKER_ADAPTER until live verify PASS.

# Walls

```
LIVE_A_G_RUN_AUTHORIZED=NO
CONTINUOUS_AUTONOMY_CLAIMED=NO
REAL_AI_CODING_WORKER_AUTOLAUNCH=NOT_YET_PROVEN
HOURLY_UNATTENDED_POLLING=OFF
BUSINESS_OPERATIONS_GATE=CLOSED
NO_SPEND=YES
NO_PUBLISH=YES
MICHAEL_IS_NOT_THE_DEBUG_LOOP=YES
STALE_REPO_WORKING_TREE_NODE_MODULES=NOT_USED
NO_SUDO=YES
```
