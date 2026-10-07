# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
ONE_CANONICAL_MARKDOWN_HANDOFF_FILE=YES
STAGE_ID=controller-startup-reconcile-offline-approved
RUN_ID=p0-startup-reconcile-fail-repair-2026-10-07
UPDATED_AT=2026-10-07T12-05-00Z
OBJECTIVE=FIX_STARTUP_RECONCILE_FAIL_NON_FATAL_AUTO_PROCESS_PRESERVED_PR417
CURRENT_STAGE=WAITING_SUPERVISOR_THEN_DISCORD_GATE_FOR_REPAIR
```

# Current Status

```
PR419_INSTALLED=YES
WAKE_CONSUMER_FILES_INSTALLED=YES
DISCORD_RUNTIME_CURRENT=YES
INSTALLED_COMMIT_AT_FAILURE=9b4127774f60cab69b5ceab8112f2e6ea412adef
STARTUP_RECONCILE_ATTEMPTED=YES
STARTUP_RECONCILE_SUCCEEDED=NO
PR417_AUTONOMOUS_RECOVERY_PROVEN=NO
TEN_MINUTE_AUTONOMY_PROVEN=NO
LATE_APPROVAL_AUTOWAKE_PROVEN=NO
PR414_ACCEPTANCE_ALLOWED=NO
MANUAL_WAKE=FORBIDDEN
REMINT_PR417=NO
REAPPROVE_PR417=NO
PR418_STATUS_TRUTH_QUEUED_AFTER_THIS_P0=YES
HUMAN_ATTENTION_REQUIRED=YES
```

# Diagnosis (code-path + installed evidence gaps)

Cloud cannot read `%LOCALAPPDATA%\hermes\rick-controller-wake-logs\` from this VM.
Activate at 9b412777 printed `FAIL_NON_FATAL` but **swallowed `$reconcileOut`** (never printed), so Michael’s activation transcript alone cannot show the CLI exit/stdout/stderr.

```
STARTUP_RECONCILE_COMMAND=<at 9b412777>:
  powershell.exe -NoProfile -ExecutionPolicy Bypass -File <wakeOnce> -Mode reconcile -Reason STARTUP_RECONCILE
STARTUP_RECONCILE_EXIT_CODE=NOT_CAPTURED_IN_USER_PASTE (activate prints CONTROLLER_STARTUP_RECONCILE_EXIT when reached; user reported only FAIL_NON_FATAL)
STARTUP_RECONCILE_STDOUT=NOT_SURFACED_BY_9b412777_ACTIVATE (defect)
STARTUP_RECONCILE_STDERR=Windows-only: %LOCALAPPDATA%\hermes\rick-controller-wake-logs\wake-*.err.txt
WAKE_ONCE_SCRIPT_STARTED=YES (CONTROLLER_STARTUP_RECONCILE=START then FAIL_NON_FATAL — not SKIPPED_WAKE_ONCE_MISSING)
WSL_INVOCATION_STARTED=UNKNOWN (logs on Windows)
CANONICAL_RUNTIME_FOUND=UNKNOWN (wake-once ran against WSL worktree HEAD, not verified origin/main)
NODE_FOUND / NPX_FOUND / TSX_FOUND / CONTROLLER_CLI_FOUND=UNKNOWN (Windows wake-*.err.txt)
PR417_APPROVED_GATE_VISIBLE_TO_RECONCILE=NO_AT_9b412777 (no gate-dir scan; wake-inbox only)
PR417_GATE_SOURCE_USED=expected %LOCALAPPDATA%\hermes\rick-discord-human-gates\dhg_c67d54fce75528b9.json
WAKE_EVENT_VISIBLE=UNKNOWN (preserved cwe_f90bc86d4edc58d0 may be absent from Windows inbox)
```

## FAILURE_CLASS (compound)

```
FAILURE_CLASS=STARTUP_RECONCILE_COMPOUND
  1) ACTIVATE_SWALLOWS_RECONCILE_EVIDENCE (FAIL_NON_FATAL without stdout/stderr)
  2) WAKE_ONCE_RUNS_STALE_WSL_WORKTREE_HEAD (sync exports origin/main; wake ran worktree HEAD)
  3) RUNNER_SCRIPT_UTF8_BOM_CRLF (PS5.1 Set-Content UTF8 → bash shebang break class)
  4) NO_OFFLINE_APPROVED_GATE_DISCOVERY (reconcile drained wakes only; no APPROVED scan)
  5) NO_AUTHORIZED_MERGE_ON_ONE_SHOT_WAKE (park-continue scheduled resume; did not merge)
  6) PR_BASE_SHA_HARD_FAIL_AFTER_MAIN_FAST_FORWARD (PR419 land would STALE PR417 bind)
