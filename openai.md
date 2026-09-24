# OpenAI Supervisor Handoff — chat_session_stage1_auto_probe

**Task:** `chat_session_stage1_auto_probe`  
**Result:** `PASS`  
**Generated:** `2026-09-24T21:32:58Z`  
**Agent:** Cursor Cloud (Composer)  
**Authority:** CLOSED — no expansion

This file is the complete continuation packet for OpenAI. Do not rely on Cursor chat history.

---

## 1. Task / bounded scope

**Name:** Auto-run the existing approved Stage 1 READ-ONLY diagnostic probes when a Rick Chat session opens, so the session starts with fresh observed local truth.

**In scope (only):**
- Bounded Chat session-open hook
- Reuse existing Stage 1 acceptance probe path (`runCanonicalRepoAcceptanceProbe`)
- Genuine `ldiag_*` evidence via normal audit path
- Trusted OBSERVED session context for Chat
- Fail-closed behavior; Chat remains usable
- Duplicate-run prevention
- Focused + regression tests
- Branch + dedicated PR (DO NOT MERGE)

**Out of scope / NOT implemented:**
- Roadmap item #2 (“Last probed” timestamp / status-card UI)
- Stage 2A actions / writes / repairs / sync / pull / merge
- Arbitrary shell / PowerShell / model-generated commands
- BOG / Decision D / authority expansion
- Hourly unattended polling / recurring timers
- Second diagnostic system
- Merge, sync, installer, real-machine actions
- Revisit of PR #362 / #363 repairs (no regression found)

---

## 2. Starting point

| Field | Value |
|---|---|
| Starting branch | `main` |
| BASE_COMMIT (verified canonical) | `2e4e5105628508d86e2cfb9ad346347e033be111` |
| Work branch | `cursor/chat-session-stage1-auto-probe-12f1` |
| PR #362 real-machine | PASS (not revisited) |
| PR #363 real-machine | PASS (not revisited) |

---

## 3. Lifecycle diagnosis — what “Chat session opens” means

Inspected architecture:

| Event | Behavior before this PR | Diagnostics? |
|---|---|---|
| `GET /chat` SSR | `chatPage` → `listChatMessages()` | No |
| Client `rick-chat-ux.js` load | Scroll to bottom only | No |
| `POST /api/chat` / form POST | `sendRickChat({ message })` | Only if intent matches |
| `/api/live` poll | Ops only — not on `/chat` | No |
| Thread create | Lazy on first `sendRickChat` | No |

**Conclusion:** There was no session-init hook. Hooking SSR `GET /chat` or every `sendRickChat` would re-fire on navigation/render/message. Product intent requires a dedicated bounded session-open event.

---

## 4. Exact session-open hook selected

**Hook:** `POST /api/chat/session-open` (auth + CSRF) + client once-fire from `rick-chat-ux.js` on Chat page load.

**Server function:** `runChatSessionOpenDiagnostics()` in `control-center/lib/chat-session-open-diagnostics.js`

**Why bounded:**
1. **Client:** `sessionStorage` key `rick.cc.chatSessionOpenDiag.v1` — once per browser tab session; `sessionOpenInFlight` guard
2. **Server:** activity cooldown (`CHAT_SESSION_OPEN_DIAG_COOLDOWN_MS = 60000`) on kind `chat_session_open_diagnostics`
3. **Not** attached to GET `/chat` SSR, `/api/live`, ordinary message send, or UI re-render
4. **No** recurring timer; `HOURLY_UNATTENDED_POLLING` remains OFF

---

## 5. Files inspected

- `control-center/lib/rick-chat.js`
- `control-center/lib/local-diagnostics/*` (esp. `chat.js`, `audit-log.js`, `index.js`, `tools.js`)
- `control-center/lib/llm-provenance-guard.js`
- `control-center/lib/local-actions/*` (Stage 2A boundary)
- `control-center/public/rick-chat-ux.js`
- `control-center/lib/stage-a-pages.js`
- `control-center/server.js`
- `control-center/lib/activity.js`
- `control-center/test/rick-chat-*.test.js`
- `control-center/test/local-diagnostics-stage1*.test.js`
- `control-center/test/local-actions-stage2a*.test.js`
- `control-center/test/control-center-test-verdict.test.js`
- `rick/ACTIVE-PHASE.md`, `AGENTS.md`, prior `openai.md`

---

## 6. Files changed (complete list)

