# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
ONE_CANONICAL_MARKDOWN_HANDOFF_FILE=YES
ARTIFACT_COPY_IS_CANONICAL=NO
STAGE_ID=wake-once-native-stderr-exitcode
RUN_ID=p0-wake-once-native-stderr-2026-10-07
UPDATED_AT=2026-10-07T18:20:00Z
CURRENT_STAGE=WAITING_SUPERVISOR_THEN_NEW_GATE
```

# Diagnosis (PR422 parser PASS; startup reconcile FAIL)

```
PR422_PARSER_PROOF=PASS
PR422_FULL_STARTUP_RECONCILE_PROOF=FAIL
INSTALLED_COMMIT=5da5e93e8772e3ef4309ad1f641530a6c790457f
WINDOWS_PS51_WAKE_PARSE=PASS
WAKE_ONCE_U2014_ABSENT=PASS
WAKE_ONCE_SCRIPT_STARTED=YES
WSL_INVOCATION_PROBE=exit=0

ROOT_CAUSE=PS51_NATIVE_CALL_OPERATOR_STDERR_WRAP
  & wsl.exe ... 1>out 2>err under PS5.1 wraps git/wsl stderr as NativeCommandError.
  Activate parent uses ErrorActionPreference=Stop + 2>&1 on powershell.exe child.
  Exit authority must be Process.ExitCode — not stderr presence / polluted LASTEXITCODE.

STDERR_CONTAINS_ONLY_GIT_PROGRESS=YES (user-captured err shows git fetch/worktree progress)
NATIVE_PROCESS_ACTUAL_EXIT_CODE=NOT_RECOVERABLE_IN_CLOUD (Windows log files not mounted here)
POWERSHELL_WRAPPER_EXIT_CODE=1 (WAKE_CLI_EXIT=1 from live evidence)
CONTROLLER_CLI_ACTUALLY_STARTED=NOT_PROVEN_FROM_CLOUD
CONTROLLER_CLI_ACTUAL_EXIT_CODE=NOT_REACHED_OR_UNKNOWN
FAILURE_CLASS=WAKE_CLI_NONZERO (pre-repair classification; stderr-authority contamination)

REPAIR=Invoke-NativeCaptured via System.Diagnostics.Process (ExitCode-only)
  + activate reconcile child uses Process ExitCode (no 2>&1 under Stop)
  + runner git fetch -q to reduce stderr noise
  Prefer Process API over Start-Process -ArgumentList for wsl.exe
  (known argv divergence in rick-canonical-sync history).
```

# Walls

```
PR417_TOUCHED=NO
OLD_PR421_NEVER_CONSUMED=YES
SLICE1_ALLOWED=NO
HOURLY_UNATTENDED_POLLING=OFF
CONTINUOUS_AUTONOMY_CLAIMED=NO
```

# COMPLETE algorithm note (queued; this PR uses live-canonical)

```
CANONICAL_COMPLETE=git diff --binary --full-index <BASE>..<HEAD> | sha256
(freeze/Supervisor/gate/revalidate must match — no algorithm drift)
```

# Exact bind (filled after freeze)

```
PR=<pending>
BRANCH=cursor/wake-once-native-stderr-exitcode-4b54
BASE=5da5e93e8772e3ef4309ad1f641530a6c790457f
HEAD=<pending>
COMPLETE=<pending>
```
