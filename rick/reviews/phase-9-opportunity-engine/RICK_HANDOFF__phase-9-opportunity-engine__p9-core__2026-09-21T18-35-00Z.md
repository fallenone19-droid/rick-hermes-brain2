# RICK HANDOFF — Phase 9 Opportunity Engine

```
HANDOFF FILE: rick/reviews/phase-9-opportunity-engine/RICK_HANDOFF__phase-9-opportunity-engine__p9-core__2026-09-21T18-35-00Z.md
HUMAN ATTENTION REQUIRED: YES
CURRENT STAGE: phase-9-opportunity-engine / PASS / HUMAN_MERGE_REQUIRED
NEXT ACTION: Michael human-merges Phase 9 PR after tip-bound OpenAI APPROVE
```

## Authorization

`APPROVE_PHASE_9_OPPORTUNITY_ENGINE`

## Base

```
CURRENT_MAIN = 09a95805b9a37f73988492a0bbc55ba8098273b3
BRANCH = cursor/phase-9-opportunity-engine-d930
```

## Task A audit (summary)

```
CURRENT_OPPORTUNITY_MODULES = src/lib/rick-opportunity/* (+ Eyes bridge, Scout memory)
CURRENT_OPPORTUNITY_TOOLS = opp_start/scan/collect/score/rank/challenge/experiment/dashboard/track/status/live_research (+ research_compare, make_plan adjacent)
CURRENT_OPPORTUNITY_STORAGE = .hermes/memory/rick-opportunity.json (+ scan receipts file)
CURRENT_RESEARCH_BACKENDS = Brave (gated), Eyes, fixture/heuristic templates
CURRENT_LIVE_RESEARCH_CAPABILITY = UNAVAILABLE without BRAVE_API_KEY
CURRENT_EYES_INTEGRATION = YES (research-opportunity-bridge)
CURRENT_BRAVE_INTEGRATION = YES (gated)
OPPORTUNITY_TOOL_POLICY_ENTRYPOINT = executeRickTool → executeToolWithPolicy
OPPORTUNITY_TOOL_BYPASSES_POLICY = NO (chat path)
```

## What shipped

Hardening of existing engine + Control Center Opportunities (no second engine).

## Tests

```
control-center npm test: 52 PASS
phase9-opportunity smoke: PASS
stage1/2/3 smokes: PASS
security:regression: PASS
BUILD/TYPECHECK/LINT = N/A
```

## Walls

```
BUSINESS_OPERATIONS_GATE = CLOSED
LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
MULTI_AGENT_SYSTEM_COMPLETION_STARTED = NO
NIGHT_SHIFT_AUTONOMOUS_MERGE_CAPABILITY = PARKED_HUMAN
LIVE_SPEND_EXECUTION = NO
LIVE_PUBLISH_EXECUTION = NO
PR #314 / #315 = UNTOUCHED
```

## Completeness

```
PHASE_9_CORE_OPERATIONAL_READY = YES
PHASE_9_FOLLOWUP_STAGE_REQUIRED = NO
PHASE_9_FOLLOWUP_REASON = none for engine core; optional later: live Brave credentials + deeper longitudinal market-diff (not defects)
```
