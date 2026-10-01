# RICK HANDOFF — Control Center Roadmap #10 Slice-1 Repair 4 (WHOLE-CLASS CONCURRENCY CLOSURE)

```
STAGE_ID=control-center
RUN_ID=roadmap-10-slice1-repair-4-whole-class-concurrency-closure
TIMESTAMP=2026-09-30T12-22-05Z
ROADMAP_ITEM=10
SLICE=1
REPAIR=4
RESULT=PASS
MODE=WHOLE_CLASS_REPAIR
VERDICT_PREVIOUS=REQUEST_CHANGES
BLOCKER_PREVIOUS=LEGACY_POST_CHAT_PRECLAIM_REBIND+NEW_CHAT_STALE_TAB_ARCHIVES_WRONG_ACTIVE_THREAD+DETACHED_STORAGE_FAIL_CLOSED_TOCTOU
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
REPAIR_3_UNDONE=NO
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
**Repair 3:** intact (`expectedThreadId` on async send; coordinatingClientRequestId readiness; hard DETACHED_OBS_MAX=16; UNKNOWN not silently evicted).  
**Slice 2 / #11:** not started.

---

## Defects

### Blocker 1 — LEGACY_POST_CHAT_PRECLAIM_REBIND

Repair 3 added compare-only `expectedThreadId` on `/api/chat`, but `sendRickChat` only enforced stale-thread protection when that field was supplied. Legacy/full-page `POST /chat` is a sibling caller and omitted it, so a delayed legacy send could silently resolve trusted ACTIVE=B after New Chat.

### Blocker 2 — NEW_CHAT_STALE_TAB_ARCHIVES_WRONG_ACTIVE_THREAD

`/api/chat/new` discarded body `expectedThreadId`. A stale tab still displaying A could archive trusted ACTIVE B (which that tab never displayed) and create C.

### Blocker 3 — DETACHED_STORAGE_FAIL_CLOSED_TOCTOU

`probeDetachedStorageWritable()` accepted a tiny probe, then `/api/chat/new` mutated server state, then the real detached JSON write could fail — RA identity lost after archive/create. Soft `loadDetachedObservations` treating malformed JSON as `[]` could also destroy pending identity.

---

## Repair

### Every user-facing send path

- Hidden `expectedThreadId` on legacy chat form (`stage-a-pages.js`)
- `POST /chat` and `POST /api/chat` pass compare-only `expectedThreadId` with `userFacingSend` / `requireExpectedThreadId`
- Mismatch → `CHAT_STALE_THREAD` / `ACTIVE_THREAD_CHANGED` **before** claim / user insert / routes / tools / provider
- Omission on user-facing multi-thread send → `CHAT_EXPECTED_THREAD_REQUIRED`
- `expectedThreadId` NEVER selects write target
- Trusted internal/test callers may omit when not flagged user-facing

### New Chat stale-tab guard

- `/api/chat/new` no longer voids `expectedThreadId`
- Compare trusted ACTIVE to displayed `expectedThreadId` before archive/create/pointer/audit
- Mismatch → typed stale conflict; no archive/create/pointer change
- Forged expected id cannot select archive target
- When both coordination id + expected thread supplied, both must be consistent with trusted ACTIVE

### Detached staging (real write, not 1-byte probe)

1. Build exact detached observation for RA bound to displayed A
2. Persist **before** `/api/chat/new`
3. Read-after-write verify identity/thread/stagingToken
4. Keep active-send identity until server New Chat succeeds
5. On success: commit staged → detached; clear ACTIVE; reload
6. On typed failure: reconcile **only** this staging entry; never delete prior detached; preserve active identity
7. Malformed/corrupt pending-suspect store → fail closed before server mutation
8. Capacity remains hard-bounded at 16 nonterminal

---

## Process failure question (re-answered)

**Why could our implementation process fail to catch a production defect here?**

1. **Repair-3 P1–P10** exercised `sendRickChat` and `/api/chat` semantics but did **not** close the sibling legacy `POST /chat` caller that can omit the compare-only precondition. Protecting one entry path is not whole-class closure when another production send path shares `sendRickChat`.

2. **Testing only the trusted server pointer as New Chat's archive target** proves the server archives the correct ACTIVE when New Chat is allowed — it does **not** prove that a stale browser is acting on the conversation the human sees. Without compare-only displayed-thread precondition, Tab2 on A can archive B.

3. **A one-byte storage writability probe is not proof** that the actual detached observation JSON can be persisted after server mutation. Probe-pass + post-mutation write-fail is a classic TOCTOU that violates fail-closed-before-mutation.

Sibling class: tests that cover only the newest API surface, only the trusted pointer, or only a writability probe — without driving every production sibling caller, stale-tab display identity, and the real durable observation payload.

---

## Tests

| Suite | Result |
|-------|--------|
| Focused Repair-4 L1–L8 / N1–N10 / S1–S10 | **PASS 19/19** |
| Slice-1 Repair-1/2/3/4 combined | **PASS 73/73** |
| Item #6 lifecycle + UX + Stage2A + session-open + provenance + history + Slice-1 | **PASS 187/187** |
| Full Control Center `npm test` | **PASS 698/698** |
| Authority walls | **PASS** |

Artifacts under `/opt/cursor/artifacts/roadmap-10-slice1-repair4-*.log`

---

## Explicit stop

**MERGED=NO** — OpenAI Supervisor review against externally frozen COMPLETE merge-tip diff.  
**DO NOT START SLICE 2. DO NOT START ROADMAP #11. DO NOT UNDO REPAIRS 1–3.**

```
HANDOFF FILE: rick/reviews/control-center/RICK_HANDOFF__control-center__roadmap-10-new-chat-archive-memory__slice1-repair-4__2026-09-30T12-22-05Z.md
HUMAN ATTENTION REQUIRED: YES
CURRENT STAGE: control-center / Roadmap #10 / Slice-1 Repair-4 / WAITING_SUPERVISOR
NEXT ACTION: Supervisor review COMPLETE merge-tip bind + attached .b64; do not merge until APPROVE
```
