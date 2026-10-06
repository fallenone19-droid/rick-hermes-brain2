# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
ONE_CANONICAL_MARKDOWN_HANDOFF_FILE=YES
STAGE_ID=controller-event-wake-consumer
RUN_ID=owner-p0-wake-consumer-repair-2026-10-06
UPDATED_AT=2026-10-06T21-00-00Z
OBJECTIVE=EVENT_DRIVEN_CONTROLLER_WAKE_APPROVE_AND_10M_DEADLINE_NO_HOURLY_POLL
CURRENT_STAGE=IMPLEMENTATION_READY_FOR_FREEZE_SUPERVISOR_GATE
```

# Current Status

```
IMPLEMENTATION_STARTED=YES
WORKFLOW_COMPLETE=NO
PR414_ACCEPTANCE_BLOCKED_UNTIL_WAKE_PROOFS=YES
BOOTSTRAP_REQUIRED_BECAUSE_WAKE_CONSUMER_NOT_YET_INSTALLED=YES
BOOTSTRAP_EXCEPTION_SCOPE=WAKE_CONSUMER_REPAIR_PR_ONLY
MANUAL_WAKE_BOOTSTRAP_AFTER_THIS_INSTALL=FORBIDDEN
HOURLY_UNATTENDED_POLLING=OFF
SLEEP_600_FORBIDDEN=YES
WAKE_TRIGGER_IS_NOT_AUTHORITY=YES
AUTHORITY=DURABLE_APPROVED_GATE
CONTROLLER_WAKE_CONSUMER_MODEL=EVENT_DRIVEN_FILE_WAKE_PLUS_ONESHOT_DEADLINE
HUMAN_ATTENTION_REQUIRED=YES
NEXT_EXACT_ACTION=Freeze + Supervisor + Discord mint → Michael one-time bootstrap authorize merge/install → then auto-process preserved PR417
```

# Production wake mechanism (exact)

```
MECHANISM=Hermes Discord handler enqueue + detached rick-controller-wake-once.ps1
         + WSL one-shot CLI park-continue/reconcile
         + Windows schtasks ONCE for 10m deadline
         + activate startup reconcile

FLOW_APPROVE:
  Discord APPROVE
  → durable gate APPROVED (handler.py save_gate)
  → durable wake event (controller_wake_event_v1)
  → trigger_controller_wake_once (detached powershell)
  → rick-controller-wake-once.ps1 -Mode park-continue
  → wsl -e bash runner → npx tsx rick-autonomous-controller-cli.ts park-continue
  → reconcile + fire overdue deadline arms + tickHumanGateParkContinue
  → APPROVED_PENDING_RESUME (gate remains authority)
  → fresh revalidate / authorized action / consume / replay reject / receipt

FLOW_DEADLINE:
  live-dispatch ATTACH success
  → DISPATCHED_AT + FOREGROUND_WAIT_DEADLINE_AT (+10m)
  → durable arm JSON under hermes/rick-controller-deadline-arms
  → schtasks /Create /SC ONCE at deadline
  → at deadline: park-continue tick
  → if still PENDING: HUMAN_GATE_FOREGROUND_WAIT_EXPIRED + PARKED_AWAITING_HUMAN
  → if APPROVED already: cancel arm; process approval

FLOW_RESTART:
  rick-discord-live-activate.ps1 end → wake-once -Mode reconcile
  → overdue pending → park; offline APPROVED → resume path
```

# Exact Bind — this repair (filled after freeze)

```
PR=TBD
BRANCH=cursor/controller-event-wake-consumer-4b54
PR_BASE_REF=main
PR_BASE_SHA=8275498d7d77ea5f603334091d6a4ba4997847fb
FINAL_REMOTE_HEAD=TBD_AFTER_PUSH
COMPLETE_DIFF_SHA256=TBD_AFTER_FREEZE
SUPERVISOR_REVIEW_ID=TBD
SUPERVISOR_DECISION=TBD
GATE_ID=TBD
GATE_STATUS=TBD
DISCORD_MESSAGE_ID=null
MERGE_AUTHORIZED=NO
```

# Exact Bind — PR417 preserved approval (DO NOT REMINT / DO NOT RE-APPROVE)

```
PR=417
HEAD=38ba93eececd965335f78c2cfa701aefb57985e9
COMPLETE=0950a1ca772ac25e9d750885edc36a9c220a80917623d4dea6f4d3885cff8345
SUPERVISOR=sup_9bee4e79882ef286
GATE=dhg_c67d54fce75528b9
DISCORD_MESSAGE_ID=1557130600962326589
STATUS=APPROVED
CONSUMED_AT=null
PARKED_AS=APPROVED_AWAITING_WAKE_CONSUMER_REPAIR_INSTALL
PRESERVE_ARTIFACT=/opt/cursor/artifacts/PR417_APPROVED_PRESERVED/
REMINT=NO
REAPPROVE=NO
POST_INSTALL_PROOF=controller must auto-discover/process this gate without Michael action
```

# Exact Bind — PR414 live acceptance (DO NOT TOUCH YET)

```
PR=414
STATUS=BLOCKED_UNTIL_WAKE_CONSUMER_LIVE_PROOFS
REQUIRED_BEFORE_PR414:
  1) wake repair installed
  2) preserved PR417 auto-merged via approval-event wake
  3) real 10m timeout park test
  4) late APPROVE auto-wake resume test
```

# Tests

```
npm run smoke:human-gate-park-continue → 16/16 PASS
npm run smoke:controller-event-wake-consumer → 14/14 PASS
npm run acceptance:autonomous-controller → PASS
```

# Authorization Status

```
BUSINESS_OPERATIONS_GATE=CLOSED
LIVE_AUTHORITY_DECISION_D=NOT_AUTHORIZED
AUTHORITY_EXPANSION=NO
HOURLY_UNATTENDED_POLLING=OFF
MERGE_AUTHORIZED=NO
BOOTSTRAP_REQUIRED_BECAUSE_WAKE_CONSUMER_NOT_YET_INSTALLED=YES
```

# Open Blockers

```
1. Wake consumer not yet installed on Windows — cannot self-wake until this PR merges + sync + activate
2. One-time owner bootstrap authorization required for THIS repair only
3. After install: prove PR417 auto-consume, then 10m park, then late approve — only then PR414
```

# Next Exact Action

```
1. Commit/push/create PR on cursor/controller-event-wake-consumer-4b54
2. Freeze COMPLETE.patch + Supervisor review + Discord human gate mint
3. Report to Michael with BOOTSTRAP_REQUIRED_BECAUSE_WAKE_CONSUMER_NOT_YET_INSTALLED=YES
4. Await one-time owner authorize → merge/install → reconcile processes PR417
```

# Commands Michael Must Run (after bootstrap authorize + merge)

```powershell
cd "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
powershell -ExecutionPolicy Bypass -File .\scripts\sync-hermes.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\rick-discord-live-activate.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\rick-status.ps1
# Activate-end reconcile should auto-process preserved APPROVED PR417 gate.
# No "continue" chat command. No re-approve.
```

# Final Closeout

```
NOT_CLOSED — awaiting freeze/Supervisor/Discord gate + bootstrap merge/install + live wake proofs
```