```

## ROOT_CAUSE

```
ROOT_CAUSE=Startup reconcile at 9b412777 could not complete the intended recovery chain:
activate → wake-once → WSL CLI reconcile → discover offline APPROVED dhg_c67d54fce75528b9
→ APPROVED_PENDING_RESUME → authorized merge.
Evidence was swallowed (FAIL_NON_FATAL), runner/runtime pin was unsafe (BOM/CRLF + stale worktree),
and reconcile logic lacked offline APPROVED discovery + one-shot merge execution.
```


# Exact Bind — repair PR421

```
PR=421
BRANCH=cursor/startup-reconcile-offline-approved-4b54
HEAD=ab2c0031308bf6c7f8f438d378c5ab99c340490c
BASE=9b4127774f60cab69b5ceab8112f2e6ea412adef
COMPLETE_DIFF_SHA256=27e04a60af652ec3f5713a62c5a5dc28fd9e91c3feeaecd1b6beeb5601310fbd
PR_URL=https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/421
ARTIFACT_DIR=/opt/cursor/artifacts/PR_STARTUP_RECONCILE_REPAIR/
AUTHORITATIVE_FREEZE_JSON=/opt/cursor/artifacts/PR_STARTUP_RECONCILE_REPAIR/FREEZE.json
SUPERSEDED_CODE_ONLY_HEAD=9b827681e943de12cd1012efccb438c68cb307b2
SUPERSEDED_CODE_ONLY_COMPLETE=192654b5a922b5eba4babce1ce0bb743c0fafeb83575af519c367be7f91bed63
```

# Exact Bind — PR417 preserved (DO NOT REMINT / RE-APPROVE / MANUAL WAKE / MANUAL MERGE)

```
PR=417
GATE=dhg_c67d54fce75528b9
STATUS=APPROVED
DISCORD_MESSAGE_ID=1557130600962326589
CONSUMED_AT=null
HEAD=38ba93eececd965335f78c2cfa701aefb57985e9
COMPLETE=0950a1ca772ac25e9d750885edc36a9c220a80917623d4dea6f4d3885cff8345
SUPERVISOR=sup_9bee4e79882ef286
PRESERVE_WAKE=cwe_f90bc86d4edc58d0 (artifact; may need offline recovery if inbox empty)
NO_REMINT=YES
NO_REAPPROVE=YES
NO_MANUAL_WAKE=YES
NO_MANUAL_MERGE=YES
```

# Repair PR (this branch)

```
BRANCH=cursor/startup-reconcile-offline-approved-4b54
BASE=main (9b412777…)
CHANGES:
  - wake-once: UTF8 no-BOM LF runner; WSL probe; pin detached worktree at origin/main; FAILURE_CLASS; RICK_EXECUTE_APPROVED_MERGES=1
  - activate: print reconcile stdout; dump wake out/err tails; write startup-reconcile-*.json evidence
  - CLI reconcile: enqueueOfflineApprovedRecoveries → park-continue → executeApprovedResumeMerges
  - remote-revalidate: allow main fast-forward under unchanged APPROVED head+COMPLETE (no remint)
  - sync-hermes: stamp RICK_LAST_SYNC_COMMIT / RICK_INSTALLED_COMMIT
  - canonical-sync archive: include wake-once + activate scripts
SMOKE: smoke:controller-event-wake-consumer 16/16; smoke:human-gate-park-continue 16/16
```

# Next Exact Action

```
1) Freeze COMPLETE + OpenAI Supervisor APPROVE for this repair PR
2) Discord human gate APPROVE (new gate — NOT PR417 remint)
3) Merge/install repair
4) Michael: sync + activate ONLY
5) Activate-end reconcile MUST auto-process dhg_c67d54fce75528b9 with no further Michael input
```

# Commands Michael Must Run (AFTER repair merge — install only)

```powershell
powershell -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\Rick\rick-canonical-sync.ps1"
powershell -ExecutionPolicy Bypass -File .\scripts\rick-discord-live-activate.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\rick-status.ps1
# Expect CONTROLLER_STARTUP_RECONCILE=PASS with printed evidence.
# Do NOT remint/re-approve PR417. Do NOT run wake-once manually.
```

# Optional evidence paste (if repair still fails)

```
Get-Content "$env:LOCALAPPDATA\hermes\rick-controller-wake-logs\wake-once.log" -Tail 80
Get-ChildItem "$env:LOCALAPPDATA\hermes\rick-controller-wake-logs\wake-*.err.txt" | Sort LastWriteTime -Desc | Select -First 1 | % { Get-Content $_.FullName }
Test-Path "$env:LOCALAPPDATA\hermes\rick-discord-human-gates\dhg_c67d54fce75528b9.json"
```

# Status defect (queued — not this P0)

```
rick-status still: Active phase NIGHT_SHIFT_LIVE_ACCEPTANCE / ACTIVE_PHASE_MANIFEST_FALLBACK=YES
→ PR418 status-truth repair still not installed. Do not confuse with wake failure.
Queue PR418 after this P0 wake/reconcile repair lands + PR417 auto-proof.
```

# Final Closeout

```
NOT_CLOSED — P0 startup reconcile repair in flight; PR417 autonomous recovery not yet proven
```