1. `control-center/lib/chat-session-open-diagnostics.js` (**new**)
2. `control-center/lib/rick-chat.js` (`insertChatMessage` export; `sessionOpenDiagnostics` activity label)
3. `control-center/server.js` (`POST /api/chat/session-open`)
4. `control-center/public/rick-chat-ux.js` (once-fire + append baseline bubble)
5. `control-center/lib/stage-a-pages.js` (`data-rick-chat-session-open`)
6. `control-center/test/chat-session-open-stage1-auto-probe.test.js` (**new**)
7. `control-center/test/rick-chat-ux-lifecycle.test.js`
8. `openai.md` (this file)
9. `rick/reviews/control-center/RICK_HANDOFF__control-center__chat-session-stage1-auto-probe__2026-09-24T21-32-58Z.md`

---

## 7. Exact implementation

### Probe execution flow

1. Chat page loads → `rick-chat-ux.js` calls `maybeRunSessionOpenDiagnostics()`
2. If `sessionStorage` already set → skip
3. `POST /api/chat/session-open` with CSRF
4. Server `runChatSessionOpenDiagnostics`:
   - If recent activity within cooldown → `{ skipped: true, chatUsable: true }`
   - Else `runCanonicalRepoAcceptanceProbe` (git.head, git.origin_main, git.status, runtime.manifests)
   - `formatCanonicalProbeReply` + session-open prefix
   - `assertTrustedDiagnosticEvidenceIds` against audit tail
   - Persist assistant message with `meta.localDiagnostics=true`, `meta.sessionOpenDiagnostics=true`
   - `recordActivity(kind=chat_session_open_diagnostics)`
5. Client appends reply bubble if not skipped; marks sessionStorage attempted

### Evidence / provenance flow

