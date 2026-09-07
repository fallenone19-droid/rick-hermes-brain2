# Rick Multi-Agent Workers Stage 1 — Report

**Status:** PASS  
**Updated:** 2026-09-07  
**Module:** `src/lib/rick-workers/`

## Purpose

Rick stops acting as a single undifferentiated worker and becomes the **manager/orchestrator** of specialized workers. Workers execute bounded assignments; Rick retains authority over routing, policy, accept/reject, retry/reassign, and synthesis.

This is **not** a free-running swarm and **not** unrestricted agent autonomy.

## Architecture

```text
Michael → Rick Manager → Planner/Task Graph → Worker Router
  → Research | Coding | Verification | Writer | Analyst | Media(placeholder)
  → Structured WorkerResults → Rick Review → Feedback → Persistent State → Control Deck
```

## Worker contracts

- `WorkerDefinition` — type, capabilities, allowed/denied tools, concurrency, timeout, location, cost tier
- `WorkerTask` — objective, inputs/refs, constraints, acceptance criteria, deps, cost, heartbeat, acceptance
- `WorkerResult` — SUCCESS/PARTIAL/FAILED/BLOCKED, outputs refs, confidence, warnings

## Worker types (Stage 1)

| Type | Status | Backend |
|------|--------|---------|
| RESEARCH | AVAILABLE | Fixture-labeled local research artifact (live Brave still via Eyes path when used) |
| CODING | AVAILABLE | Execution Engine WRITE_FILE + RUN_TEST |
| VERIFICATION | AVAILABLE | Software Verification Stage 2 |
| WRITING | AVAILABLE | Local draft artifacts only |
| ANALYSIS | AVAILABLE | Heuristic opportunity compare (evidence classes labeled) |
| MEDIA | NOT_CONFIGURED | No fake generation |

## Tool scopes + policy

Every worker tool check: **worker allowlist → `evaluateToolPolicy`**. Worker identity does not weaken consequence classification. Coding cannot deploy; research cannot `exec_run`; writer cannot publish.

## Router

Capability inference + type match. `NO_CAPABLE_WORKER` / `CAPABILITY_MISMATCH` — no silent random assignment. Integrates advisory `modelRoute`. Cost-aware among capable workers; quality requirements win.

## Concurrency

`globalMaxWorkers`, per-project, per-worker, research/execution caps, depth/child/daily caps. Workers cannot spawn peers; may only surface `NEEDS_ADDITIONAL_WORK` conceptually — Rick creates tasks.

## Verification flow

Coding SUCCESS ≠ parent complete. `runCodingThenVerify` assigns independent Verification Worker without coding internal history. Rick accepts only after verifier PASS.

## Reliability / recovery

Per-worker outcome counts with **small-sample honesty**. Crash recovery orphans RUNNING→FAILED. Idempotency keys on assign/result. Stall + timeout detection. Bounded retry requires reason; reassignment updates routing prefs.

## Integrations

- Scout: `scoutDelegateBounded` — max 2 workers/call
- Software Factory: coding→verification chain helper
- Feedback: verification reject → technical expectation miss (≠ market)
- Control Deck: `workers_*` tools, events, dashboard read model
- Obsidian: `RICK/Workers/`

## Commands

```bash
npm run smoke:multi-agent-stage1
npm run audit:multi-agent-stage1
```

## Honest re-score

| Capability | Before | After | Gap to 90 |
| ---------- | -----: | ----: | --------: |
| Multi-Agent Capability | 8 | **58** | 32 |
| Automation | 66 | **74** | 16 |
| Autonomy | 58 | **65** | 25 |
| Software Development | 80 | **83** | 7 |
| Research | 85 | **85** | 5 |
| Feedback Loops | 82 | **83** | 7 |

Multi-Agent rises dramatically because real manager/worker contracts, routing, concurrency, and independent verification exist — but workers are **in-process specialists** on one cloud backend, not a multi-node fleet.

## Biggest remaining multi-agent gap

Single-process / single-backend workers only — no remote worker transport, no 200B local deployment, Media NOT_CONFIGURED, Research Stage 1 fixtures labeled (not a parallel research farm), limited true hardware parallelism.

## STOP

Do **not** add autonomous spending, publishing, production deploy autonomy, payments, business-account mutation, unrestricted external browser, uncontrolled worker spawning, or privilege escalation.

Michael + ChatGPT review before the next stage.
