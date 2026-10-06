# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
ONE_CANONICAL_MARKDOWN_HANDOFF_FILE=YES
STAGE_ID=controller-event-wake-consumer
RUN_ID=owner-p0-wake-consumer-repair-2026-10-06
UPDATED_AT=2026-10-06T21-05-00Z
OBJECTIVE=EVENT_DRIVEN_CONTROLLER_WAKE_APPROVE_AND_10M_DEADLINE_NO_HOURLY_POLL
CURRENT_STAGE=WAITING_HUMAN_BOOTSTRAP_AUTHORIZE_MERGE_INSTALL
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
PR=419
BRANCH=cursor/controller-event-wake-consumer-4b54
PR_BASE_REF=main
PR_BASE_SHA=8275498d7d77ea5f603334091d6a4ba4997847fb
FINAL_REMOTE_HEAD=83f385f12cf9c4d4200dc47068f338bb95d2201d
COMPLETE_DIFF_SHA256=37a1e6f3611393cf4f04aa2c732352f1dda6d7d5f782728c78336d0613aef0e2
SUPERVISOR_REVIEW_ID=sup_3ec1d8cdc45d5394
SUPERVISOR_DECISION=APPROVE
SUPERVISOR_BIND_MATCH=YES
POST_SUPERVISOR_REPO_MUTATION=NO
GATE_ID=dhg_cba241a1b832edfe
GATE_STATUS=PENDING
RAW_GATE_SHA256=5b23f0e4bfd4c1db41772f7030d5fb14ef00b62e474fa78771b4fcbfd9fe2e3d
DISCORD_MESSAGE_ID=null
DISCORD_MESSAGE_SENT=NO
MERGE_AUTHORIZED=NO
HUMAN_ATTENTION_REQUIRED=YES
NEXT_EXACT_ACTION=Michael one-time bootstrap AUTHORIZE merge/install of PR419 wake-consumer repair (then sync+activate; do NOT re-approve PR417)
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

# Exact Bind — this repair PR419

```
PR=419
HEAD=83f385f12cf9c4d4200dc47068f338bb95d2201d
BASE=8275498d7d77ea5f603334091d6a4ba4997847fb
COMPLETE_DIFF_SHA256=37a1e6f3611393cf4f04aa2c732352f1dda6d7d5f782728c78336d0613aef0e2
SUPERVISOR_REVIEW_ID=sup_3ec1d8cdc45d5394
SUPERVISOR_DECISION=APPROVE
GATE_ID=dhg_cba241a1b832edfe
RAW_GATE_SHA256=5b23f0e4bfd4c1db41772f7030d5fb14ef00b62e474fa78771b4fcbfd9fe2e3d
RUN_ID=controller-event-wake-consumer-pr419
STAGE_ID=controller-event-wake-consumer
ARTIFACT_DIR=/opt/cursor/artifacts/PR_CONTROLLER_EVENT_WAKE_CONSUMER/
PR_URL=https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/419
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
POST_INSTALL_PROOF=activate reconcile / wake consumer must auto-process this gate with Michael doing nothing else
```

# Exact Bind — PR414 live acceptance (DO NOT TOUCH YET)

```
PR=414
STATUS=BLOCKED_UNTIL_WAKE_CONSUMER_LIVE_PROOFS
REQUIRED_BEFORE_PR414:
  1) PR419 wake repair installed
  2) preserved PR417 auto-merged via approval-event wake
  3) real 10m timeout park test
  4) late APPROVE auto-wake resume test
```

# OpenAI Supervisor Review

```
SUPERVISOR_REVIEW_ID=sup_3ec1d8cdc45d5394
DECISION=APPROVE
BOUND_COMPLETE_MATCH=YES
MACHINE_RECEIPT=/opt/cursor/artifacts/PR_CONTROLLER_EVENT_WAKE_CONSUMER/MACHINE_RECEIPT_POST_FREEZE.json
POST_SUPERVISOR_REPO_MUTATION=NO
```

# Human Decision Gate / Discord Human Gate

```
GATE_ID=dhg_cba241a1b832edfe
STATUS=PENDING
CHANNEL=#ricks-approvals (1555002829209600060)
ALLOWLISTED_PATH=.hermes/development/discord-human-gates/dhg_cba241a1b832edfe.json
ARTIFACT_GATE=/opt/cursor/artifacts/PR_CONTROLLER_EVENT_WAKE_CONSUMER/dhg_cba241a1b832edfe.json
DISPATCH_HELPER=/opt/cursor/artifacts/PR_CONTROLLER_EVENT_WAKE_CONSUMER/WINDOWS_LIVE_DISPATCH_EXACT.ps1
DISCORD_MESSAGE_SENT=NO
```

# Authorization Status

```
BUSINESS_OPERATIONS_GATE=CLOSED
LIVE_AUTHORITY_DECISION_D=NOT_AUTHORIZED
AUTHORITY_EXPANSION=NO
HOURLY_UNATTENDED_POLLING=OFF
MERGE_AUTHORIZED=NO
BOOTSTRAP_REQUIRED_BECAUSE_WAKE_CONSUMER_NOT_YET_INSTALLED=YES
BOOTSTRAP_REQUEST=ONE_TIME_OWNER_AUTHORIZE_MERGE_AND_INSTALL_PR419_WAKE_CONSUMER_REPAIR
AFTER_INSTALL_NO_FURTHER_MANUAL_WAKE_BOOTSTRAP=YES
```

# Tests

```
npm run smoke:human-gate-park-continue → 16/16 PASS
npm run smoke:controller-event-wake-consumer → 14/14 PASS
npm run acceptance:autonomous-controller → PASS
```

# Open Blockers

```
1. Wake consumer not yet installed on Windows — cannot self-wake until PR419 merges + sync + activate
2. One-time owner bootstrap authorization required for THIS repair only
3. After install: prove PR417 auto-consume, then 10m park, then late approve — only then PR414
```

# Next Exact Action

```
Michael: one-time bootstrap AUTHORIZE merge+install of PR419 (wake-consumer repair).
Then Windows sync + live-activate.
Do NOT remint/re-approve PR417.
Post-install reconcile must auto-process preserved APPROVED PR417.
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
NOT_CLOSED — awaiting bootstrap authorize → merge/install → live wake proofs (PR417 auto + 10m park + late approve) before PR414
```
