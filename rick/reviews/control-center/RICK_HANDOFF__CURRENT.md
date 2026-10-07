# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
ONE_CANONICAL_MARKDOWN_HANDOFF_FILE=YES
ARTIFACT_COPY_IS_CANONICAL=NO
STAGE_ID=wake-once-ps51-emdash-parse
RUN_ID=p0-pr421-wake-once-parse-failure-2026-10-07
UPDATED_AT=2026-10-07T13:25:00Z
CURRENT_STAGE=PARSER_REPAIR_IN_PROGRESS
```

# Live evidence (do not destroy)

```
PR421_DISPATCH=PASS
PR421_DISCORD_APPROVAL=PASS
PR421_AUTHORITY_EXECUTED=NO
PR421_GATE=dhg_95c19940338f38d2
PR421_DISCORD_MESSAGE_ID=1557380424714551342
PR421_APPROVAL=APPROVED_NOT_EXECUTED
PR421_HEAD_HISTORICAL=5812b5c0938eee06e5e83e12ed7bcaecf41f1c54
PR421_COMPLETE_HISTORICAL=8bfc9502f09d433adfdb1840a71716c72327350632e6d1bf18d75dd9aecbe7a6
PR421_SUPERVISOR_HISTORICAL=sup_09fd076a15473beb
NO_REMINT_PR421=YES
NO_REAPPROVE_PR421=YES

PR417_GATE=dhg_c67d54fce75528b9
PR417_STATUS=APPROVED
PR417_CONSUMED_AT=null
PR417_TOUCHED=NO
```

# Frozen-vs-installed wake-once diagnosis

```
INSTALLED_REF=9b4127774f60cab69b5ceab8112f2e6ea412adef
INSTALLED_WAKE_ONCE_PARSEABLE=NO
INSTALLED_PARSE_ERROR_LINE_176_ROOT=} catch { cascade — parser lost string state before/at catch close
INSTALLED_PARSE_ERROR_LINE_284_ROOT=Write-Output "WAKE_RESULT=PASS" reported terminator miss (cascade end)
INSTALLED_ROOT_CAUSE=U+2014 em-dash inside double-quoted Write-WakeLine on L177
  (UTF-8 no-BOM .ps1 read as Windows-1252 → byte 0x94 = curly quote U+201D → PS5.1 string terminator class)

FROZEN_PR421_REF=5812b5c0938eee06e5e83e12ed7bcaecf41f1c54
FROZEN_PR421_WAKE_ONCE_PARSEABLE=NO
PR421_ALREADY_FIXES_PARSE_FAILURE=NO
  PR421 still contains the same U+2014 in Write-WakeLine "... (lock busy) — idempotent skip"
  (scripts + control-center twin). Also retains U+2014 in a comment.
  PR421 DID replace $lines nested `"$var`"" runner with @" "@ here-string (separate improvement)
  but that does not remove the live parse footgun.

PR421_WAKE_ONCE_POWERSHELL_PARSE_TEST=FAIL (static: em-dash still present; live PS5.1 unavailable in Cloud)
PR421_WAKE_ONCE_RELEVANT_TESTS=smoke:controller-event-wake-consumer (structure only; now adds ASCII-only assert on repair branch)
```

# Deadline consequence

```
DEADLINE_TASK_NAME=RickControllerWake_dhg_95c19940338f38d2
DEADLINE_COMMAND=powershell.exe -NoProfile -ExecutionPolicy Bypass -File "<wake-once.ps1>" -Mode park-continue -Reason HUMAN_GATE_FOREGROUND_WAIT_EXPIRED -GateId dhg_95c19940338f38d2
DEADLINE_USES_BROKEN_WAKE_ONCE=YES
DEADLINE_EXPECTED_TO_SUCCEED_WITH_CURRENT_INSTALL=NO
TEN_MINUTE_WAKE=NOT_PROVEN
```

# Executor without wake-once

```
EXISTING_AUTHORIZED_EXECUTOR_AVAILABLE_WITHOUT_WAKE_ONCE=NO
BOOTSTRAP_DEADLOCK=YES
REASON=CURRENT_INSTALLED_WAKE_CONSUMER_CANNOT_PARSE_AND_NO_EXISTING_EXECUTOR_CAN_REACH_APPROVED_PR421
  Discord APPROVE is APPROVED_NOT_EXECUTED by design; handler/activate/deadline all invoke wake-once.ps1;
  no packaged alternate Windows executor bypasses that script without inventing bootstrap authority.
```

# Parser repair (this branch)

```
BRANCH=cursor/wake-once-ps51-emdash-parse-4b54
BASE_OF_STACK=5812b5c0 (PR421 tip) then vs main 9b412777 for installable COMPLETE
FIX=replace U+2014 with ASCII hyphen; forbid non-ASCII in wake-once twins via smoke
PR421_GATE_PRESERVED_HISTORICAL=YES (do not rewrite)
```

# Current verdict

```
PR421_DISPATCH=PASS
PR421_DISCORD_APPROVAL=PASS
PR421_AUTHORITY_EXECUTED=NO
AUTOMATIC_APPROVAL_WAKE=FAIL
FAILURE_CLASS=POWERSHELL_WAKE_CONSUMER_PARSE_ERROR
TEN_MINUTE_WAKE=NOT_PROVEN
PR417_AUTONOMOUS_RECOVERY=NOT_PROVEN
PR414_ACCEPTANCE_ALLOWED=NO
```

# Next Exact Action

```
Freeze parser-repair tip + COMPLETE → Supervisor → NEW human gate (not remint of dhg_95c199…).
Owner decision required to land fix while wake-once is broken (bootstrap deadlock) — do not self-authorize.
```
