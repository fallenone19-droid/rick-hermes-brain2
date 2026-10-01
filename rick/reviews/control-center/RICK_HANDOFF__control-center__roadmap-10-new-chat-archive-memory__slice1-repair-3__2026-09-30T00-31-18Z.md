# RICK HANDOFF — Control Center Roadmap #10 Slice-1 Repair 3 (PRECLAIM RACE + HARD CAPACITY)

```
STAGE_ID=control-center
RUN_ID=roadmap-10-slice1-repair-3-preclaim-race-hard-capacity
TIMESTAMP=2026-09-30T00-31-18Z
ROADMAP_ITEM=10
SLICE=1
REPAIR=3
RESULT=PASS
MODE=WHOLE_CLASS_REPAIR
VERDICT_PREVIOUS=REQUEST_CHANGES
BLOCKER_PREVIOUS=NEW_CHAT_PRECLAIM_THREAD_REBIND_RACE+DETACHED_OBSERVATION_COLLECTION_NOT_ACTUALLY_BOUNDED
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
NOTE=Committed handoff MUST NOT claim authoritative COMPLETE Supervisor binding. After this handoff commit freezes the branch, generate `git diff --binary --full-index BASE_COMMIT..REMOTE_HEAD` and report COMPLETE_* externally with the actual .b64 file attached for Supervisor upload.
PRODUCTION_CODE_CHANGED_DURING_REPAIR=YES
REPAIR_1_UNDONE=NO
REPAIR_2_UNDONE=NO
SLICE_2_STARTED=NO
ROADMAP_ITEM_11_STARTED=NO
MEMORY_EXTRACTION=NO
MEMORY_RETRIEVAL=NO
ATTACHMENTS=NO
AUTHORITY_EXPANSION=NO
HOURLY_UNATTENDED_POLLING=OFF
BUSINESS_OPERATIONS_GATE=CLOSED
LIVE_AUTHORITY_DECISION_D=NOT_AUTHORIZED
ROADMAP_ITEM_4_STATUS=PARKED
MERGED=NO
AUTO_MERGE_ADDED=NO
ARBITRARY_SHELL_ADDED=NO
ARBITRARY_POWERSHELL_ADDED=NO
```

**Locked decisions 1–4:** unchanged.  
**Repair 1:** intact (archived assistant writes require RUNNING Item #6 proof).  
**Repair 2:** intact (New Chat while inFlight; ACTIVE vs DETACHED observation).  
**Slice 2 / #11:** not started.

---

## Defects

### Blocker 1 — NEW_CHAT_PRECLAIM_THREAD_REBIND_RACE

Repair-2 tests started RA as a pre-claimed RUNNING `chat_requests` row, then New Chat. That proved the post-claim transition but **not** the browser/server ordering window where:

1. Client mints RA and POSTs `/api/chat`
2. New Chat reaches server **before** durable claim
3. ACTIVE flips A→B
4. Delayed send resolves ACTIVE=B and silently binds/executes RA on B
5. Client may still detach RA as if it belonged to A → SERVER/CLIENT THREAD IDENTITY DISAGREEMENT

### Blocker 2 — DETACHED_OBSERVATION_COLLECTION_NOT_ACTUALLY_BOUNDED

`DETACHED_OBS_MAX = 16` existed but nonterminal overflow was deliberately retained (“soft exceed”). A constant named MAX is not a real bound if pending overflow is kept.

---

## Repair

### Linearization (server-authoritative)

1. **`expectedThreadId` (compare-only)** on `/api/chat` / `sendRickChat`  
   - Resolve trusted ACTIVE USER  
   - Compare to `expectedThreadId`  
   - **Never** selects write target (`threadId` still void)  
   - Mismatch → `CHAT_STALE_THREAD` / `ACTIVE_THREAD_CHANGED` **before** claim, user insert, route, provider, Stage 2A

2. **New Chat coordination hint** `coordinatingClientRequestId`  
   - Never selects which thread to archive  
   - If durable row missing → `CHAT_REQUEST_NOT_ACCEPTED_YET` (retriable); **no** archive/create  
   - If row not bound to current ACTIVE+tenant → `CHAT_STALE_THREAD`  
   - If row bound to current ACTIVE → Case A; New Chat may proceed; RA stays on A

3. **Client UX**  
   - Sends `expectedThreadId` from visible active thread  
   - Stale → typed non-execution bubble; **no** blind retry  
   - New Chat sends coordinating id; retries on NOT_ACCEPTED_YET without resubmitting user action  
   - Test barrier `setRickChatPreClaimHookForTests` for deterministic P1–P6

### Hard detached capacity

- Prune proven terminals first  
- At most `DETACHED_OBS_MAX` (16) nonterminal detached rows  
- Never silently evict RUNNING/QUEUED/UNKNOWN/unrecognized  
- Capacity full or storage unusable while detach required → **fail closed before** `/api/chat/new`  
- Normal New Chat with no nonterminal active may proceed

---

## Process failure question (re-answered)

**Why could our implementation process fail to catch these production defects?**

1. **Preclaim race:** Repair-2 “real client New Chat while RUNNING” began by **pre-creating** the request in `chat_requests` and moving it to RUNNING **before** New Chat. That proved the post-claim archive/completion path (and UX detach) but **bypassed the actual HTTP ordering race** between initial `/api/chat` acceptance (claim) and `/api/chat/new`. Library tests that inject a finished RUNNING row cannot see “submitted-on-A → silently executes as B.”

2. **False bound:** Naming a constant `DETACHED_OBS_MAX` while deliberately retaining nonterminal overflow means tests that only check “two ids coexist” never prove a hard ceiling. Soft-exceed is not a bounded collection.

Sibling class: tests that assert outcomes through helper shortcuts / pre-seeded durable state without driving the real accept→claim→New Chat interleaving or the real capacity fail-closed gate.

---

## Tests

| Suite | Result |
|-------|--------|
| Focused Repair-3 P1–P10 + C1–C7 | **PASS 14/14** |
| Slice-1 Repair-1/2/3 combined | **PASS 54/54** |
| Item #6 lifecycle + UX + Stage 2A | **PASS** (in full suite) |
| Session-open + provenance + history | **PASS 73/73** |
| Full Control Center `npm test` | **PASS 679/679** |
| Authority walls | **PASS** |

Artifacts under `/opt/cursor/artifacts/roadmap-10-slice1-repair3-*.log`

---

## Explicit stop

**MERGED=NO** — OpenAI Supervisor review against externally frozen COMPLETE merge-tip diff.  
**DO NOT START SLICE 2. DO NOT START ROADMAP #11. DO NOT UNDO REPAIR 1 OR 2.**

```
HANDOFF FILE: rick/reviews/control-center/RICK_HANDOFF__control-center__roadmap-10-new-chat-archive-memory__slice1-repair-3__2026-09-30T00-31-18Z.md
HUMAN ATTENTION REQUIRED: YES
CURRENT STAGE: control-center / Roadmap #10 / Slice-1 Repair-3 / WAITING_SUPERVISOR
NEXT ACTION: Supervisor review COMPLETE merge-tip bind + attached .b64; do not merge until APPROVE
```
