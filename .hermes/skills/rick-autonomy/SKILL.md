---
name: rick-autonomy
description: Phase 13 Autonomy System — levels 0 Advisor → 5 Autonomous business operator; gate actions; escalate important decisions; shared vault landing.
---

# rick-autonomy

Phase 13 Autonomy System for Rick.

## When to use

Michael wants autonomy level listing, recommendation, set, action gating, or escalation of important decisions.

## Levels (canon)

| L | Name | Notes |
|--:|------|-------|
| 0 | Advisor | Recommend only |
| 1 | Assisted | Draft + propose; wait for go |
| 2 | Execute | Reversible scoped actions |
| 3 | Supervised | Execute with logging / spot-check |
| 4 | Bounded | Operate inside hard fences |
| 5 | Autonomous business operator | Business loops; **escalate important** |

## Rules

- Default level starts at **0 Advisor**
- L4–L5 require Michael `approved=true` on `autonomy_set`
- Important decisions (spend / publish / deploy / secrets / legal / forever-lock) **always escalate** — even at L5
- Vault writes: propose → approve → apply under `RICK/Autonomy/`
- Hybrid + Model Manager stay underneath
- Phase 15 (Command Center) stays blocked until ordered; Phase 14 Learn is active

## Tools

`autonomy_levels` → `autonomy_recommend` → `autonomy_set` → `autonomy_gate` → `autonomy_escalate` / `autonomy_policy` / `autonomy_sync_vault` / `autonomy_status`
