# FULL AUTONOMOUS COMMAND CENTER — BUILD FAILURE LEDGER

```
BUILD_MODE=FULL_AUTONOMOUS_COMMAND_CENTER_END_TO_END
OWNER=MICHAEL
LEDGER_KIND=development_evidence_not_runtime_authority
UPDATED_AT=2026-10-07T20:20:00Z
BRANCH=cursor/ps51-native-process-compat-evidence-4b54
BASE=39ed5de4c03945d3e96e32a21e15f38153329461
TIP_AT_LEDGER_OPEN=cc488c2001c1a6acb19000160d875f19fef15365
STOP_AT_FIRST_ERROR=NO
REPAIR_ALL_DISCOVERABLE_FAILURES=YES
```

## Status legend

`OPEN` · `REPAIRING` · `RETEST` · `PASS` · `EXTERNAL_BLOCKER` · `HUMAN_BLOCKER`

---

### ISSUE_ID=FAC-001

```
COMPONENT=ps51-native-process
DISCOVERED_BY=live_windows_acceptance_pr423_postmerge
SYMPTOM=wake-once vanishes after CANONICAL_REPO before WSL probe; activate lacks terminal ExitCode
ROOT_CAUSE=PS51_UNSAFE_DataReceivedEventHandler + missing NATIVE_PROCESS_* / reconcile terminal evidence
DEPENDENCIES=none
SEVERITY=HIGH
BLOCKS_OTHER_WORK=NO
REPAIR=ReadToEndAsync drain + NATIVE_PROCESS_* markers + activate PID/EXIT/PASS|FAIL (tip cc488c20)
TEST=scripts/rick-native-captured-invoke-smoke.ps1 + structural wake-once markers
STATUS=PASS
NOTE=LIVE_WINDOWS_ACCEPTANCE still PENDING until Michael runs post-land proof
```

### ISSUE_ID=FAC-002

```
COMPONENT=rick-worker-orchestrator
DISCOVERED_BY=inventory
SYMPTOM=src/lib/rick-worker-orchestrator/ missing; Cursor spawn is policy-only
ROOT_CAUSE=orchestrator layer never built; night-shift continuation-trigger stubs spawn API
DEPENDENCIES=cursor-cloud-worker-adapter, worker-job-store, scheduler, result-ingest
SEVERITY=CRITICAL
BLOCKS_OTHER_WORK=NO
REPAIR=implement generic WorkerAdapter + scheduler + durable jobs + Cursor Cloud adapter
TEST=scripts/rick-worker-orchestrator-fac-smoke.ts
STATUS=PASS
```

### ISSUE_ID=FAC-003

```
COMPONENT=task-state-machine
DISCOVERED_BY=inventory
SYMPTOM=waiting ledger has park/resume kinds but not full READY/RUNNING/DONE/FAILED_RETRYABLE/ESCALATED roadmap SM
ROOT_CAUSE=partial SM in waiting-tasks + continuous-controller phases only
DEPENDENCIES=worker-orchestrator scheduler
SEVERITY=HIGH
BLOCKS_OTHER_WORK=NO
REPAIR=durable roadmap task-state store with full transition set
TEST=FAC scenario A–G in smoke
STATUS=PASS
```

### ISSUE_ID=FAC-004

```
COMPONENT=command-center-ui
DISCOVERED_BY=inventory
SYMPTOM=no dedicated /controller /roadmap /workers /permanent-ai-team /event-stream /health panes
ROOT_CAUSE=IA maps Mission/System routes; Live Ops only partial
DEPENDENCIES=orchestrator read-model
SEVERITY=MEDIUM
BLOCKS_OTHER_WORK=NO
REPAIR=add FAC panes wired to durable read-model (existing CC app)
TEST=control-center test/fac-orchestrator-panes.test.js
STATUS=PASS
```

### ISSUE_ID=FAC-005

```
COMPONENT=permanent-ai-team
DISCOVERED_BY=inventory
SYMPTOM=32-agent registry lacks ROLE=ORCHESTRATOR_AI; navigator is closest
ROOT_CAUSE=roster locked without orchestrator role marker
DEPENDENCIES=none
SEVERITY=MEDIUM
BLOCKS_OTHER_WORK=NO
REPAIR=add Orchestrator AI logical role (advisory only; not durable scheduler)
TEST=roster/registry assertions in FAC smoke
STATUS=PASS
```

### ISSUE_ID=FAC-006

```
COMPONENT=cursor-cloud-worker-adapter
DISCOVERED_BY=inventory + API probe
SYMPTOM=no real POST /v1/agents/{id}/runs or create path in repo
ROOT_CAUSE=spawn policy decision-only
DEPENDENCIES=CURSOR_API_KEY (present in cloud), NO_SPEND wall
SEVERITY=CRITICAL
BLOCKS_OTHER_WORK=NO
REPAIR=real adapter with observe/launch/reconcile; spend-gated live launch; mock for scenarios
TEST=GET known agent + mock launch scenarios + optional live launch flag
STATUS=PASS
NOTE=LIVE_CURSOR_PROVIDER_ACCEPTANCE=PENDING until controlled live run evidence
```

### ISSUE_ID=FAC-007

```
COMPONENT=historical-gate-reconcile
DISCOVERED_BY=owner + prior PR423 land
SYMPTOM=Windows APPROVED mirrors must not re-execute PR423/421/417
ROOT_CAUSE=local mirror vs canonical CONSUMED/main tip drift
DEPENDENCIES=stale-base-reconciliation, offline-approved-recovery
SEVERITY=HIGH
BLOCKS_OTHER_WORK=NO
REPAIR=existing SUPERSEDED_WITHOUT_EXECUTION / STALE_BASE_ADVANCED paths; verify in smoke
TEST=controller-event-wake-consumer + FAC scenario I
STATUS=PASS
```

