# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
ONE_CANONICAL_MARKDOWN_HANDOFF_FILE=YES
BUILD_MODE=WAKE_ONCE_RUNNER_QUOTE_RECONCILE
RUN_ID=wake-once-runner-quote-reconcile
UPDATED_AT=2026-10-08T20:15:00Z
CURRENT_STAGE=FREEZING
AUTHORIZED_SCOPE=WAKE_ONCE_RUNNER_QUOTE_EXIT_TRAP_RECONCILE_ONLY
LIVE_A_G_RUN_AUTHORIZED=NO
CONTINUOUS_AUTONOMY_CLAIMED=NO
REAL_AI_CODING_WORKER_AUTOLAUNCH=NOT_YET_PROVEN
NO_HOST_OVERLAY=YES
HUMAN_ACTION_REQUIRED=YES
HUMAN_GATE_REQUIRED=YES
POST_SUPERVISOR_TIP_MUTATION=NO after freeze
POST_LAND_VIA=POST_APPROVE_AUTO_SYNC (no Michael post-land block)
```

# Scope

1. Fix stray trailing `"` on generated runner `NM_REAL` / `REPO_NM_REAL` lines (set -u unbound).
2. EXIT trap emits `RUNNER_STEP` / `RUNNER_FAILURE_CLASS` for any nonzero exit (set -u path).
3. Generated-runner e2e under bash `set -euo pipefail` + shellcheck-lite (+ shellcheck when present).
4. Gate runtime reconcile: `bound_head` on `origin/main` is trusted terminal source (clears Windows zombies without cloud CONSUMED JSON).

# Walls

```
LIVE_A_G_RUN_AUTHORIZED=NO
CONTINUOUS_AUTONOMY_CLAIMED=NO
REAL_AI_CODING_WORKER_AUTOLAUNCH=NOT_YET_PROVEN
NO_HOST_OVERLAY=YES
```

# Tests

```
npm run smoke:wake-once-generated-runner
npm run smoke:discord-human-gate-runtime-reconcile
npm run smoke:controller-event-wake-consumer
npm run smoke:fac-whole-system-repair
```

# Next Exact Action

Freeze COMPLETE → Supervisor → mint NEW gate → Discord dispatch → APPROVE → bootstrap-land → post-approve auto-sync drains (no pasted post-land).
