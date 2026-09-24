# RICK HANDOFF — rick-chat-history-window-repair

**Stage:** `rick-chat-history-window-repair`  
**RunId:** `run_histwin_8419320`  
**Timestamp:** `2026-09-24T14-30-20-000Z`  
**PR:** [#357](https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/357) (draft)  
**Branch:** `cursor/rick-chat-history-window-repair-a05d`

---

## Report

| Field | Value |
| --- | --- |
| STAGE | rick-chat-history-window-repair |
| BRANCH | cursor/rick-chat-history-window-repair-a05d |
| PR_NUMBER | 357 |
| BASE_COMMIT | 71c165448be7ee71e4b322a4012aae58fa81610f |
| IMPLEMENTATION_COMMIT | 8419320edf679f5c6f3478a7b781cd52de75e9e2 |
| REMOTE_HEAD | 8419320edf679f5c6f3478a7b781cd52de75e9e2 |
| HISTORY_QUERY_BEFORE | `ORDER BY created_at ASC LIMIT ?` (oldest window) |
| HISTORY_QUERY_AFTER | `ORDER BY created_at DESC, message_id DESC LIMIT ?` then reverse to chronological |
| HISTORY_MESSAGE_LIMIT | 24 |
| NEWEST_WINDOW_SELECTED | YES |
| CHRONOLOGICAL_ORDER_RESTORED | YES |
| DETERMINISTIC_TIE_BREAKER | YES (`message_id`) |
| CURRENT_USER_GUARANTEED_PRESENT | YES |
| CURRENT_USER_GUARANTEED_FINAL | YES |
| CURRENT_USER_DUPLICATED | NO |
| EXPECTED (duplication) | NO |
| THREAD_UNDER_LIMIT_TEST | PASS |
| THREAD_AT_LIMIT_TEST | PASS |
| THREAD_OVER_LIMIT_TEST | PASS |
| VERY_LONG_THREAD_TEST | PASS |
| TIMEOUT_RETRY_TEST | PASS |
| EXACT_UX_PROMPT_ROUTING_TEST | PASS (`routeKind=llm`, diagnostics/actions NO) |
| DETERMINISTIC_ORDER_TEST | PASS |
| NO_DUPLICATION_TEST | PASS |
| PR354_PRESERVED | YES |
| PR356_TIMEOUTS_PRESERVED | YES |
| STAGE2A5_PRESERVED | YES |
| STAGE2A4_PRESERVED | YES |
| STAGE2A3_PRESERVED | YES |
| PR351_PRESERVED | YES |
| SERVER_PROVIDER_TIMEOUT_MS | 120000 |
| EXPECTED | 120000 |
| CLIENT_CHAT_TIMEOUT_MS | 150000 |
| EXPECTED | 150000 |
| SYSTEM_PROMPT_CHAR_COUNT | 3447 |
| MAX_HISTORY_SELECTED | 24 |
| NEW_AUTHORITY_ADDED | NO |
| ARBITRARY_POWERSHELL_AVAILABLE | NO |
| ARBITRARY_SHELL_AVAILABLE | NO |
| SECRETS_EXPOSED | NO |
| HISTORY_FOCUSED_TESTS | 10/10 PASS |
| CHAT_UX_FOCUSED_TESTS | 15/15 PASS |
| TIMEOUT_FOCUSED_TESTS | 10/10 PASS |
| STAGE2A5_REGRESSION | 24/24 PASS |
| STAGE2A4_REGRESSION | 18/18 PASS |
| STAGE2A3_REGRESSION | 19/19 PASS |
| PR351_REGRESSION | stage2a1 actionid 10/10 PASS |
| PR350_REGRESSION | stage2a2 param-routing 20/20 PASS |
| PR349_REGRESSION | stage2a suite 25/25 PASS |
| PR348_REGRESSION | stage1.2 negation 10/10 PASS |
| PR347_REGRESSION | stage1.1 field-routing 17/17 PASS |
| PR346_REGRESSION | stage1 diagnostics 28/28 PASS |
| PR345_SECURITY_REGRESSION | covered in Stage 2A / diagnostics suites PASS |
| PR344_RUNTIME_SYNC_REGRESSION | 14/14 PASS |
| FULL_CONTROL_CENTER_TESTS | 296/296 PASS |
| DESKTOP_TESTS | 113/113 PASS |
| BUSINESS_OPERATIONS_GATE | CLOSED |
| LIVE_AUTHORITY_DECISION_D | NOT_AUTHORIZED |
| AUTHORITY_EXPANSION | NO |
| CODE_COMPLETE | YES |
| REAL_MACHINE_ACCEPTANCE | PENDING |
| OPENAI_SUPERVISOR_RUN | NO |
| MERGED | NO |
| INSTALLER_BUILT | NO |
| REAL_MACHINE_ACTIONS_EXECUTED | NO |

---

## What changed

`control-center/lib/rick-chat.js`:

- `RICK_PROVIDER_HISTORY_LIMIT = 24`
- `listChatMessages` — newest window + chronological restore + `message_id` tie-break
- `ensureCurrentUserMessageFinal` — present/final without duplication
- `buildProviderChatHistory` — used by `sendRickChat` LLM path

`control-center/test/rick-chat-history-window.test.js` — focused regressions.

## Latency note

This repair does **not** claim to fix 120s provider latency. Static metrics recorded above. Real-machine latency after integrity acceptance.

## Walls

Discord NOT_RUN · Windows git pull NOT_RUN · Night Shift UNTOUCHED · BOG CLOSED · Decision D NOT_AUTHORIZED · no merge · no supervisor.

---

HANDOFF FILE: rick/reviews/rick-chat-history-window-repair/RICK_HANDOFF__rick-chat-history-window-repair__run_histwin_8419320__2026-09-24T14-30-20-000Z.md  
HUMAN ATTENTION REQUIRED: YES  
CURRENT STAGE: rick-chat-history-window-repair / WAITING_HUMAN_MERGE  
NEXT ACTION: Human review + merge PR #357; then Windows sync/install and real-machine Chat integrity acceptance (exact UX prompt).
