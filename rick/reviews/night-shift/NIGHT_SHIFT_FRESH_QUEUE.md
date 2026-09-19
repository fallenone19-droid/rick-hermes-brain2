# Night Shift Fresh Queue (post #161–#203 clean reset)

**Updated:** 2026-09-19T11:20:00Z  
**Base main:** `9ef761b6185238851f1ad4896cbd3480f2f06d64`  
**PRS_161_203_DONE:** YES — do not rediscover unless REAL_REGRESSION  
**HOURLY_POLLING:** OFF  

Estimated eligible ordinary work below is **honest** (not padded). Sum ≈ **16–24h**.

## Ordered FRESH_QUEUE

### NS-P62-001 — Continuity boot entrypoint (reload→reconcile→start)
- **DESCRIPTION:** Ship `bootResumeNightShiftFromDurableState` + CLI; document as the post-turn resume hook. (Partial: library+CLI in this clean-reset PR; enabling auto-relaunch remains human-gated.)
- **WHY_NEEDED:** After cloud-agent turn exit, nothing invokes resume.
- **EVIDENCE_OF_GAP:** `PROCESS_RESTART_TRIGGER=NONE`; no daemon/watchdog; TIMER_ARMED=NO.
- **ESTIMATED_WORK:** 3–5h (entrypoint done in clean-reset; remaining = wire approved restart trigger)
- **SAFE_CLASS:** ORDINARY (entrypoint); auto-relaunch enable = PARKED_HUMAN until approved
- **DEPENDENCIES:** none
- **AUTOMERGE_ELIGIBLE:** YES (entrypoint/docs/smoke)
- **HUMAN_GATE:** YES to enable Cursor Automation / Hermes relaunch

### NS-P63-001 — Wire `activeWorkMs` into live agent/pipeline write path
- **DESCRIPTION:** Accrue on real task boundaries; persist to session JSON; stop leaving `activeWorkMs=0` after COMPLETED work.
- **WHY_NEEDED:** 10h gate cannot be satisfied by real runs while accrual is smoke-only.
- **EVIDENCE_OF_GAP:** `pipeline.ts` has zero accrual; live session `activeWorkMs=0`.
- **ESTIMATED_WORK:** 2–4h
- **SAFE_CLASS:** ORDINARY
- **DEPENDENCIES:** none
- **AUTOMERGE_ELIGIBLE:** YES
- **HUMAN_GATE:** NO

### NS-P64-001 — Cross-process continuity smoke (save→exit→boot→start)
- **DESCRIPTION:** Deterministic two-process smoke proving auto-select/start after reload. (Shipped in this clean-reset PR.)
- **WHY_NEEDED:** In-memory post-block smoke ≠ process boundary.
- **EVIDENCE_OF_GAP:** Prior persist smoke stopped at lease reclaim; no compose with reconcile.
- **ESTIMATED_WORK:** 2–3h (done here)
- **SAFE_CLASS:** ORDINARY
- **DEPENDENCIES:** bootResume API
- **AUTOMERGE_ELIGIBLE:** YES
- **HUMAN_GATE:** NO

### NS-P65-001 — Fingerprint / rediscovery guard for #161–#203 signatures
- **DESCRIPTION:** Add engineering fingerprints or taskId index entries for ordinary NS-P19–P61 problemSignatures; sync mirrors; keep closeout-only PRs unfingerprinted.
- **WHY_NEEDED:** Registry max PR still 158; backlog claims DONE but `matchDiscoveryAgainstCompleted` ignores REMOVED_AS_DONE alone.
- **EVIDENCE_OF_GAP:** `completed-fingerprints.ts` has no 161–203; `fp-pr-203` only in STATE/artifact.
- **ESTIMATED_WORK:** 2–3h
- **SAFE_CLASS:** ORDINARY
- **DEPENDENCIES:** none
- **AUTOMERGE_ELIGIBLE:** YES
- **HUMAN_GATE:** NO

### NS-P66-001 — Durable session hygiene (stale lease / COMPLETED→DONE)
- **DESCRIPTION:** Clear ACTIVE lease on completed tip; normalize states; align completedTaskIds. (Shipped in this clean-reset PR.)
- **WHY_NEEDED:** Live session had ACTIVE lease on COMPLETED NS-P61 with phase IMPLEMENT.
- **EVIDENCE_OF_GAP:** Pre-reset `leases[0].leaseState=ACTIVE` for COMPLETED tip.
- **ESTIMATED_WORK:** 1–2h (done here)
- **SAFE_CLASS:** ORDINARY
- **DEPENDENCIES:** none
- **AUTOMERGE_ELIGIBLE:** YES
- **HUMAN_GATE:** NO

### NS-P67-001 — Hermes SESSION mirror + smoke harden
- **DESCRIPTION:** Mirror session JSON under `.hermes/development/night-shift/` or document single-canonical-path; extend hermes-mirror smoke.
- **WHY_NEEDED:** Hermes dir has STATE/backlog but no SESSION.json; sync-hermes never mentions night-shift session.
- **EVIDENCE_OF_GAP:** `ls .hermes/development/night-shift/` — no SESSION.
- **ESTIMATED_WORK:** 1–2h
- **SAFE_CLASS:** ORDINARY
- **DEPENDENCIES:** P66
- **AUTOMERGE_ELIGIBLE:** YES
- **HUMAN_GATE:** NO

