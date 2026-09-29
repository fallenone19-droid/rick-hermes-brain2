# RICK HANDOFF — Control Center Roadmap #10 Slice-1 (New Chat + Archive + Sessions UI)

```
STAGE_ID=control-center
RUN_ID=roadmap-10-slice1-new-chat-archive
TIMESTAMP=2026-09-29T23-25-35Z
ROADMAP_ITEM=10
SLICE=1
RESULT=PASS
MODE=IMPLEMENTATION
HUMAN_ATTENTION_REQUIRED=YES
PR_NUMBER=374
BRANCH=cursor/roadmap-10-slice1-new-chat-archive-627b
BASE_COMMIT=d77b16cee598439a5308ddd59cb086120e7f2d24
FINAL_REMOTE_HEAD=ESTABLISHED_EXTERNALLY_AFTER_BRANCH_FREEZE
COMPLETE_DIFF_SHA256=ESTABLISHED_EXTERNALLY_AFTER_BRANCH_FREEZE
COMPLETE_DIFF_BYTES=ESTABLISHED_EXTERNALLY_AFTER_BRANCH_FREEZE
COMPLETE_DIFF_LINES=ESTABLISHED_EXTERNALLY_AFTER_BRANCH_FREEZE
COMPLETE_DIFF_ARTIFACT=ESTABLISHED_EXTERNALLY_AFTER_BRANCH_FREEZE
BASE64_ARTIFACT=ESTABLISHED_EXTERNALLY_AFTER_BRANCH_FREEZE
REMOTE_HEAD_VERIFIED=ESTABLISHED_EXTERNALLY_AFTER_BRANCH_FREEZE
NO_COMMITS_AFTER_ARTIFACT=ESTABLISHED_EXTERNALLY_AFTER_BRANCH_FREEZE
NOTE=SUPERVISOR_BINDING_REPAIR: This committed handoff MUST NOT claim an authoritative COMPLETE Supervisor binding. Self-referential FINAL_*/COMPLETE_* hashes inside a commit are structurally stale once any later commit lands (prior mismatch: handoff claimed 419da30 while remote tip was 11518a5). After the binding-repair commit freezes the branch, generate `git diff --binary --full-index BASE_COMMIT..REMOTE_HEAD` and report COMPLETE_* externally (run message / artifact). Do not treat any FINAL_*/COMPLETE_* value in this file as the current COMPLETE bind.
PRODUCTION_CODE_CHANGED_DURING_BINDING_REPAIR=NO
DISCOVERY_HANDOFF=rick/reviews/control-center/RICK_HANDOFF__control-center__roadmap-10-new-chat-archive-memory__discovery__2026-09-29T22-33-13Z.md
DISCOVERY_PR=373
MERGED=NO
IMPLEMENTATION_STARTED=YES
SLICE_2_STARTED=NO
SLICE_3_STARTED=NO
SLICE_4_STARTED=NO
ROADMAP_ITEM_11_STARTED=NO
MEMORY_EXTRACTION=NO
MEMORY_RETRIEVAL=NO
ATTACHMENTS=NO
AUTHORITY_EXPANSION=NO
HOURLY_UNATTENDED_POLLING=OFF
BUSINESS_OPERATIONS_GATE=CLOSED
LIVE_AUTHORITY_DECISION_D=NOT_AUTHORIZED
ROADMAP_ITEM_4_STATUS=PARKED
ARBITRARY_SHELL_ADDED=NO
ARBITRARY_POWERSHELL_ADDED=NO
AUTO_MERGE_ADDED=NO
```

**Mode:** Slice-1 implementation only. Discovery PR #373 untouched.  
**Supervisor discovery review:** APPROVED · Decisions 1–4 locked as specified in the authorization brief.

---

## Executive summary

Slice-1 ships **multi-conversation USER chat** with:

1. Additive migration **v10** `010_chat_threads_new_chat_archive`
2. Atomic **New Chat** (empty = no-op; non-empty = archive + mint `cc_thr_*` + active pointer)
3. **ARCHIVED USER threads never reactivated** (read-only; Send never targets them)
4. Server-owned **OPS** thread `cc_chat_ops` for session-open diagnostics (excluded from Sessions)
5. Server-resolved active USER write target — **client `threadId` ignored**
6. Sessions rail lists USER ACTIVE/ARCHIVED with escaped titles/snippets
7. Audits: `CHAT_THREAD_CREATED` / `CHAT_THREAD_ARCHIVED` / `CHAT_ACTIVE_SET`
8. **No** memory tables, retrieval, FTS, attachments, or Slice-2 archive search UI

---

## Locked decisions implemented

| # | Decision | Implementation |
|---|----------|----------------|
| 1 | Empty New Chat = no-op | `isFreshEmptyUserThread` → `performNewChat` returns `noop:true` |
| 2 | Never reactivate archived | `setActiveUserPointer` / Send reject ARCHIVED; no Resume API |
| 3 | Session-open → OPS | `runChatSessionOpenDiagnostics` → `resolveOrCreateOpsThread`; UX does not append OPS text into USER pane |
| 4 | `tenant_bind_key` only | Threads + active pointer keyed by bind key; no TI v3 pair on chat tables |

---

## Schema (v10)

- `chat_threads`: `status`, `thread_kind` (`USER`\|`OPS`), `title`, `archived_at`, `archived_reason`, `tenant_bind_key`
- `chat_active_pointers(tenant_bind_key PK, thread_id, updated_at)`
- Backfill: `cc_chat_primary` → USER/ACTIVE/`LEGACY_UNBOUND:` / title “Primary chat (legacy)”; create `cc_chat_ops`; pointer → primary
- Resilient: `CREATE TABLE IF NOT EXISTS chat_threads/messages` before ALTER (synthetic schema_migrations=8 fixtures)

