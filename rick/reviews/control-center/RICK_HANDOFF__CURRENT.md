# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
ONE_CANONICAL_MARKDOWN_HANDOFF_FILE=YES
STAGE_ID=controller-startup-reconcile-offline-approved
RUN_ID=p0-startup-reconcile-fail-repair-2026-10-07
UPDATED_AT=2026-10-07T12-15-00Z
OBJECTIVE=FIX_STARTUP_RECONCILE_WITHOUT_WIDENING_OLD_BASE_AUTHORITY
CURRENT_STAGE=READY_FOR_SUPERVISOR_AFTER_FREEZE
```

# Current Status

```
PR419_INSTALLED=YES
STARTUP_RECONCILE_SUCCEEDED=NO
PR417_AUTONOMOUS_RECOVERY_PROVEN=NO
PR414_ACCEPTANCE_ALLOWED=NO
BASE_BIND_POLICY_CHANGED=NO
OLD_APPROVAL_AUTHORITY_WIDENED=NO
STALE_BASE_ADVANCE_FAILS_CLOSED=YES
MANUAL_WAKE=FORBIDDEN
REMINT_PR417=NO
REAPPROVE_PR417=NO
PR418_STATUS_TRUTH_QUEUED_AFTER_THIS_P0=YES
HUMAN_ATTENTION_REQUIRED=YES
```

# PROVEN_FROM_INSTALLED_EVIDENCE

```
1. Activation reported CONTROLLER_STARTUP_RECONCILE=FAIL_NON_FATAL after PR419 install at 9b412777…
2. Activation swallowed useful reconcile stdout/stderr (FAIL_NON_FATAL label only)
3. Offline APPROVED gate discovery was missing from reconcile design at 9b412777
4. Preserved PR417 dhg_c67d54fce75528b9 was not auto-processed
5. Owner acceptance (automatic PR417 recovery after activate) was not satisfied
6. Windows Discord CURRENT + wake-consumer files installed = YES (user evidence)
```

# CODE_PROVEN_DEFECT (architectural — not claimed as captured live stderr)

```
1. activate did not print $reconcileOut / wake log tails
2. wake-once ran CLI against WSL worktree HEAD while sync exports verified origin/main
3. wake-once runner written via PS5.1 Set-Content UTF8 (BOM/CRLF class)
4. reconcile drained wake inbox only — no APPROVED gate-dir scan
5. one-shot wake scheduled APPROVED_PENDING_RESUME but did not execute authorized merge
6. (REVERTED) prior PR421 draft widened base authority — now removed; fail closed
```

# HARDENED_SUSPECTED_FAILURE_CLASSES (not proven as the live failing command)

```
- WSL invocation failure (UNKNOWN without wake-once.log)
- NODE / NPX / TSX resolve failure (UNKNOWN without wake-*.err.txt)
- UTF8 BOM/CRLF actually causing THIS live failure (CODE class; live stderr unknown)
- Stale WSL worktree being the immediate failing command (CODE class; live stderr unknown)
- Missing wake inbox being the exact immediate failure (UNKNOWN; gate may exist without wake)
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
ORIGINAL_BOUND_BASE=8275498d7d77ea5f603334091d6a4ba4997847fb
SUPERVISOR=sup_9bee4e79882ef286
NO_REMINT=YES
NO_REAPPROVE=YES
NO_MANUAL_WAKE=YES
NO_MANUAL_MERGE=YES
CLASSIFY_VS_CURRENT_MAIN=STALE_BASE_ADVANCED (bound base is ancestor of origin/main 9b412777…; authority NOT widened)
```

# PR417_BASE_ADVANCE_BEHAVIOR (exact)

```
On startup reconcile after PR421 install:
  1) discover APPROVED gate automatically (offline scan + recovery wake)
  2) fresh exact revalidation / base classify against origin/main
  3) if EXACT_BIND_STILL_VALID (bound_base == origin/main tip): authorized merge under original contract
  4) if STALE_BASE_ADVANCED: mark gate STALE_BASE_ADVANCED; DO NOT merge; prepare reconcile branch onto current main; write receipt; next = Supervisor on NEW head/COMPLETE then NEW human gate
  5) never remint/re-approve the old gate; never silently widen old approval onto new base
```

# Repair PR421 (corrected)

```
BRANCH=cursor/startup-reconcile-offline-approved-4b54
BASE=9b4127774f60cab69b5ceab8112f2e6ea412adef
KEEP:
  - activation prints reconcile output + evidence artifact
  - wake-once LF/no-BOM runner + origin/main pin + WSL probe
  - offline APPROVED discovery
  - one-shot execution only when exact bind still valid
  - startup/restart recovery; duplicate/replay safety; no hourly polling
  - wake = notification not authority
REMOVED:
  - remote-revalidate base fast-forward authority widening
ADDED:
  - STALE_BASE_ADVANCED classify + mark stale + prepare reconcile branch
SMOKE: wake 17/17; park-continue 16/16
```

# Policy checklist (pre-Supervisor)

```
BASE_BIND_POLICY_CHANGED=NO
OLD_APPROVAL_AUTHORITY_WIDENED=NO
PR417_BASE_ADVANCE_BEHAVIOR=discover→revalidate→STALE_BASE_ADVANCED fail-closed + prepare reconcile OR exact-bind merge
STALE_BASE_ADVANCE_FAILS_CLOSED=YES
STARTUP_RECONCILE_OUTPUT_SURFACED=YES
OFFLINE_APPROVED_DISCOVERY=YES
INSTALLED_RUNTIME_PINNED=YES
WAKE_RUNNER_BOM_CRLF_SAFE=YES
AUTHORIZED_MERGE_REQUIRES_EXACT_VALID_BIND=YES
```

# Next Exact Action

```
Freeze AUTHORITATIVE HEAD+COMPLETE for corrected tip → OpenAI Supervisor → Discord gate (NEW gate for PR421 repair only) → merge/install → Michael sync+activate only.
PR417 old gate recovered automatically as STALE_BASE_ADVANCED proof path (not silent merge).
```

# Commands Michael Must Run (AFTER PR421 merge — install only)

```powershell
powershell -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\Rick\rick-canonical-sync.ps1"
powershell -ExecutionPolicy Bypass -File .\scripts\rick-discord-live-activate.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\rick-status.ps1
# Expect CONTROLLER_STARTUP_RECONCILE=PASS with printed evidence.
# Expect automatic discover of dhg_c67d54fce75528b9 → STALE_BASE_ADVANCED → reconcile prepare (no remint/re-approve).
```

# Status defect (queued — not this P0)

```
rick-status: NIGHT_SHIFT_LIVE_ACCEPTANCE / ACTIVE_PHASE_MANIFEST_FALLBACK=YES → PR418 after this P0.
```

# Final Closeout

```
NOT_CLOSED — authority-widening removed; awaiting freeze + Supervisor on corrected PR421
```