- OBSERVED only from tool epistemology (`observed()` in tools)
- `ldiag_*` only from `appendDiagnosticAudit` / `newId("ldiag")`
- Same integrity check as manual Stage 1 (`assertTrustedDiagnosticEvidenceIds`)
- Ordinary LLM route unchanged (PR #361/#363 guards intact)
- Historical context remains distinct from fresh OBSERVED

### Duplicate-run prevention

- Client: sessionStorage + in-flight flag
- Server: 60s activity cooldown
- Ordinary `sendRickChat` does **not** call session-open

### Failure behavior

- Probe/evidence failure → fail-closed ERROR/UNKNOWN text; **no fabricated OBSERVED commit SHAs**
- Always `chatUsable: true`
- API returns HTTP 200 with `ok:false` on soft failure (never blocks Chat open)
- Manual Stage 1 intent path unchanged

---

## 8. Tests / commands / counts

| Suite | Command | Count | Result |
|---|---|---|---|
| Focused session-open | `node --test test/chat-session-open-stage1-auto-probe.test.js` | **13** | **PASS** |
| Stage 1 diagnostics | `local-diagnostics-stage1*.test.js` (3 files) | **55** | **PASS** |
| PR #361 provenance | `rick-chat-diagnostic-provenance.test.js` | **34** | **PASS** |
| PR #363 Stage 2A provenance | stage2a provenance + exact-id + routing | **42** | **PASS** |
| PR #362 verdict | `control-center-test-verdict.test.js` | **26** | **PASS** |
| Rick Chat regression | ux-lifecycle + history-window + provider-timeout | **35** | **PASS** |
| Stage 2A actions regression | `local-actions-stage2a*.test.js` | **137** | **PASS** |
| Full Control Center | `npm test` | **419** | **PASS** |

Zero tests were never reported as PASS.

Matrix coverage: A–J, N in focused suite; K/L/M via PR361/363/362 regressions.

---

## 9. Regressions

| Regression | Result |
|---|---|
| PR #361 historical/fabricated diagnostic provenance | **PASS** (34) |
| PR #362 zero-test verdict | **PASS** (26) |
| PR #363 Stage 2A routing/local-action provenance | **PASS** (42) |
| Stage 2A local-actions suite | **PASS** (137) |
| Rick Chat UX/history/timeout | **PASS** (35) |
| Full Control Center | **PASS** (419) |

---

## 10. Branch / commits / PR / remote head

| Field | Value |
|---|---|
| BRANCH | `cursor/chat-session-stage1-auto-probe-12f1` |
| IMPLEMENTATION_COMMIT | `5ce3916fa301f9085dbd6e97621fae1530698074` |
| DOCS_COMMIT | `6dfbef6221c8e87cf33658d339066699bef519ae` |
| PR_NUMBER | **364** |
| PR URL | https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/364 |
| BASE_COMMIT | `2e4e5105628508d86e2cfb9ad346347e033be111` |
| CURRENT_REMOTE_PR_HEAD | `6dfbef6221c8e87cf33658d339066699bef519ae` |
| COMPLETE_FINAL_DIFF_HASH | `abbe5fdc934bca3421a7dbd509e872d25e446eca06e513adeb254ccd2f5b1f88` |
| REMOTE_HEAD_STABLE_AFTER_HASH | **YES** (verified at hash time for tip above) |
| MERGED | **NO** |

`COMPLETE_FINAL_DIFF_HASH` = SHA-256 of `git diff BASE_COMMIT..CURRENT_REMOTE_PR_HEAD` at tip `6dfbef6`. If a later hash-annotation-only commit lands on the branch, the agent STOP packet / PR description carries the authoritative post-annotation `CURRENT_REMOTE_PR_HEAD` + hash.

---

## 11. Safety / authority state

```
STAGE2A_EXECUTED_DURING_INIT=NO
WRITE_OR_REPAIR_DURING_INIT=NO
ARBITRARY_SHELL=NO
ARBITRARY_POWERSHELL=NO
AUTHORITY_EXPANDED=NO
BUSINESS_OPERATIONS_GATE=CLOSED
LIVE_AUTHORITY_DECISION_D=NOT_AUTHORIZED
HOURLY_UNATTENDED_POLLING=OFF
LAST_PROBED_UI_IMPLEMENTED=NO
SYNC_RUN=NO
INSTALLER_BUILT=NO
REAL_MACHINE_ACTIONS=NO
```

---

## 12. What was NOT implemented

- Roadmap item #2: “Last probed” timestamp / status-card UI
- Broad Chat UI redesign
- Session multi-thread model
- Auto Stage 2A / repairs / sync
- Any authority expansion

---

## 13. Blockers / remaining issues

None for this bounded task.

---

## 14. Exact next action

**OpenAI Supervisor review** of PR #364 — DO NOT MERGE until approved.

Michael Windows sync (after merge only — not now):

```powershell
cd "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
powershell -ExecutionPolicy Bypass -File .\scripts\sync-hermes.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\rick-status.ps1
```

---

## 15. Machine-readable summary

```
TASK=chat_session_stage1_auto_probe
RESULT=PASS
BASE_COMMIT=2e4e5105628508d86e2cfb9ad346347e033be111
BRANCH=cursor/chat-session-stage1-auto-probe-12f1
SESSION_OPEN_HOOK=POST /api/chat/session-open + rick-chat-ux.js once-fire (sessionStorage + server 60s cooldown)
STAGE1_AUTO_PROBE_ON_SESSION_OPEN=YES
TRUSTED_DIAGNOSTIC_ROUTE_REUSED=YES
GENUINE_LDIAG_EVIDENCE=YES
OBSERVED_ONLY_FROM_TOOL_RESULTS=YES
STAGE2A_EXECUTED_DURING_INIT=NO
WRITE_OR_REPAIR_DURING_INIT=NO
ARBITRARY_SHELL=NO
ARBITRARY_POWERSHELL=NO
DUPLICATE_RENDER_PROBES_PREVENTED=YES
CHAT_USABLE_ON_PROBE_FAILURE=YES
FAILURES_FAIL_CLOSED=YES
MANUAL_STAGE1_STILL_WORKS=YES
LAST_PROBED_UI_IMPLEMENTED=NO
PR361_PROVENANCE_REGRESSION=PASS
PR362_VERDICT_REGRESSION=PASS
PR363_STAGE2A_PROVENANCE_REGRESSION=PASS
FOCUSED_TESTS=13/PASS
STAGE1_TESTS=55/PASS
RICK_CHAT_REGRESSION=35/PASS
STAGE2A_REGRESSION=137/PASS
FULL_CONTROL_CENTER_TESTS=419/PASS
AUTHORITY_EXPANDED=NO
BUSINESS_OPERATIONS_GATE=CLOSED
PR_NUMBER=364
MERGED=NO
SYNC_RUN=NO
INSTALLER_BUILT=NO
REAL_MACHINE_ACTIONS=NO
NEXT_ACTION=OpenAI Supervisor review
```
