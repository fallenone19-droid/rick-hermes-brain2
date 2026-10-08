# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
ONE_CANONICAL_MARKDOWN_HANDOFF_FILE=YES
BUILD_MODE=WAKE_DEPS_RUN_WT_NPM_CI
RUN_ID=wake-deps-run-wt-npm-ci
UPDATED_AT=2026-10-08T18:10:00Z
CURRENT_STAGE=WAITING_WINDOWS_DEPS_AT_RUN_WT_VERIFY
AUTHORIZED_SCOPE=PR430_POSTLAND_STALE_REPO_NODE_MODULES_SYMLINK_REPAIR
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

# Root cause (confirmed from installed hermes runner)

```
INSTALLED_RUNNER=hermes\rick-controller-wake-once-runner.sh
LINE_WORKTREE=worktree add --detach "$RUN_WT" "$ORIGIN_MAIN"   # tip OK
LINE_BUG=ln -sfn "$REPO/node_modules" "$RUN_WT/node_modules"   # borrows STALE checkout
NODE_ENV_BEFORE=unset
REAL_CAUSE=RUN_WT_borrows_REPO_node_modules_from_stale_working_tree_lockfile
```

# Landed binds

```
PR429 MERGE=1add701b HEAD=88ff28b0 COMPLETE=a96d0100 GATE=dhg_f22815d41e8ddd43 CONSUMED
PR430 MERGE=4076ad7d HEAD=32ad04cd COMPLETE=3b1133b5 GATE=dhg_19497478f8e78045 CONSUMED
```

# Durable runner fix (PR431 — NOT landed; host overlay does not wait)

```
PR=431
BRANCH=cursor/wake-deps-at-origin-main-4b54
FIX=
  - FORBIDDEN: ln -sfn "$REPO/node_modules" "$RUN_WT/node_modules"
  - npm ci INSIDE $RUN_WT (ORIGIN_MAIN lockfile)
  - lockfile-hash cache at .rick-controller-wake-deps/lock-<sha256>
  - refuse if RUN_WT/node_modules resolves to REPO/node_modules
  - tsx resolve from RUN_WT / cache only (no REPO fallback)
  - print LOCKFILE_SHA256 + LOCKFILE_CONTAINS_TSX before npm ci
```

# Next exact action

Michael pastes ONE Windows PowerShell block (no sudo):
`WINDOWS_SYNC_DEPS_AT_COMMIT_VERIFY`
Artifact: `/opt/cursor/artifacts/WINDOWS_SYNC_DEPS_AT_COMMIT_VERIFY.ps1`
EXPECTED_COMMIT=4076ad7d176349de09815e1baef8f225c3ce9550

That block:
1. fetch origin/main; require ORIGIN_MAIN == EXPECTED
2. canonical sync; manifests == EXPECTED
3. overlay fixed wake-once from FIX_BRANCH onto Desktop/Hermes/Rick; delete stale runner.sh
4. worktree@EXPECTED; LOCKFILE_CONTAINS_TSX + LOCKFILE_SHA256; npm ci INSIDE RUN_WT; seed lock-hash cache
5. refuse RUN_WT→REPO node_modules link
6. rick-live-wake-startup-verify.ps1 -File against EXPECTED
7. fail-closed; no FAC A-G; no AI worker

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
