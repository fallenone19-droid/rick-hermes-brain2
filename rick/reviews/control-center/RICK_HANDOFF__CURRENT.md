# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-09T23:55:00Z
CURRENT_STAGE=CC_CHAT_SEND_CLICK
BRANCH=cursor/cc-chat-send-693d
PR=pending
HEAD=branch tip containing this handoff
BASE=main
BASE_SHA=bb8cb8097d926543ecbea83b4d30317b12538efb
DISCORD=see identity file at land time
WALLS=BOG_CLOSED Decision_D=NOT_AUTHORIZED HOURLY_UNATTENDED_POLLING=OFF
MERGE_AUTHORIZED=NO
ONE_GATE_AT_A_TIME=YES
```

# Current Status

Command Center Send did nothing in the Electron window. Clicking Send on the composer form ran New Chat instead of the submit handler, because the form itself has `data-rick-chat-new` and the click listener was bound to every element with that attribute. The persisted active request from 2026-10-08 is malformed QUEUED (no thread id), so New Chat returned after a status line only: text stayed in the box, no bubble, no POST.

This branch binds New Chat to `button[data-rick-chat-new]` only. A stuck active identity older than the 150s request timeout is cleared, including that malformed record. Early returns and throws on the submit path append an error bubble with the reason.

Click proof on http://127.0.0.1:8788/chat: Send click, POST /api/chat 200, user bubble `hey`, routeKind `llm` (model glm-5.3), reply rendered, input cleared.

# Next Exact Action

Approve this branch's gate in #ricks-approvals. Vault journal, Health Fix, and chat that can act stay ungated until it lands.
