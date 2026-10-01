# RICK HANDOFF — Autonomous Roadmap Execution MVP inventory (gap analysis)

```
STAGE_ID=control-center
RUN_ID=autonomous-roadmap-mvp-inventory
TIMESTAMP=2026-10-01T12-28-04Z
MODE=READ_ONLY_INVENTORY
RESULT=PASS
MERGED=NO
HUMAN_ATTENTION_REQUIRED=NO
CURRENT_STAGE=AUTONOMOUS_ROADMAP_EXECUTION_MVP_PLUS_DISCORD_HUMAN_GATE / PRE_IMPLEMENTATION_INVENTORY
NEXT_ACTION=Use inventory classifications to scope MVP slice; do not invent #ricks-approvals channel ID
```

## Purpose

Thorough inventory of existing Autonomous Development / Supervisor / roadmap
orchestration systems for **Autonomous Roadmap Execution MVP + Discord Human Gate**.

No implementation in this run. Classifications:

- `EXISTS_PRODUCTION` — production library + durable state + prior live use
- `EXISTS_PARTIAL` — real code but incomplete vs MVP need (gaps / manual / external)
- `EXISTS_TEST_ONLY` — fixtures/smokes only or synthetic stages
- `MISSING` — no meaningful implementation found

## Summary verdict matrix

| # | Capability | Class |
|---|------------|-------|
| 1 | Autonomous Development Controller | EXISTS_PRODUCTION |
| 2 | Development Supervisor | EXISTS_PRODUCTION |
| 3 | OpenAI Supervisor integration | EXISTS_PRODUCTION |
| 4 | Supervisor verdict ingestion | EXISTS_PARTIAL |
| 5 | REQUEST_CHANGES repair loop | EXISTS_PARTIAL |
| 6 | Roadmap selector / dependency graph | EXISTS_PRODUCTION |
| 7 | Durable task/run state | EXISTS_PRODUCTION |
| 8 | Night Shift / event-driven continuation | EXISTS_PARTIAL |
| 9 | Restart/recovery | EXISTS_PARTIAL |
| 10 | Duplicate suppression | EXISTS_PRODUCTION |
| 11 | Git branch/commit/push/PR support | EXISTS_PARTIAL |
| 12 | Exact COMPLETE artifact (.patch/.b64) | EXISTS_PARTIAL |
| 13 | Discord transport | EXISTS_PARTIAL |
| 14 | Approval/gate foundations | EXISTS_PRODUCTION |
| 15 | Merge executor | EXISTS_PARTIAL |
| 16 | Postmerge verification | EXISTS_PRODUCTION |
| 17 | Engineering-learning records | EXISTS_PARTIAL |

## Discord / #ricks-approvals

- Channel **name** designated: `#ricks-approvals`
- Policy: `rick/reviews/control-center/DISCORD_HUMAN_GATE_CHANNEL_POLICY.md`
- `HUMAN_GATE_CHANNEL_ID=UNRESOLVED` — **no numeric ID in repo** (fabrication forbidden)
- Env patterns: `DISCORD_BOT_TOKEN`, `DISCORD_ALLOWED_USERS`, `DISCORD_HOME_CHANNEL`, `DISCORD_ORCH_WEBHOOK_URL`, `DISCORD_WEBHOOK_URL`
- Identity: `%LOCALAPPDATA%\hermes\DISCORD_RICK_IDENTITY.json` (not channel-ID config)

## Stage IDs (existing related — no MVP stage id yet)

Registered/used: `dev-orchestrator-stage1`, `dev-automation-stage2`, `self-coding-stage2`,
`rick-permanent-multi-agent-supervisor-stage1`, continuous controller phases,
`AUTONOMOUS_CONTROLLER.json`. Priority label only (not stageId):
`AUTONOMOUS_ROADMAP_EXECUTION_MVP_PLUS_DISCORD_HUMAN_GATE`.

## ACTIVE-PHASE / status projection

- Canon file: `rick/ACTIVE-PHASE.md`
- Marker: `<!-- MECHANICAL_STATUS_PROJECTION -->`
- Writers: `src/lib/rick-mechanical-post-merge-bookkeeping/schema.ts` + per-PR closeout scripts

## Walls held

- No Discord live activation
- No channel ID invented
- No MVP implementation started
- No merge

---

HANDOFF FILE: rick/reviews/control-center/RICK_HANDOFF__control-center__autonomous-roadmap-mvp-inventory__2026-10-01T12-28-04Z.md  
HUMAN ATTENTION REQUIRED: NO  
CURRENT STAGE: AUTONOMOUS_ROADMAP_EXECUTION_MVP_PLUS_DISCORD_HUMAN_GATE / PRE_IMPLEMENTATION_INVENTORY  
NEXT ACTION: Scope MVP from EXISTS_PARTIAL/MISSING rows; resolve #ricks-approvals ID on Windows only  
