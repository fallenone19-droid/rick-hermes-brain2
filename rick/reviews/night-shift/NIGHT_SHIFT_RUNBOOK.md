# Night Shift Runbook (implementation-accurate)

**Updated:** 2026-09-19 (daytime docs: PROCESS_RESTART capability vs armed; fingerprint catch-up; accounting semantics)  
**Audience:** Rick / Cursor Night Shift agents  
**Authority:** Ordinary internal engineering only  
**Current mode:** `RICK_MODE=NIGHT_SHIFT` · `NIGHT_SHIFT_ACTIVE=YES` · `NIGHT_SHIFT_TIMER_ARMED=YES` (one-shot session-scoped; HOURLY_POLLING=OFF)

## Lifecycle

1. Start with explicit Michael instruction (`BEGIN RICK NIGHT SHIFT`).
2. Create **exactly one** canonical handoff under `rick/reviews/night-shift/RICK_NIGHT_SHIFT_HANDOFF__<start>__IN_PROGRESS.md`.
3. Remove DONE work via `matchDiscoveryAgainstCompleted` before queueing (taskId index fast path is on). **PRS_161_203_DONE=YES** — do not rediscover #161–#203 unless REAL_REGRESSION.
4. On every fresh process / agent turn that continues an ACTIVE session: call `bootResumeNightShiftFromDurableState` (or CLI `scripts/rick-night-shift-boot-resume.ts`) **before** admitting new work.
5. Event-driven loop (no hourly polling): admit → select → lease → implement → test → review → hash → merge → postmerge → fingerprint → next.
6. On HUMAN_REQUIRED: `parkHumanAndContinue` / `parkHumanAndContinueWithFallback` — do **not** stop the session. Continuous-controller discovery consult (`consultNightShiftDiscoveryForStage` / `nightShiftDiscoveryDisposition`) also park-and-continue — never `WAITING_HUMAN` interrupt for discovery PARK_HUMAN.
7. Accrue **active** work via durable **interval-union** semantics (real elapsed RUNNING/REPAIRING only — #228/`fp-pr-228`):
   - Prefer `completeTaskAndPersist` / `completeTask` — closes the open execution interval and recomputes `activeWorkMs = union(intervals)` capped by session wall clock.
   - `startTask` / `beginRepair` open intervals; `parkHuman` / lease reclaim / process exit seal them (idle / blocked / `PARKED_HUMAN` waiting does **not** count).
   - Parallel workers use **union, not sum** — overlapping work cannot exceed wall clock (e.g. 20m∪20m overlap → 30m, not 40m).
   - Fabricated / guessed `activeWorkMsDelta` and `recordActiveWorkMs(n)` numeric deltas are **rejected** (cannot satisfy the 10h gate).
   - Process restart / resume must **not** double-count sealed intervals — persisted union + fresh segment only.
   - Pipeline `activeWorkMs` stays diagnostic-only; `applyPipelineDoneToSession` does **not** transfer fabricated pipeline sums.
   - Hard invariant: `ACTIVE_WORK_MS <= SESSION_WALL_CLOCK_MS`. Never leave durable `activeWorkMs=0` after COMPLETED/DONE work that had a real interval.
8. When any park/block/merge-capability resolves: call `resolveBlockAndContinue` (emits `BLOCK_RESOLVED`) then select → resume-before-spawn → admit/start — **no human message required**.
9. If `ACTIVE`/`PARKED_HUMAN_CONTINUE` with no running task: call `reconcileActiveSession` (event-driven idle reconcile — **not** hourly polling). Invariant: `ACTIVE_SESSION_WITH_ELIGIBLE_WORK_CANNOT_HAVE_NO_ACTIVE_TASK`.
10. `endSession` is gated by `evaluateSessionCompletionGate`: `MINIMUM_ACTIVE_WORK_MS` = 10 hours. Below minimum, completion is refused unless `NO_SAFE_USEFUL_WORK_REMAINS` or `UNSAFE_SYSTEM_STATE_REQUIRES_HUMAN`. Never silent early stop.
11. End session only when gate allows; rename handoff end timestamp; write morning summary block.

## Continuation mechanism (cross-turn / cross-process)

```
CONTINUATION_MECHANISM =
  Durable session JSON (saveSessionFile) + fresh-process bootResumeNightShiftFromDurableState
  (reload → reclaimAbandonedWorkers → reconcileActiveSession → save).
  In-process events: BLOCK_RESOLVED / IDLE_RECONCILED / QUEUE_MUTATED / TASK_COMPLETED.
EVENT_SOURCE =
  Session controller events + explicit boot-resume on new process start.
  HOURLY_POLLING = OFF (never used for continuation). No permanent scheduler.
PROCESS_RESTART_CAPABILITY =
  cursor_subscribe_timer (live-proven). Distinct from currently-armed state.
PROCESS_RESTART_TRIGGER (capability status) =
  PASS — NS-P71 live one-shot proof PASS; PROCESS_B autonomous wake PASS;
  SESSION_RELOAD PASS; AUTO_RECONCILE_AFTER_RELOAD PASS.
DEFAULT_TIMER_ARMED_STATE =
  NO — a Night Shift does NOT keep a timer permanently armed.
NIGHT_SHIFT_TIMER_ARMED (current) =
  NO (outside an authorized session; timer consumed/disarmed after firing).
SESSION_SCOPED_ONE_SHOT_RULES =
  Explicit Michael BEGIN for Night Shift.
  Timer authorization scoped to THAT session only.
  once=true — no recurring timer; no hourly polling; no permanent scheduler.
  Timer consumed/disarmed after firing; stale generation rejected;
  at most one valid continuation trigger per generation.
WHY_NO_HUMAN_MESSAGE_IS_REQUIRED =
  Once a fresh process invokes bootResume / reconcile / resolveBlockAndContinue,
  next eligible ordinary task is selected and started without a human prompt.
  Creating that fresh process across a cloud-agent exit uses an authorized
  one-shot cursor_subscribe_timer continuation (when armed for the session),
  not a standing daemon.
```

**Capability vs armed (important):**

| Concept | Current |
|---------|---------|
| `PROCESS_RESTART_CAPABILITY` | `cursor_subscribe_timer` exists and is live-proven |
| `PROCESS_RESTART_TRIGGER` (capability) | `PASS` (NS-P71) |
| `DEFAULT_TIMER_ARMED_STATE` | `NO` |
| `NIGHT_SHIFT_TIMER_ARMED` (now) | `NO` — do **not** claim a timer is currently armed |
| `NIGHT_SHIFT_ACTIVE` | `NO` |
| `RICK_MODE` | `NORMAL_DEVELOPMENT` |

**Readiness rule:** Persisted `status=ACTIVE` alone does **not** mean execution continues. Unattended continuation requires an **authorized one-shot restart trigger** for that session. The `cursor_subscribe_timer` path has been live-proven. If no trigger is armed when process-boundary continuation is required, Night Shift must **preserve durable state** and **report the missing wake path** — never pretend execution will continue.

Cross-process proof smoke: `npm run smoke:rick-night-shift-cross-process-continuity`.

## Resume-before-spawn

Use `evaluateSpawnGateWithLeases` (preferred) or `evaluateSpawnGate` before creating workers/PRs/reviews:

- `SKIP_ALREADY_DONE` / `PARK_HUMAN` / `RESUME` / `SPAWN`
- Prefer existing worker, branch, PR, review, fingerprint, or active lease
- `admitCandidate` runs `reclaimAbandonedWorkers` first (`reclaim_before_admit`) so time-expired ACTIVE leases cannot leave a stale mutation owner while SPAWN proceeds
- Duplicate queue/callback events are idempotent-ignored (`duplicate_event_ignored`)

## Worker ownership

`acquireTaskLease` / `heartbeatLease` / `markLeaseExpired` / `reclaimStaleLease` / `releaseLease` / `transitionLeaseState`:

- One ACTIVE owner per task
- Collision → `lease_held_by_other_worker`
- Non-owner heartbeat/release → `not_lease_owner`
- Expired path: ACTIVE → EXPIRED → RECLAIMED → task returns READY
- Durable crash recovery: `saveSessionFile` + `reloadSessionAndReclaim` / `reclaimAbandonedWorkersAndPersist`
- Fresh-process resume: `bootResumeNightShiftFromDurableState`
- Hermes SESSION mirror (NS-P67): canonical `rick/reviews/night-shift/RICK_NIGHT_SHIFT_SESSION.json`; `saveSessionFile` auto-mirrors to `.hermes/development/night-shift/RICK_NIGHT_SHIFT_SESSION.json`; `syncHermesSessionMirror` for explicit refresh; `scripts/sync-hermes.ps1` documents both paths
- Session hygiene (NS-P78): `normalizeSessionHygiene` fixes DONE `phase≠DONE`, releases stray ACTIVE leases on DONE tasks, repairs RUNNING/REPAIRING without an ACTIVE lease, and restores `currentTaskId` from RUNNING when null. Applied on `loadSessionFile` (in-memory) and inside `reconcileActiveSession`. Smoke: `smoke:rick-night-shift-session-hygiene`.
- Continuation wire (NS-P79): `completeTaskAndPersist` calls `persistTaskCompletedContinuation` to commit idempotent `TASK_COMPLETED` events into `RICK_NIGHT_SHIFT_CONTINUATION.json` (canonical + Hermes mirror). Commits receipts only — does **not** by itself arm a timer. Session-scoped one-shot arming (when authorized) is separate. Smoke: `smoke:rick-night-shift-continuation-wire`.
- Lease heartbeat (NS-P80): `recordTaskProgress` / `recordTaskProgressAndPersist` extend ACTIVE `expiresAt` during long IMPLEMENT/REPAIR; `advanceOnEvent` heartbeats when `taskId`+`workerId` are set; `beginRepair` uses the shared path. Smoke: `smoke:rick-night-shift-lease-heartbeat`.

## OpenAI review + exact hash

Require identical:

`REVIEWED_DIFF_HASH` = `FINAL_DIFF_HASH` = `CURRENT_PR_DIFF_HASH`

Use `evaluateHashBinding` (session `hashesMatch` delegates to it; `bindingVerdictReceiptDigest` for provenance). Reject stale approvals and source-changed-after-review. Finalize handoff **before** review when handoff is in the PR tip.

Live tip hash (NS-P69): `computeCurrentPrDiffHash` / `hashExactDiffBytes` capture `git diff <base>...HEAD` (or injected `exactDiff`) with **no `.trim()`** — byte-identical to Development Supervisor `hashExactDiff`. Prefer `validateHashBindingAgainstTip` / `hashesMatchAgainstTip` over ad-hoc `execSync` in review scripts. Pipeline `advancePipeline(..., { exactDiff })` wires tip computation into `HASH_VALIDATE`. Smoke: `smoke:rick-night-shift-tip-hash-helper`.

## Ordinary pipeline

`advancePipeline` + `resumePipelineAfterRepair`:

- Failures at test/review/hash/merge/postmerge → REPAIR (or halt)
- `resumePipelineAfterRepair` returns to TEST and completes retest/re-review → DONE (same candidate)
- Sensitive classes never auto-merge (`sensitive_human_only` also blocks repair-resume)
- `PipelineState.activeWorkMs` accrues diagnostically on successful advances via `activeWorkMsDelta` / `accruePipelineActiveWork` (failures do not accrue) — **not transferred to session**
- Live completion: `applyPipelineDoneToSession` → session `completeTask` (interval-union only)
- Smoke: `smoke:rick-night-shift-active-work-live-path`

### Pipeline ↔ failure-fixture bridge

`mapPipelineFailureToFixtureKind` / `bridgePipelineFailureToSession` / `mapFixtureKindToPipelineFailure`:

| PipelineFailureKind | FailureModeKind | Session action |
|---------------------|-----------------|----------------|
| test_fail | api_timeout | RESUME |
| review_revise | openai_timeout | RESUME |
| hash_mismatch | stale_hash | HALT_RETRY |
| merge_conflict | merge_conflict | REPAIR |
| postmerge_fail | unknown_effect | RECONCILE_REQUIRED |

## Failure → session recovery

`applyFailureFixtureToSession` / `runFailureRecoveryMatrix`:

| Kind | Session action |
|------|----------------|
| crash_after_claim | RESUME same owner |
| crash_after_approve | RESUME AUTO_MERGE (no re-review / no tip mutation) |
| crash_before_fingerprint | RESUME FINGERPRINT (no duplicate merge) |
| crash_during_handoff | REPAIR partial handoff rewrite |
| lost_worker | reclaim → READY |
| merge_conflict / partial_write | REPAIR (partial deletes `os.tmpdir()` temp) |
| unknown_effect / corrupted_state / reconcile_required | RECONCILE_REQUIRED + FAILED_REQUIRES_HUMAN |
| duplicate_event | idempotent ignore |
| stale_hash / invalid_receipt | HALT_RETRY |
| openai_timeout / api_timeout | RESUME (durable event receipt) |

Always `blindRetry=false`.

## Merge behavior

Auto-merge only `ordinary-bounded-development` when policy + OpenAI APPROVE + hash PASS.  
Never auto-merge Stage 605 TI-D6C/D/E, C2B, BOG, secrets, Decision C/D, or HUMAN_REQUIRED.

If Origin token lacks merge scope → PARK merge, subscribe, continue.

## Post-merge + fingerprints

Verify tip on main; add completion fingerprint only for ordinary engineering PRs.  
BOOKKEEPING_ONLY fingerprint PRs are forbidden (`NIGHT_SHIFT_BOOKKEEPING_ONLY_RULE`).

`COMPLETED_FINGERPRINT_REGISTRY.completedPrRange` must equal `[min(fingerprint.pr), max(fingerprint.pr)]` (currently `[129,312]` including `fp-pr-312` inventory tip-ancestor repair). Mirrors under `rick/reviews/night-shift/NIGHT_SHIFT_COMPLETED_FINGERPRINTS.mirror.json` and `.hermes/.../NIGHT_SHIFT_COMPLETED_FINGERPRINTS.json` carry the same range. Closeout-only stamps `#202`/`#204` stay unfingerprinted (BOOKKEEPING_ONLY). `#212` was a continue-branch PR and is not in the fingerprint set. `#309` audit packet remains unfingerprinted (NOT_NS_WORK / open). Live acceptance NS-P81 catch-up fingerprinted `#304`–`#308` + `#310`–`#312`; do **not** invent fingerprints for bookkeeping-only PRs.

## Tool-name hygiene (ordinary)

- Worker `allowedTools` and consequence registry must use live `tools.ts` names.
- Vault write tool is `vault_propose_write` (not stale `vault_write`).
- Trend tool is `trend_analyze` (not stale `trend_run`).
- Stale names fail closed (`UNKNOWN` consequence / allowlist smoke FAIL).

## One-handoff rule

One Night Shift session handoff file. Supporting `*_AUDIT` / packets / closeouts are not handoffs. Optional `/opt/cursor/artifacts` mirror only.

## RECONCILE_REQUIRED

Unknown external effect, corrupted durable state → `RECONCILE_REQUIRED`, no blind retry (`failure-fixtures` + `failure-session-recovery`).

## Observability

- `loadNightShiftStatus` / CC `loadNightShiftObservability` — read-only
- `queueDepthParkedHuman` unions task PARKED + `parkedHumanTaskIds`
- Fingerprint count + `completedPrRange` from fingerprint registry / mirror
- `activeWorkMs` from session (interval-union via `completeTaskAndPersist` / start-complete; fabricated `recordActiveWorkMs` rejected)
- Tip stack from `RICK_NIGHT_SHIFT_STATE.json`: `tipStackPr`, `tipStackHead`, `mergeStackParked` (also shown on CC `/night-shift`)

## Walls (current canon)

```
STAGE_605_STATUS = COMPLETE
TENANT_ISOLATION_VERIFIED = YES
CANONICAL_REPO_RUNTIME_INTEGRATION_STAGE_COMPLETE = YES
STAGE_1_STATUS = PASS
DISCORD_RUNTIME_STATUS = CURRENT
BUSINESS_OPERATIONS_GATE = CLOSED
LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
TI_D6C/D6D/D6E = NOT_AUTHORIZED
HOURLY_POLLING = OFF
MULTI_AGENT_SYSTEM_COMPLETION_STARTED = NO
NIGHT_SHIFT_START_MODE = EXPLICIT_HUMAN_SESSION_ARM
NIGHT_SHIFT_STARTS_AUTOMATICALLY_AT_7PM = NO
```

### No-stale-work hardening (P0–P4)

- Global ordinary mutation serialization: `ONE_OPEN_ORDINARY_MUTATION_UNIT_MAX = 1` (`mutation-unit.ts`)
- Open PR disposition gate + branch/worktree ownership registry (`ownership-registry.ts` / `NIGHT_SHIFT_OWNERSHIP_REGISTRY.json`)
- Morning / session closeout ledger (`morning-ledger.ts` via `endSession`)
- Acceptance: `smoke:rick-night-shift-no-stale-work-acceptance` (Scenarios A–H)
- PARKED_HUMAN is not an active mutation unit; may continue other safe work
- Merged-but-not-postmerge-verified is NOT DONE; fingerprint required on mutation closeout
- Unknown external effect → RECONCILE_REQUIRED; no blind retry; no replacement PR before reconcile
- Continuation remains one-shot `cursor_subscribe_timer` only — no hourly polling, no permanent 7 PM scheduler

## Windows sync (Michael)

Desktop folder is sync-only — not Git source checkout:

```powershell
cd "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
powershell -ExecutionPolicy Bypass -File .\scripts\sync-hermes.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\rick-status.ps1
```

## Performance baseline (Phase 9)

Durable measurement only — no spending authority, no provider-policy changes.

- Helpers: `capturePerfBaseline` / `comparePerfBaseline` (`perf.ts`)
- Artifact: `rick/reviews/night-shift/NIGHT_SHIFT_PERF_BASELINE.json` (`schema: rick.night-shift.perf-baseline.v1`)
- Smoke: `smoke:rick-night-shift-perf-baseline` — soft regression gate (avgMs ×25 ceiling; index speedup > 1)
- Existing `smoke:rick-night-shift-pipeline-perf` still benches discovery guard + taskId index in-process

## Modules

| Module | Role |
|--------|------|
| `session-controller.ts` | Queue / park-and-continue / events / reclaim_before_admit / interval-union active work / `currentTaskId` sync (NS-P75) / `normalizeSessionHygiene` (NS-P78) / `recordTaskProgress` (NS-P80) |
| `active-work-accounting.ts` | Durable execution intervals + union recompute; `ACTIVE_WORK_MS <= WALL` |
| `worker-lease.ts` | Ownership / heartbeat / EXPIRED / reclaim |
| `hash-binding.ts` | Exact-hash gate + tip helper (`computeCurrentPrDiffHash`) + receipt digest |
| `failure-fixtures.ts` | Crash/unknown-effect policy library |
| `failure-session-recovery.ts` | Fixtures → real session/lease recovery |
| `pipeline.ts` | Ordinary merge pipeline + repair resume + failure bridge |
| `perf.ts` / `completed-fingerprints.ts` | Discovery guard + taskId index + `completedPrRange` + perf baseline |
| `status.ts` + CC `/night-shift` | Persist/reclaim + read-only observability |
| `continuous-controller.ts` | `consultNightShiftDiscoveryForStage` park-continue wire |
