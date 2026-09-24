# RICK HANDOFF — stage2a-chat-routing-provenance

```
STAGE_ID = stage2a-chat-routing-provenance
RUN_ID = run_stage2a_chat_routing_provenance_41ba
TIMESTAMP = 2026-09-24T20-50-54-000Z
RESULT = PASS
HUMAN_ATTENTION_REQUIRED = YES
CURRENT_STAGE = stage2a-chat-routing-provenance / WAITING_OPENAI_REVIEW
NEXT_ACTION = OpenAI Supervisor review
```

## Task

Repair complete bounded Stage 2A Chat failure class: (A) exact-ID affirmative execution must route to the broker; (B) ordinary LLM must not fabricate Stage 2A execution / fresh `laev_*` / OBSERVED action results.

## Root causes

- **Routing:** exclusive exact-ID path called a too-narrow `hasPositiveLocalActionExecutionIntent` → clear “Run … using powershell.*” returned MATCH=null.
- **Provenance:** LLM guard covered Stage 1 `ldiag_*` only; Stage 2A `laev_*` / `local_action.execute` / OBSERVED action claims were unguarded.

## Repair

- Class-level affirmative exact-ID intent grammar in `local-actions/chat.js`
- Stage 2A hard/soft provenance claims composed into `llm-provenance-guard.js`
- Matrices R1–R14, P1–P14 + Chat integration regression

## Evidence

- Routing: 21/21 PASS
- Provenance: 16/16 PASS
- Chat integration: 5/5 PASS
- Stage 2A regression: 163/163 PASS
- Rick Chat regression: 90/90 PASS
- PR #361: 34/34 PASS · PR #362: 26/26 PASS
- Full Control Center: 406/406 PASS

## Walls (unchanged)

- BOG CLOSED · Decision D NOT_AUTHORIZED · AUTHORITY_EXPANDED=NO
- NO merge · NO sync · NO installer · NO real-machine actions
- PR #362 untouched; 9 Command Center features remain queued AFTER this trust repair + real-machine #362 verification

## Artifacts

- Canonical: this file
- Packet: `openai.md`
- Branch: `cursor/stage2a-chat-routing-provenance-41ba`
- Base: `37162f43b968c29ccc15b29f740f6702e98a4c8c`
- PR: #363

## End-of-run print

```
HANDOFF FILE: rick/reviews/stage2a-chat-routing-provenance/RICK_HANDOFF__stage2a-chat-routing-provenance__run_stage2a_chat_routing_provenance_41ba__2026-09-24T20-50-54-000Z.md
HUMAN ATTENTION REQUIRED: YES
CURRENT STAGE: stage2a-chat-routing-provenance / WAITING_OPENAI_REVIEW
NEXT ACTION: OpenAI Supervisor review
```