---

## Key modules / routes

| Path | Role |
|------|------|
| `control-center/lib/chat-threads.js` | Lifecycle: resolve/create/archive/list/pointer/New Chat |
| `control-center/lib/rick-chat.js` | Send uses `resolveActiveUserThread`; ignores `opts.threadId`; archived user writes fail; assistant completion on archived allowed for Item #6 in-flight |
| `control-center/lib/chat-session-open-diagnostics.js` | OPS-only inserts (`allowOps`) |
| `control-center/server.js` | `POST /api/chat/new`; forge voids on body threadId/tenant_bind_key |
| `control-center/lib/stage-a-pages.js` | New Chat button + Sessions rail |
| `control-center/public/rick-chat-ux.js` | New Chat client; clears active request id; reload after create |

---

## Test results

| Suite | Result |
|-------|--------|
| Focused Slice-1 `roadmap-10-slice1-new-chat-archive.test.js` | **PASS** 21/21 |
| Item #6 `chat-request-lifecycle.test.js` (incl. T29 split) | **PASS** |
| Session-open `chat-session-open-stage1-auto-probe.test.js` | **PASS** |
| UX lifecycle + history window | **PASS** |
| Authority/provenance/Stage2A focused walls | **PASS** 53 |
| **Full Control Center `npm test`** | **PASS 646/646** (0 fail) |

Artifacts:
- `/opt/cursor/artifacts/roadmap-10-slice1-focused.log` (earlier)
- `/opt/cursor/artifacts/roadmap-10-slice1-full-cc-suite.log`
- `/opt/cursor/artifacts/roadmap-10-slice1-authority-walls.log`

---

## Authority walls (verified)

- `CHAT_MESSAGE_GRANTS_SENSITIVE_AUTHORITY=false`
- `CHAT_CAN_BYPASS_AUTHORITY=false`
- `CHAT_THREAD_WALLS`: BOG CLOSED, Decision D NOT_AUTHORIZED, AUTHORITY_EXPANSION NO, #4 PARKED, #11 NOT_STARTED, MEMORY_*=NO, ATTACHMENTS=NO, ARCHIVED_REACTIVATE=NO
- No arbitrary shell / PowerShell / auto-merge added

---

## Process failure question (re-answered)

### Why could our implementation process fail to catch a production defect here?

Because happy-path “Send → COMPLETED on primary” never exercises **thread identity transitions**. Defects that only appear when New Chat races an in-flight Item #6 request, when client forges `threadId`, when session-open pollutes USER history, when archive browse mutates the write pointer, or when migration runs on a synthetic DB missing v4 tables — will not fail legacy suites.

### Sibling paths inspected / repaired as a class (not single-path patch)

| Path | Defect class | Mitigation |
|------|--------------|------------|
| `opts.threadId` in `sendRickChat` | Client authz footgun | Explicitly discarded; server resolves active USER |
| Legacy `POST /chat` vs `/api/chat` | Dual entry write targets | Both omit threadId; both use same `sendRickChat` resolver |
| Session-open probe writes | USER history pollution | OPS thread + UX no longer appends probes to USER pane |
| Item #6 observation | Cross-thread reuse | `message_bind_hash` includes threadId; bind conflict preserved |
| Browser refresh mid-thread-change | Stale UI / request id | New Chat clears `chatActiveRequest` + reload |
| Stale `clientRequestId` after New Chat | Cross-thread claim | Cleared on New Chat; new Send mints new id |
| Rapid New Chat | Thread spam | Empty no-op; atomic txn |
| Startup migration/backfill | Missing chat_threads | CREATE IF NOT EXISTS in v10 |
| Active-pointer recovery | Split brain | `resolveActiveUserThread` + heal stray ACTIVES |
| Tenant legacy/bound | Forge / mismatch | Server-only bind key; mismatch fail-closed |
| Sessions rail | XSS / OPS leak | `escapeHtml`; OPS excluded |
| Archived write attempts | Mutation | `CHAT_THREAD_ARCHIVED_READONLY` on user role |

---

## Out of scope (confirmed absent)

- Slice-2 archive search/full transcript browser
- Slice-3/4 memory extraction/index/retrieval/prompt injection
- Roadmap #11 attachments
- TI v3 `tenant_id` / `tenant_binding_status` on chat tables
- Resume/reactivate archived threads
- Auto-merge / BOG / Decision D / hourly polling / #4

---

## Real-machine acceptance (for Michael after merge/sync)

1. Sync brain → restart CC → confirm schema v10 + `cc_chat_ops` + pointer
2. Send messages on primary → New Chat → archived listed read-only; new empty active
3. Double New Chat on empty → no spam
4. Session-open does not appear in USER transcript; OPS has diagnostics
5. Restart preserves active pointer; Item #6 UNKNOWN behavior unchanged
6. Confirm no attachment controls; walls unchanged

---

## Explicit stop

**MERGED=NO** — awaiting human / OpenAI Supervisor review of PR #374.

Authoritative COMPLETE Supervisor binding is **external only** (post-freeze run report / artifacts). Values inside this committed file are placeholders by design.

```
HANDOFF FILE: rick/reviews/control-center/RICK_HANDOFF__control-center__roadmap-10-new-chat-archive-memory__slice1__2026-09-29T23-25-35Z.md
HUMAN ATTENTION REQUIRED: YES
CURRENT STAGE: control-center / Roadmap #10 / Slice-1 / SUPERVISOR_BINDING_REPAIR
NEXT ACTION: OpenAI Supervisor review PR #374 against externally frozen COMPLETE merge-tip diff; do not merge until APPROVE
```
