# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
ONE_CANONICAL_MARKDOWN_HANDOFF_FILE=YES
BUILD_MODE=CLOUD_LAND_AUTOSYNC_STALE_CLEAR_ROADMAP_SEED
RUN_ID=cloud-land-autosync-stale-seed
UPDATED_AT=2026-10-08T20:56:00Z
CURRENT_STAGE=IMPLEMENTING
AUTHORIZED_SCOPE=CLOUD_LAND_AUTOSYNC_STALE_CLEAR_ROADMAP_SELECTION_SEED_ONLY
LIVE_A_G_RUN_AUTHORIZED=NO
CONTINUOUS_AUTONOMY_CLAIMED=NO
REAL_AI_CODING_WORKER_AUTOLAUNCH=NOT_YET_PROVEN
RICK_CURSOR_CLOUD_WORKER_LAUNCH_ENABLED=NOT_SET_THIS_PR
NO_HOST_OVERLAY=YES
HUMAN_ACTION_REQUIRED=YES
HUMAN_GATE_REQUIRED=YES
POST_SUPERVISOR_TIP_MUTATION=NO after freeze
POST_LAND_VIA=POST_APPROVE_AUTO_SYNC
```

# Scope (ONE PR)

1. Cloud-land auto-sync: on local `HUMAN_GATE_APPROVED` for `PR_MERGE`, event-driven wait ≤60 min until `origin/main` contains `bound_head`, queue auto-sync; `rick-post-approve-auto-sync.ps1` posts PASS/FAIL to `#ricks-approvals`. Also queue on `SUPERSEDED_WITHOUT_EXECUTION` (cloud already landed).
2. Clear stale `APPROVED_PENDING_RESUME` (PR417 class) from waiting ledger + escalate matching roadmap tasks.
3. Seed 1–3 dependency-ordered roadmap tasks; prove `selectOnly` scheduler tick picks READY root with **no Cursor launch**.

# Walls

```
LIVE_A_G_RUN_AUTHORIZED=NO
CONTINUOUS_AUTONOMY_CLAIMED=NO
REAL_AI_CODING_WORKER_AUTOLAUNCH=NOT_YET_PROVEN
RICK_CURSOR_CLOUD_WORKER_LAUNCH_ENABLED=OFF (this PR)
HOURLY_UNATTENDED_POLLING=OFF
NO_HOST_OVERLAY=YES
```

# Tests (cloud)

```
npm run smoke:cloud-land-autosync-stale-seed
npm run smoke:roadmap-selection-seed
npx tsx scripts/rick-post-approve-auto-sync-smoke.ts
npm run smoke:human-gate-park-continue
npm run smoke:worker-orchestrator-fac
```

# Windows proof (Michael — selection only)

After land + sync:

```powershell
cd "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
powershell -ExecutionPolicy Bypass -File .\scripts\sync-hermes.ps1
wsl -d Ubuntu -- bash -lc 'cd /home/omni/rick-hermes-brain2 && npm run seed:roadmap-selection'
```

Expect: `PASS ROADMAP_SELECTION_ONLY_SEED`, `next_action=SELECTED_ONLY`, `launched_job_id=null`, `CURSOR_LAUNCH=DISABLED`.

# Next-stage note (NOT this PR): enabling cursor-cloud worker

See PR description / final agent reply: `CURSOR_API_KEY`, `RICK_CURSOR_CLOUD_WORKER_LAUNCH_ENABLED=1`, spend cap Michael sets, cost counting via Cursor Agents API usage (adapter does not meter dollars today).

# Next Exact Action

Freeze COMPLETE → Supervisor → mint NEW gate → Discord dispatch → APPROVE → land → auto-sync (new path).
