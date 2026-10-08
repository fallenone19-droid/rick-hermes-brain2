# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
ONE_CANONICAL_MARKDOWN_HANDOFF_FILE=YES
BUILD_MODE=FAC_WHOLE_SYSTEM_WAKE_RUNTIME_REPAIR
RUN_ID=fac-whole-system-wake-runtime
UPDATED_AT=2026-10-08T13:50:00Z
CURRENT_STAGE=WAITING_SUPERVISOR
LIVE_A_G_RUN_AUTHORIZED=NO
CONTINUOUS_AUTONOMY_CLAIMED=NO
PR427_LANDED=YES
PR427_LIVE_WAKE_VERIFY=FAIL
PR427_FAILURE_CLASS_OBSERVED=NODE_NOT_IN_PATH
```

# Exact bind (filled at freeze)

```
PR=PENDING
BRANCH=cursor/fac-whole-system-wake-runtime-4b54
BASE=01a8d149b228063485dccf348a391c7c8515a98b
HEAD=PENDING_FREEZE
COMPLETE=PENDING_FREEZE
CANONICAL_COMPLETE_ALGORITHM_VERSION=GIT_DIFF_BINARY_FULL_INDEX_SHA256_V1
SUPERVISOR_REVIEW_ID=PENDING_FREEZE
GATE_ID=NOT_MINTED_UNTIL_OWNER_OPENAI_REVIEW
DISCORD_DISPATCHED=NO
POST_SUPERVISOR_TIP_MUTATION=NO
```

# Root causes / ledger

```
ROOT_CAUSES_FOUND=9
FAILURES_FOUND=9
FAILURES_RESOLVED=9
FAILURES_EXTERNAL=3
UNRESOLVED_CODE_FIXABLE_FAILURES=0

F1=NODE runtime resolve class (not PATH guess)
F2=npx --yes forbidden → local tsx
F3=no bash -lc profile load
F4=false live PASS already prevented (PR427)
F5=runner step evidence (PR427)
F6=archivePaths permanent packaging (incorporates/supersedes PR428)
F7=self-model pending-gate global-block falsehood
F8=stale probe cannot override current
F9=tsx dependency for local resolve
```

# Tests

```
wake-env 19 + event-wake 21 + park-continue 16 + fac-orch 13 + whole-system 10 = PASS
```

# Walls

```
HOURLY_UNATTENDED_POLLING=OFF
BUSINESS_OPERATIONS_GATE=CLOSED
LIVE_AUTHORITY_DECISION_D=NOT_AUTHORIZED
NO_SPEND=YES
NO_PUBLISH=YES
LIVE_A_G_RUN_AUTHORIZED=NO
CONTINUOUS_AUTONOMY_CLAIMED=NO
```

# Next exact action

Freeze HEAD/COMPLETE → OpenAI Supervisor → owner review → fresh gate (do not mint before Supervisor).
After land: Windows canonical sync + rick-live-wake-startup-verify.ps1 -File (not A-G).
