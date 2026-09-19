# NS-P71 HUMAN DECISION PACKET — PROCESS RESTART TRIGGER ARMING

**Status:** PARKED_HUMAN (awaiting named Michael decision)  
**Stage / task:** `NS-P71-001` Night Shift durable process restart trigger  
**Classification:** HUMAN_GATE (ordinary wiring prep exists; **arming** is not auto-authorized)  
**Prepared:** 2026-09-19 (post #205 clean-reset continuity)  
**Prerequisite:** PRS_161_203_DONE=YES · POST_BLOCK_RESUME FIXED · NO_IDLE FIXED · bootResume shipped · HOURLY_POLLING=OFF

```
PROCESS_RESTART_TRIGGER            = NONE (DISARMED)
NIGHT_SHIFT_TIMER_ARMED            = NO
NIGHT_SHIFT_READY_FOR_UNATTENDED_10H_RUN = NO
READY_BLOCKER                      = PROCESS_RESTART_TRIGGER_MISSING
HUMAN_ATTENTION_REQUIRED           = YES
AUTO_MERGE_OF_ARMING               = false
STAGE_605_STATUS                   = PARKED_HUMAN
TI_D6C_STATUS                      = NOT_AUTHORIZED
BUSINESS_OPERATIONS_GATE           = CLOSED
MULTI_AGENT_SYSTEM_COMPLETION_STARTED = NO
```

---

## 0. Purpose (authorization packet — arming ONLY)

Library continuation events, exit handoffs, idempotent receipts, and fixture
cross-process smokes may ship as ordinary prep.

**This packet does NOT authorize arming any production restart trigger.**

Until a named APPROVE below, agents must keep:

```
PROCESS_RESTART_TRIGGER = NONE
NIGHT_SHIFT_TIMER_ARMED = NO
```

---

## 1. Capability inventory (read-only on main)

| Mechanism | Exists | Fresh process | Event-driven | Polling | New cred | New perm | Infra | Human | Armed |
|-----------|--------|---------------|--------------|---------|----------|----------|-------|-------|-------|
| `cursor_subscribe_timer` (MCP) | YES (env) | YES (follow-up turn) | YES | NO (if once) | NO | unclear/product | NO to call | **YES to arm** | NO |
| Cursor cloud-agent spawn API | NO | NO | — | — | YES | YES | YES | YES | NO |
| GitHub/Origin workflow relaunch | NO | NO | — | — | — | YES | YES | YES | NO |
| Hermes/Windows NS daemon | NO | NO | — | would | — | YES | YES | YES | NO |
| Control Center launcher | NO (read-only) | NO | — | — | — | YES | YES | YES | NO |
| Dev automation-loop / continuous-controller | YES in-process | NO after turn exit | in-process | NO | NO | NO | NO | — | N/A |
| `bootResumeNightShiftFromDurableState` | YES | NO (entrypoint only) | YES inside process | NO | NO | NO | NO | — | N/A |
| Fixture file trigger | YES (smoke) | YES (test) | YES | NO | NO | NO | NO | NO | test-only |

```
AVAILABLE_RESTART_MECHANISMS =
  cursor_subscribe_timer (env MCP, DISARMED for NS)
  bootResumeNightShiftFromDurableState (resume hook only — does not schedule)
  fixture_file_trigger (smoke only)

CURRENTLY_IMPLEMENTED_TRIGGER = NONE (production)
CURRENTLY_AUTHORIZED_TRIGGER = NONE
BEST_EXISTING_TRIGGER = cursor_subscribe_timer
NEW_INFRA_REQUIRED = NO (to call subscribe_timer)
                     YES (for daemon / CI relaunch / spawn-API alternatives)
```

---

## 2. Recommended decision (if Michael wants unattended 10h)

**Option A — APPROVE_NS_P71_ARM_CURSOR_SUBSCRIBE_TIMER_ONCE**

- Arm event-driven `subscribe_timer` with `once: true` after each legitimate
  continuation receipt (TASK_COMPLETED / BLOCK_RESOLVED / PROCESS_RESTART_REQUIRED
  when ACTIVE + below 10h + eligible work + no RUNNING worker).
- Follow-up prompt must: load durable session → `bootResumeNightShiftFromDurableState`
  → continue ordinary queue; never Stage 605 / BOG / Multi-Agent start.
- HOURLY_POLLING stays OFF. No recurring cron for Night Shift.
- Exact-once via continuation store receipts already implemented in library prep.

**Option B — APPROVE_NS_P71_DESIGN_ONLY_NO_ARM**

- Keep DISARMED. Continue ordinary FRESH_QUEUE without unattended 10h.

**Option C — REJECT / DEFER**

- Same as B; document READY=NO.

**Not recommended without separate infra approval:** Windows/Hermes daemon,
GitHub workflow that spawns agents, or new Cursor spawn HTTP API (NEW_INFRA).

---

## 3. Crash recovery limitation (honest)

Unexpected process death **without** a committed ACCEPTED trigger receipt cannot
self-wake. Library reclaim (`reloadSessionAndReclaim` / bootResume) works only when
*something* invokes it.

Autonomous crash wake requires either:

1. Armed timer / external watcher (Option A or new infra), or  
2. Human BEGIN / chat follow-up.

```
UNEXPECTED_CRASH_RECOVERY =
  LIBRARY_OK_WHEN_INVOKED; AUTONOMOUS_WAKE_UNSUPPORTED_UNTIL_ARMED
```

---

## 4. Forbidden until APPROVE

```
NIGHT_SHIFT_TIMER_ARMED = YES
PROCESS_RESTART_TRIGGER = cursor_subscribe_timer (or any production mechanism)
NIGHT_SHIFT_READY_FOR_UNATTENDED_10H_RUN = YES
hourly / cron Night Shift polling
Stage 605 / TI-D6C–E / TI-C2B / BOG / Multi-Agent completion start
```

---

## 5. Named decision lines (Michael fills one)

```
DECISION =
  APPROVE_NS_P71_ARM_CURSOR_SUBSCRIBE_TIMER_ONCE
  | APPROVE_NS_P71_DESIGN_ONLY_NO_ARM
  | REJECT_NS_P71
  | DEFER_NS_P71

SIGNED =
DATE =
NOTES =
```

---

## 6. After APPROVE (implementation checklist — do not run yet)

1. Wire `claimContinuationTrigger(..., mechanism: cursor_subscribe_timer)` only when STATE armed.
2. On ACCEPTED receipt: call MCP `subscribe_timer` once with continuation prompt.
3. On follow-up: bootResume → reconcile → resume-before-spawn → next task.
4. Prove live PROCESS_B_STARTED_AUTONOMOUSLY without fixture parent spawn.
5. Re-evaluate `NIGHT_SHIFT_READY_FOR_UNATTENDED_10H_RUN`.

---

**Packet only. No arming in this PR.**

---

## LIVE DECISION RECORDED

```
DECISION = APPROVE_NS_P71_ARM_CURSOR_SUBSCRIBE_TIMER_ONCE
SIGNED = Michael (chat authorization 2026-09-19)
DATE = 2026-09-19T11:58Z
SCOPE = ONE live one-shot cursor_subscribe_timer for NS-P71 process-restart proof ONLY
NOTES = No recurring timer; no 10h start; walls unchanged
```



---

## LIVE PROOF RESULT (2026-09-19T12:00Z)

```
TIMER_ARM_STATUS = FIRED_AND_CONSUMED
TIMER_RECEIPT = sub_a3ac71a0-a3bb-4266-ac7a-36c6508cac07
TIMER_MODE = ONE_SHOT
PROCESS_A_EXITED = YES
PROCESS_B_STARTED_AUTONOMOUSLY = YES
HUMAN_MESSAGE_REQUIRED = NO
PROCESS_RESTART_TRIGGER = PASS
READY_BLOCKER = CLEARED
NIGHT_SHIFT_TIMER_ARMED = NO (post-consume)
RECURRING_TIMER_REMAINS = NO
HOURLY_POLLING = OFF
```

Artifact: `/opt/cursor/artifacts/ns-p71-live-proof/LIVE_PROOF_RETURN.json`
