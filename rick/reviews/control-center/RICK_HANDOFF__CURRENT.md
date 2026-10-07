# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
ONE_CANONICAL_MARKDOWN_HANDOFF_FILE=YES
ARTIFACT_COPY_IS_CANONICAL=NO
STAGE_ID=wake-once-native-stderr-exitcode
RUN_ID=pr423-approval-wake-launch-combo
UPDATED_AT=2026-10-07T19:00:00Z
CURRENT_STAGE=WAITING_SUPERVISOR_THEN_NEW_GATE
```

# Diagnosis (live-proven)

```
WAKE_EVENT_PERSISTENCE=PASS
  Windows: %LOCALAPPDATA%\hermes\rick-controller-wake-inbox\cwe_65a45754804c8835.json
  wake_reason=HUMAN_GATE_APPROVED gate_id=dhg_35ae8349edf5abd3
  created_at=2026-10-07T18:32:52.321Z

IMMEDIATE_APPROVAL_WAKE=FAIL (pre-repair)
WAKE_ONCE_ENTERED_AFTER_APPROVAL=NO
  wake-once.log stuck at arm-deadline 14:32:45; approval 14:32:52

PROVEN_DEFECT_NATIVE=
PS5.1 native call-operator/stderr handling prevents reliable child ExitCode authority.
LIVE_UNDERLYING_NATIVE_EXIT=UNKNOWN

PROVEN_DEFECT_LAUNCH=
trigger_controller_wake_once discarded PID/stdout/stderr and swallowed failures after
durable wake-event persist; no durable launch receipt; no approval-side schtasks neutralize.
```

# Repair scope (this tip)

```
A_NATIVE_EXITCODE=PASS (wake-once + activate Process.ExitCode authority; CASE_A-D)
B_APPROVAL_WAKE_LAUNCH=PASS (canonical LOCALAPPDATA\hermes\scripts path; launch receipt)
C_DURABLE_LAUNCH_RECEIPT=PASS (rick-controller-wake-launches / controller_wake_launch_v1)
D_DEADLINE_NEUTRALIZE=PASS (CANCELLED_BY_APPROVAL_WAKE + schtasks /Delete evidence)
E_AUTHORITY_WALL=PASS (NOTIFICATION_ONLY_NOT_AUTHORITY; no APPROVED rollback)
```

# Historical unused authority (tip changes)

```
dhg_35ae8349edf5abd3 STATUS=APPROVED CONSUMED_AT=null
HISTORICAL_UNUSED_APPROVAL=YES
NO_REAPPROVE=YES
NO_REUSE=YES
NO_CONSUME=YES

SUPERSEDED_REUSE_FORBIDDEN=
  dhg_3f18435c5a1e5a3b
  dhg_a0dd76144f31f830

PR417=dhg_c67d54fce75528b9 NO_TOUCH
OLD_PR421=dhg_95c19940338f38d2 NEVER_CONSUMED SUPERSEDED_WITHOUT_EXECUTION=PENDING
SLICE1_ALLOWED=NO
HOURLY_UNATTENDED_POLLING=OFF
```

# COMPLETE algorithm

```
CANONICAL_COMPLETE_ALGORITHM_VERSION=GIT_DIFF_BINARY_FULL_INDEX_SHA256_V1
COMPLETE_ALGORITHM=git diff --binary --full-index <BASE>..<HEAD> | sha256sum
COMPLETE_ALGORITHM_MATCH_FREEZE_SUPERVISOR_GATE_REVALIDATE=YES
```

# Exact bind (filled after freeze)

```
PR=423
BRANCH=cursor/wake-once-native-stderr-exitcode-4b54
BASE=5da5e93e8772e3ef4309ad1f641530a6c790457f
HEAD=<pending_freeze>
COMPLETE=<pending_freeze>
SUPERVISOR_REVIEW_ID=<pending>
SUPERVISOR_DECISION=<pending>
GATE_ID=<pending_if_APPROVE>
```