### NS-P68-001 — CC `/night-shift` continuity observability
- **DESCRIPTION:** Surface SOURCE_PR_CREATION, defect FIXED flags, TIMER_ARMED, lease-without-RUNNING warning, activeWorkMs/10h progress.
- **WHY_NEEDED:** Cannot see “timer disarmed / restart missing” from Control Center.
- **EVIDENCE_OF_GAP:** `control-center` night-shift page omits continuity fields.
- **ESTIMATED_WORK:** 1.5–2.5h
- **SAFE_CLASS:** ORDINARY
- **DEPENDENCIES:** nicer after P63
- **AUTOMERGE_ELIGIBLE:** YES
- **HUMAN_GATE:** NO

### NS-P69-001 — Live tip-hash helper for OpenAI hash-binding
- **DESCRIPTION:** `computeCurrentPrDiffHash` wrapping git exact diff; wire into hash-validate path; smoke.
- **WHY_NEEDED:** Hash binding compares injected strings; no shared tip computation in night-shift lib.
- **EVIDENCE_OF_GAP:** `hash-binding.ts` only; live review scripts each `execSync` ad hoc.
- **ESTIMATED_WORK:** 2–3h
- **SAFE_CLASS:** ORDINARY
- **DEPENDENCIES:** none
- **AUTOMERGE_ELIGIBLE:** YES
- **HUMAN_GATE:** NO

### NS-P70-001 — Docs/smoke accuracy (state consistency audit refresh)
- **DESCRIPTION:** Refresh `NIGHT_SHIFT_STATE_CONSISTENCY_AUDIT.md` + harden smoke beyond stale tip-stack asserts.
- **WHY_NEEDED:** Audit still describes pre-clear tip stack while smoke PASSes — false confidence.
- **EVIDENCE_OF_GAP:** audit vs STATE LAST_MAIN_HEAD mismatch.
- **ESTIMATED_WORK:** 1h
- **SAFE_CLASS:** ORDINARY
- **DEPENDENCIES:** none
- **AUTOMERGE_ELIGIBLE:** YES
- **HUMAN_GATE:** NO

### NS-P71-001 — Approved process-restart trigger design + implementation (human-gated enable)
- **DESCRIPTION:** Design event-driven relaunch (Cursor Automation one-shot / Hermes resume script on idle-violation receipt) — **not** hourly polling. Implement behind explicit Michael APPROVE.
- **WHY_NEEDED:** Without PROCESS_RESTART_TRIGGER, unattended 10h is impossible; persisted ACTIVE alone does not execute.
- **EVIDENCE_OF_GAP:** Forensic CONTROLLER_EXITED=YES; no relaunch path in repo.
- **ESTIMATED_WORK:** 4–6h implement + approval
- **SAFE_CLASS:** ORDINARY design/impl; **HUMAN_GATE** to arm
- **DEPENDENCIES:** P62
- **AUTOMERGE_ELIGIBLE:** design YES; arming NO
- **HUMAN_GATE:** YES

### NS-P72-001 — Stage 605 read-only prep packet refresh (no migration)
- **DESCRIPTION:** Refresh read-only prep docs for TI-D6C human packet; no schema/live mutation.
- **WHY_NEEDED:** Walls unchanged; packet may drift from main.
- **EVIDENCE_OF_GAP:** TI-D6C NOT_AUTHORIZED; prior packets in hermes audits.
- **ESTIMATED_WORK:** 1–2h
- **SAFE_CLASS:** ORDINARY read-only
- **DEPENDENCIES:** none
- **AUTOMERGE_ELIGIBLE:** YES
- **HUMAN_GATE:** NO (execution of 605 remains PARKED)

### NS-P73-001 — Multi-Agent read-only inventory refresh (no completion start)
- **DESCRIPTION:** Refresh `MULTI_AGENT_SYSTEM_COMPLETION_INVENTORY` against current main; keep STARTED=NO.
- **WHY_NEEDED:** Inventory can drift after NS stack merges.
- **ESTIMATED_WORK:** 1h
- **SAFE_CLASS:** ORDINARY read-only
- **DEPENDENCIES:** none
- **AUTOMERGE_ELIGIBLE:** YES
- **HUMAN_GATE:** NO

## PARKED_HUMAN

| Item | Status |
|------|--------|
| Stage 605 / TI-D6C/D/E | NOT_AUTHORIZED |
| TI-C2B | DEFERRED_BLOCKED_BY_TI_D |
| BOG / Decision C/D | CLOSED |
| Multi-Agent System Completion start | NO |
| Always-on daemon / auto-relaunch arm | needs APPROVE |

## BLOCKED

(none for ordinary controller work beyond restart-trigger arming)

## NOT_WORTH_DOING

- Tip-stack obs churn (cleared)
- Re-fix post-block / no-idle (FIXED)
- Hourly polling
- Invented Stage 605 / BOG / multi-agent specialist execution
- Meaningless mutations to pad 12h

## Totals

```
FRESH_QUEUE_TASK_COUNT = 12 (NS-P62…P73)
FRESH_QUEUE_ESTIMATED_HOURS ≈ 16–24 (honest)
NEEDS_WORK = NS-P62…P73 (P64/P66 partially shipped this PR)
PARKED_HUMAN = Stage 605 walls + daemon arm
BLOCKED = (none ordinary)
```
