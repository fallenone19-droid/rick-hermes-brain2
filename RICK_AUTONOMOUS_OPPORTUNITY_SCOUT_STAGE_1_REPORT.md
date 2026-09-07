# RICK AUTONOMOUS OPPORTUNITY SCOUT — STAGE 1 REPORT

**Date:** 2026-09-07  
**STOP:** No paid ads execution · no payments · no purchases · no publishing · no business-account mods · no browser automation · no multi-agent swarm · no Etsy/YouTube native APIs · no financial autonomy raise

---

## Outcome

```text
AUTONOMOUS OPPORTUNITY SCOUT STAGE 1: PASS
```

Rick can run recurring **research/planning** opportunity scouts with little Michael input — discover, dedupe, screen, budgeted deep research, trend fit, validation plans, persist, emit Control-Deck-compatible events, and raise attention only when needed.

**REAL MONEY ACTIONS: DISABLED**  
**AUTONOMOUS PUBLISHING: DISABLED**

---

## Pipeline

```text
Recurring Scout Trigger (safe scheduler / scout_run_now)
→ WorkTask (persistent)
→ Discover candidates (broad categories)
→ Deduplicate / novelty (NEW|KNOWN|DUPLICATE|VARIANT|REVISIT)
→ Cheap screen
→ Budget-capped deep research + Trend Intelligence
→ Rank + validation plan (spend/publish → APPROVAL_REQUIRED)
→ Persist ScoutRun + opportunity memory
→ Events + attention queue + Obsidian projection
```

## Module

`src/lib/rick-scout/`

| Area | Implementation |
|------|----------------|
| Persistent tasks | `.hermes/memory/rick-work-tasks.json` — full status model, depth/child limits, leases |
| Safe scheduler | Research-only job types; `schedulerTick` / `startSafeScheduler` |
| ScoutRuns | `.hermes/memory/scout-runs/` + single-flight lock |
| Opportunity memory | `.hermes/memory/rick-scout-memory.json` — KILLED + revisit conditions |
| Events | `.hermes/memory/rick-scout-events.jsonl` |
| Attention | `.hermes/memory/rick-attention.json` |
| Config | `.hermes/memory/rick-scout-config.json` (enabled, cadence, budgets) |
| Obsidian | `RICK/Opportunities/Scout Runs/` |
| Tools | `scout_run_now`, `scout_status`, `scout_pause`, `scout_enable`, `scout_attention`, `scout_events` |

Also registered `trend_analyze` in consequence registry (READ_ONLY) so L0 research path is explicit.

---

## Autonomy boundary (enforced)

| Allowed | Forbidden (still gated) |
|---------|-------------------------|
| Public search/fetch (via existing Brave gate) | Spend / purchase |
| ResearchRuns, trends, notes | Publish / live ads |
| Tasks, scout schedule, validation **plans** | Deploy / account changes |
| Zero-cost public validation research | Marketing messages / browser automation against accounts |

Scheduler → Task → tool handlers → **`executeToolWithPolicy`** — scheduled origin does not bypass policy.

---

## Score re-audit (evidence-based)

| Capability | Before | After | Gap to 90 | Blocker |
| ---------- | -----: | ----: | --------: | ------- |
| Opportunity Discovery | 78 | **84** | 6 | Live discovery still seed-assisted; richer live ideation corpus needed |
| Automation | 10 | **28** | 62 | Safe research scheduler only — no business-ops automation |
| Business Strategy | 75 | **78** | 12 | Scout informs prioritize/wait; validation still human-gated |
| Trend Analysis | 70 | **72** | 18 | Scout consumes Trend Stage 1; native time-series still missing |
| Research | 80 | **82** | 8 | Recurring scout missions; still Brave-budget constrained |
| Feedback Loops | 50 | **62** | 28 | ScoutRuns + memory + revisit/events; no closed-loop experiment execution |
| Autonomy | — | **35** | 55 | Research/planning autonomy only; consequential actions still approval-gated |

Do not confuse this with execution autonomy. Network/Host **90**, Action Safety **95** unchanged.

---

## Verification

```bash
npm run smoke:opportunity-scout-stage1   # PASS
npm run audit:opportunity-scout-stage1   # PASS
npm run security:regression
npm run audit:autonomy-enforcement
npm run smoke:trend-stage1
npm run smoke:eyes-opportunity
```

---

## STOP

Stage 1 complete. Michael + ChatGPT review before Scout Stage 2 or any spend/publish capability.