### ISSUE_ID=FAC-008

```
COMPONENT=live-windows-acceptance
DISCOVERED_BY=owner policy
SYMPTOM=cloud cannot prove PS5.1 live ExitCode / Discord bridge
ROOT_CAUSE=no Windows host in this environment
DEPENDENCIES=Michael PC after land
SEVERITY=HIGH
BLOCKS_OTHER_WORK=NO
REPAIR=n/a code — park as EXTERNAL/HUMAN for live proof
TEST=WINDOWS_LIVE_DISPATCH after merge
STATUS=EXTERNAL_BLOCKER
```

### ISSUE_ID=FAC-009

```
COMPONENT=live-discord-acceptance
DISCOVERED_BY=owner policy
SYMPTOM=live Discord approve→wake chain not runnable in cloud
ROOT_CAUSE=no Discord runtime here
DEPENDENCIES=Michael Discord + gate
SEVERITY=MEDIUM
BLOCKS_OTHER_WORK=NO
REPAIR=park; structural bridge tests continue
TEST=park-continue + wake-inbox smokes
STATUS=HUMAN_BLOCKER
```

### ISSUE_ID=FAC-010

```
COMPONENT=auto-chain-liveness
DISCOVERED_BY=owner direction
SYMPTOM=worker finish → next task may still require human continue in practice
ROOT_CAUSE=missing WORKER_RUN_FINISHED → scheduler select → launch loop
DEPENDENCIES=FAC-002, FAC-003
SEVERITY=CRITICAL
BLOCKS_OTHER_WORK=NO
REPAIR=event-driven auto-chain in orchestrator scheduler; HOURLY_UNATTENDED_POLLING=OFF
TEST=scenario A/C/E
STATUS=PASS
```

---

## Wave log

| Wave | Action | Result |
|------|--------|--------|
| 0 | Inventory | Gaps FAC-002…010 recorded |
| 1 | PS5.1 tip verify | FAC-001 PASS (structural); live PENDING |
| 2 | Orchestrator + Cursor adapter + FAC scenarios | PASS |
| 3 | CC FAC panes + ORCHESTRATOR_AI + FG alias | PASS |
| 4 | Continuous controller → orchestrator liveness hook | PASS |
| 5 | Whole-system review C1–C8 + H1/H2 fixes | PASS |

### ISSUE_ID=FAC-011

```
COMPONENT=scheduler-launch-safety
DISCOVERED_BY=whole_system_review
SYMPTOM=failed launch could mark RUNNING; duplicate launch; 409 foreign run bind; unwired bridge
ROOT_CAUSE=fallthrough + missing claim/idempotency + dual ledger
DEPENDENCIES=FAC-002
SEVERITY=CRITICAL
BLOCKS_OTHER_WORK=NO
REPAIR=claim-before-launch; no re-launch active/terminal; 409=retryable; wire human-gate bridge; startup FAC reconcile in CLI
TEST=smoke:worker-orchestrator-fac + park-continue + wake-consumer
STATUS=PASS
```

### ISSUE_ID=FAC-012

```
COMPONENT=canonical-handoff-bind
DISCOVERED_BY=owner_consistency_review
SYMPTOM=tip handoff HEAD=582fe51c while frozen tip HEAD=f7908baf; COMPLETE/SUPERVISOR/GATE placeholders; CURRENT_STAGE=FREEZE_SUPERVISOR stale
ROOT_CAUSE=freeze-ready docs commit recorded parent HEAD instead of tip; post-Supervisor tip mutation forbidden so bind stayed wrong in tip
DEPENDENCIES=none
SEVERITY=HIGH
BLOCKS_OTHER_WORK=YES (blocks human gate dispatch until single bind)
REPAIR=consistency repair commit + new freeze/Supervisor/gate; MACHINE_RECEIPT holds exact post-freeze bind; tip uses PENDING_FREEZE until freeze
TEST=git rev-parse + COMPLETE recompute + gate SHA256 + handoff single-block check
STATUS=REPAIRING
```

### ISSUE_ID=FAC-013

```
COMPONENT=pr424-land-bootstrap-circle
DISCOVERED_BY=owner_consistency_review
SYMPTOM=Discord APPROVE→wake land path requires wake-once WSL park-continue; PR423 Windows wake-once broken; sync only installs origin/main
ROOT_CAUSE=chicken-egg: FAC repair not on main; pre-FAC launcher cannot execute merge
DEPENDENCIES=FAC-001 live Windows
SEVERITY=CRITICAL
BLOCKS_OTHER_WORK=YES (blocks Discord-wake land; not all implementation)
REPAIR=OWNER_BOOTSTRAP_REQUIRED (cloud executeAuthorizedMerge) — not a Windows wake fix for pre-land
TEST=path audit vs PR423 bootstrap evidence
STATUS=HUMAN_BLOCKER
NOTE=replaces/clarifies that FAC-009 alone is insufficient; land needs owner bootstrap
```

## Totals (rolling)

```
FAILURE_LEDGER_TOTAL=13
FAILURE_LEDGER_RESOLVED=9
FAILURE_LEDGER_EXTERNAL=1
FAILURE_LEDGER_HUMAN=2
FAILURE_LEDGER_OPEN_OR_REPAIRING=1
```
