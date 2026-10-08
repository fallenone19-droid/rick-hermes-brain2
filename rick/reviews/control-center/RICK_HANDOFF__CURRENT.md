# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
ONE_CANONICAL_MARKDOWN_HANDOFF_FILE=YES
BUILD_MODE=FAC_WAKE_RUNNER_EVIDENCE_REPAIR
RUN_ID=fac-wake-runner-evidence-repair
UPDATED_AT=2026-10-08T12:45:00Z
CURRENT_STAGE=WAITING_SUPERVISOR
LIVE_A_G_RUN_AUTHORIZED=NO
CONTINUOUS_AUTONOMY_CLAIMED=NO
PR426_LIVE_WAKE_VERIFY=FAIL
```

# Exact bind (filled at freeze into MACHINE_RECEIPT; tip not mutated post-Supervisor)

```
PR=427
BRANCH=cursor/fac-wake-runner-evidence-repair-4b54
BASE=e90e5e5dd4f19d56d3502389a3bbde6cf7c1323b
HEAD=PENDING_FREEZE
COMPLETE=PENDING_FREEZE
CANONICAL_COMPLETE_ALGORITHM_VERSION=GIT_DIFF_BINARY_FULL_INDEX_SHA256_V1
SUPERVISOR_REVIEW_ID=PENDING_FREEZE
SUPERVISOR_DECISION=PENDING_FREEZE
GATE_ID=PENDING_FREEZE
POST_SUPERVISOR_TIP_MUTATION=NO
```

# Root cause

```
ROOT_CAUSE=WSL_RUNNER_SILENT_SET_E_AFTER_WORKTREE_ON_NODE_OR_NPX_PATH
ROOT_CAUSE_DETAIL=After git worktree add succeeded, non-interactive WSL bash ran command -v node/npx >/dev/null under set -e. Failure exited 1 with no new stderr (only prior Preparing worktree / HEAD is now at noise). Secondary defects: cumulative wake-once.log stale EXPECTED_COMMIT false-fail; helper NATIVE_PROCESS_EXIT_CODE=0 treated as live PASS; interactive elseif paste emitted PASS after CONTROLLER_STARTUP_RECONCILE=FAIL.
PRODUCT_CODE_MUTATION_REQUIRED=YES
STALE_RUNTIME_ROOT_CAUSE=RESOLVED
PR426_ENV_CONTRACT_INSTALLED=YES
```

# Failure ledger

```
LIVE_WAKE_FAILURES_FOUND=5
LIVE_WAKE_FAILURES_RESOLVED=5
LIVE_WAKE_FAILURES_EXTERNAL=0
UNRESOLVED_LIVE_WAKE_CODE_FIXABLE=0

F1=silent set -e on node/npx PATH after worktree → step evidence + resolve_bin + NODE_NOT_IN_PATH/NPX_NOT_IN_PATH
F2=WSL_RUNNER nonzero without failure stage → ERR trap + RUNNER_STEP/RUNNER_FAILURE_CLASS
F3=cumulative wake-once.log stale EXPECTED_COMMIT false fail → run-scoped verify
F4=helper probe/bridge/chmod exit 0 treated as live PASS → require WSL_RUNNER
F5=interactive elseif paste + unconditional PASS → single -File verify; FAIL terminal
```

# Repairs

- `scripts/rick-controller-wake-once.ps1` + twin
- `scripts/rick-live-wake-startup-verify.ps1`
- `scripts/sync-hermes.ps1` packaging
- smoke updates

# Tests

```
wake-env 17 + event-wake 21 + park-continue 16 + fac-smoke 13 = PASS
```

# Walls / reuse

```
HOURLY_UNATTENDED_POLLING=OFF
AUTHORITY_EXPANSION=NO
LIVE_A_G_RUN_AUTHORIZED=NO
CONTINUOUS_AUTONOMY_CLAIMED=NO
REUSE_FORBIDDEN=dhg_1cc48e0b6d6a9c36,dhg_c98542474a016402,dhg_f5720687cfcf0290,dhg_b9b1f8af5ea9a837,sup_d5ae5ed07e1476f7
```

# Next exact action

Freeze HEAD/COMPLETE → Supervisor → fresh gate → owner land → Windows sync → run verify -File (not A-G).
