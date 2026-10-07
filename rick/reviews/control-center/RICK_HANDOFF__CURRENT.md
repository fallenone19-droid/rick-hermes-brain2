# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
ONE_CANONICAL_MARKDOWN_HANDOFF_FILE=YES
ARTIFACT_COPY_IS_CANONICAL=NO
STAGE_ID=wake-once-native-stderr-exitcode
RUN_ID=p0-wake-once-native-stderr-2026-10-07
UPDATED_AT=2026-10-07T18:45:00Z
CURRENT_STAGE=WAITING_SUPERVISOR_THEN_NEW_GATE
```

# Diagnosis

```
PROVEN_DEFECT=
PS5.1 native call-operator/stderr handling prevents reliable child ExitCode authority and can convert native stderr into PowerShell error semantics.

LIVE_UNDERLYING_NATIVE_EXIT=UNKNOWN
  Do NOT claim WSL/bash/controller exited 0 in the failed live run.
  True child process exit code was not independently captured.

LIVE_EVIDENCE=
  PR422 parser repair PASS
  wake-once started
  WSL probe PASS
  native invocation produced NativeCommandError around ordinary git/wsl stderr
  wrapper ultimately reported WAKE_CLI_EXIT=1
  true child ExitCode not independently captured
  therefore current native invocation (pre-repair) does not provide trustworthy exit authority

PR422_PARSER_PROOF=PASS
PR422_FULL_STARTUP_RECONCILE_PROOF=FAIL
POWERSHELL_WRAPPER_EXIT_CODE=1
CONTROLLER_CLI_ACTUALLY_STARTED=NOT_PROVEN_FROM_CLOUD
FAILURE_CLASS=WAKE_CLI_NONZERO (pre-repair; stderr-authority contamination)

REPAIR=
  System.Diagnostics.Process
  → explicit executable + arguments
  → redirect stdout
  → redirect stderr
  → wait for exit
  → persist both streams
  → use Process.ExitCode ONLY as native success/failure authority
  Boundaries: wake-once→wsl/bash AND activate→powershell.exe wake-once child
  Do not globally weaken ErrorActionPreference
  Do not treat stderr presence as failure
  git fetch -q may reduce noise but MUST NOT be relied upon for correctness

REGRESSION=
  CASE_A stderr+exit0 → PASS exit=0 stderr retained
  CASE_B stderr+exit7 → FAIL exact exit=7 stderr retained
  CASE_C stdout+exit0 → PASS exit=0 stdout retained
  CASE_D stdout+stderr+exit0 → PASS both retained
  WINDOWS_PS51_PARSE_SAFE=PASS
  ASCII_ONLY_WAKE_ONCE=PASS
  WAKE_ONCE_TWINS_BYTE_IDENTICAL=PASS
  HOURLY_UNATTENDED_POLLING=OFF
  Cloud tests = structural/unit only; live Windows install = acceptance proof
```

# Walls

```
PR417_GATE=dhg_c67d54fce75528b9
PR417_STATUS=APPROVED
PR417_CONSUMED_AT=null
PR417_TOUCHED=NO
NO_REMINT=YES
NO_REAPPROVE=YES
NO_MANUAL_WAKE=YES
NO_MANUAL_MERGE=YES

OLD_PR421_GATE=dhg_95c19940338f38d2
OLD_PR421_NEVER_CONSUMED=YES
SUPERSEDED_WITHOUT_EXECUTION=PENDING_SUCCESSFUL_RECONCILE

SLICE1_ALLOWED=NO
HOURLY_UNATTENDED_POLLING=OFF
CONTINUOUS_AUTONOMY_CLAIMED=NO
```

# COMPLETE algorithm (canonical — one variant only)

```
CANONICAL_COMPLETE_ALGORITHM_VERSION=GIT_DIFF_BINARY_FULL_INDEX_SHA256_V1
COMPLETE_ALGORITHM=git diff --binary --full-index <BASE>..<HEAD> | sha256sum
COMPLETE_ALGORITHM_MATCH_FREEZE_SUPERVISOR_GATE_REVALIDATE=YES
No second COMPLETE variant.
```

# Superseded prior PR423 freeze (orphan Write-WakeLine brace + missing CASE_D)

```
SUPERSEDED_HEAD=8751e913e20dafdca34c0e25f9eb0e23c6409545
SUPERSEDED_COMPLETE=bcb0b78165c1e8d686307243345ebf69ef6926533afd63e281055568d457d193
SUPERSEDED_SUPERVISOR_REVIEW_ID=sup_b297b094867e13b4
SUPERSEDED_GATE_ID=dhg_3f18435c5a1e5a3b
SUPERSEDED_REASON=TIP_MUTATION_ORPHAN_BRACE_FIX_CASE_D_EVIDENCE_LANGUAGE
REUSE_FORBIDDEN=YES
```

# Exact bind (filled after freeze)

```
PR=423
BRANCH=cursor/wake-once-native-stderr-exitcode-4b54
BASE=5da5e93e8772e3ef4309ad1f641530a6c790457f
HEAD=<pending_freeze>
COMPLETE=<pending_freeze>
CANONICAL_COMPLETE_ALGORITHM_VERSION=GIT_DIFF_BINARY_FULL_INDEX_SHA256_V1
SUPERVISOR_REVIEW_ID=<pending>
SUPERVISOR_DECISION=<pending>
GATE_ID=<pending_if_APPROVE>
GATE_SHA256=<pending>
GATE_STATUS=<pending>
DISCORD_MESSAGE_ID=null
POST_SUPERVISOR_TIP_MUTATION=NO
PR417_TOUCHED=NO
SLICE1_ALLOWED=NO
```

# Next Exact Action

Freeze tip → canonical COMPLETE → Supervisor on exact frozen artifact → no post-Supervisor mutation → if APPROVE mint NEW gate → Windows Base64 dispatch.
