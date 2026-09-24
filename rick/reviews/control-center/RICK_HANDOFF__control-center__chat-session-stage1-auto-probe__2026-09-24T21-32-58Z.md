# RICK HANDOFF — chat_session_stage1_auto_probe

```
STAGE_ID: control-center
RUN_ID: chat-session-stage1-auto-probe
TIMESTAMP: 2026-09-24T21-32-58Z
RESULT: PASS
HUMAN_ATTENTION_REQUIRED: NO
CURRENT_STAGE: control-center / chat_session_stage1_auto_probe PASS (awaiting OpenAI review)
NEXT_ACTION: OpenAI Supervisor review of PR #364 — DO NOT MERGE
```

## Summary

Implemented bounded Chat session-open auto-run of the existing approved Stage 1 READ-ONLY acceptance probes. Fresh trusted OBSERVED local truth and genuine `ldiag_*` evidence are available when Chat opens. No Stage 2A, writes, repairs, shell, or authority expansion.

## Hook

`POST /api/chat/session-open` + `rick-chat-ux.js` once-fire (`sessionStorage` + server 60s cooldown). Reuses `runCanonicalRepoAcceptanceProbe`.

## Evidence

- Focused: 13/PASS
- Stage 1: 55/PASS
- PR #361: 34/PASS · PR #362: 26/PASS · PR #363: 42/PASS
- Rick Chat: 35/PASS · Stage 2A: 137/PASS
- Full CC: 419/PASS

## Safety

BOG=CLOSED · Decision D=NOT_AUTHORIZED · AUTHORITY_EXPANDED=NO · LAST_PROBED_UI=NO · MERGED=NO

## Pointers

- Branch: `cursor/chat-session-stage1-auto-probe-12f1`
- PR: #364
- BASE: `2e4e5105628508d86e2cfb9ad346347e033be111`
- Docs: `openai.md`
