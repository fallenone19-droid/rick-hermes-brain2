# Night Shift Runbook (implementation-accurate)

**Updated:** 2026-09-18 (session `2026-09-18T22:08:54Z`, NS-P25 park-continue)  
**Audience:** Rick / Cursor Night Shift agents  
**Authority:** Ordinary internal engineering only

## Lifecycle

1. Start with explicit Michael instruction (`BEGIN RICK NIGHT SHIFT`).
2. Create **exactly one** canonical handoff under `rick/reviews/night-shift/RICK_NIGHT_SHIFT_HANDOFF__<start>__IN_PROGRESS.md`.
3. Remove DONE work via `matchDiscoveryAgainstCompleted` before queueing.
4. Event-driven loop (no hourly polling): admit → select → lease → implement → test → review → hash → merge → postmerge → fingerprint → next.
5. On HUMAN_REQUIRED: `parkHumanAndContinue` — do **not** stop the session. Continuous-controller discovery consult (`consultNightShiftDiscoveryForStage` / `nightShiftDiscoveryDisposition`) also park-and-continue — never `WAITING_HUMAN` interrupt for discovery PARK_HUMAN.
6. End session only when queue exhausted safely or unsafe stop; rename handoff end timestamp; write morning summary block.

## Resume-before-spawn

Use `evaluateSpawnGate` before creating workers/PRs/reviews:

- `SKIP_ALREADY_DONE` / `PARK_HUMAN` / `RESUME` / `SPAWN`
- Prefer existing worker, branch, PR, review, fingerprint, or active lease
- Duplicate queue/callback events are idempotent-ignored (`duplicate_event_ignored`)

## Worker ownership

`acquireTaskLease` / `heartbeatLease` / `markLeaseExpired` / `reclaimStaleLease`:

- One ACTIVE owner per task
- Collision → `lease_held_by_other_worker`
- Expired path: ACTIVE → EXPIRED → RECLAIMED → task returns READY

## OpenAI review + exact hash

Require identical:

`REVIEWED_DIFF_HASH` = `FINAL_DIFF_HASH` = `CURRENT_PR_DIFF_HASH`

Use `evaluateHashBinding` (session `hashesMatch` delegates to it). Reject stale approvals and source-changed-after-review. Finalize handoff **before** review when handoff is in the PR tip.

## Merge behavior

Auto-merge only `ordinary-bounded-development` when policy + OpenAI APPROVE + hash PASS.  
Never auto-merge Stage 605 TI-D6C/D/E, C2B, BOG, secrets, Decision C/D, or HUMAN_REQUIRED.

If Origin token lacks merge scope → PARK merge, subscribe, continue.

## Post-merge + fingerprints

Verify tip on main; add completion fingerprint only for ordinary engineering PRs.  
BOOKKEEPING_ONLY fingerprint PRs are forbidden (`NIGHT_SHIFT_BOOKKEEPING_ONLY_RULE`).

## One-handoff rule

One Night Shift session handoff file. Supporting `*_AUDIT` / packets / closeouts are not handoffs. Optional `/opt/cursor/artifacts` mirror only.

## RECONCILE_REQUIRED

Unknown external effect, corrupted durable state → `RECONCILE_REQUIRED`, no blind retry (`failure-fixtures`).

## Walls (this era)

```
STAGE_605_STATUS = PARKED_HUMAN
TI_D6C/D6D/D6E = NOT_AUTHORIZED
TI_C2B = DEFERRED_BLOCKED_BY_TI_D
BUSINESS_OPERATIONS_GATE = CLOSED
TENANT_ISOLATION_VERIFIED = NO
HOURLY_POLLING = OFF
MULTI_AGENT_SYSTEM_COMPLETION_STARTED = NO
```

## Windows sync (Michael)

Desktop folder is sync-only — not Git source checkout:

```powershell
cd "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
powershell -ExecutionPolicy Bypass -File .\scripts\sync-hermes.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\rick-status.ps1
```

## Modules

| Module | Role |
|--------|------|
| `session-controller.ts` | Queue / park-and-continue / events |
| `spawn-gate.ts` | Resume-before-spawn + discovery admission |
| `worker-lease.ts` | Ownership / reclaim |
| `hash-binding.ts` | Exact-hash gate |
| `failure-fixtures.ts` | Crash/unknown-effect library |
| `pipeline.ts` | Ordinary merge pipeline transitions |
| `perf.ts` | Discovery guard measurements |
| `status.ts` + CC `/night-shift` | Read-only observability |
