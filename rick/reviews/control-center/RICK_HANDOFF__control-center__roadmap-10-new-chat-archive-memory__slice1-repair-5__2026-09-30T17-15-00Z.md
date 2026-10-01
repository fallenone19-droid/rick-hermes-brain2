# RICK HANDOFF — Control Center Roadmap #10 Slice-1 Repair 5 (NEW-CHAT TRANSITION DURABILITY)

```
STAGE_ID=control-center
RUN_ID=roadmap-10-slice1-repair-5-new-chat-transition-durability
TIMESTAMP=2026-09-30T17-15-00Z
ROADMAP_ITEM=10
SLICE=1
REPAIR=5
RESULT=PASS
MODE=WHOLE_CLASS_REPAIR
VERDICT_PREVIOUS=REQUEST_CHANGES
BLOCKER_PREVIOUS=NEW_CHAT_CLIENT_SERVER_TRANSITION_DURABILITY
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
REPAIR_4_UNDONE=NO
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
**Repairs 1–4:** intact.  
**Slice 2 / #11:** not started.

---

## Defect class

`NEW_CHAT_CLIENT_SERVER_TRANSITION_DURABILITY` — New Chat crosses browser identity, detached storage, HTTP, server ACTIVE pointer, archive/create, response delivery, finalize/reload, and page-load recovery. Intermediate outcomes are not always definitive success/failure.

---

## Repair

### A — Transition journal / outcome machine

- Pre-server staged detached record is a **transition journal**
- `classifyNewChatHttpOutcome` → `DEFINITE_REJECTION` | `UNKNOWN_OUTCOME` | `CONFIRMED_SUCCESS`
- Only DEFINITE_REJECTION may call `reconcileStagedDetachedOnNewChatFailure` (requires `definiteRejection: true`)
- UNKNOWN (fetch reject, undecodable body, unproven 4xx/5xx) **retains** stage; no blind New Chat retry; no Stage2A retry
- Page-load `reconcileStagedTransitionsOnPageLoad`:
  - CASE 1 ACTIVE==A → rollback stage; keep ACTIVE RA
  - CASE 2 ACTIVE!=A → promote staged→detached on A; suppress ACTIVE resume; never render into B
- Staged record remains protective if finalize write fails (U6)

### B — Send during New Chat

- `decideSendDuringNewChatTransition`: while `newChatInFlight`, block NEW Send (no POST, no mint, no queue/auto-replay)
- Do not abort existing RA; do not couple via `setBusy`
- New Chat still allowed while pre-existing RA RUNNING

### C — Strict detached mutators

- Strengthened `loadDetachedObservationsStrict` (duplicates, staged-without-token, conflicting tokens, requestId conflicts)
- `removeDetachedObservation` / prune / upsert / stage / commit / reconcile all strict; never write `[]` on malformed
- Staged journals protected from terminal cleanup (U8)

### D — Coordination fail-closed

- Invalid non-empty coordinating id → `CHAT_COORDINATION_ID_INVALID` (400)
- Conflicting `coordinatingClientRequestId` vs `activeClientRequestId` → `CHAT_COORDINATION_ID_CONFLICT` (400)
- Valid unknown id still `CHAT_REQUEST_NOT_ACCEPTED_YET`

### E — Actual public behavioral tests

- `public/rick-chat-ux-lifecycle-r5.js` + layout wire
- VM harness executes production public lifecycle + UX scripts (not regex-only)
- Proves stage/RAW/UNKNOWN retention/expectedThreadId body/send gate

---

## Process failure question (re-answered)

**Why could our implementation process fail to catch this?**

1. Repair 4 treated fetch rejection as server failure and rolled back staging, even though network failure means outcome **UNKNOWN** (server may already have committed).
2. Pre-server staging was correct, but cleanup semantics were not derived from a distributed transition state machine (DEFINITE vs UNKNOWN vs SUCCESS).
3. We protected New Chat from concurrent New Chat but did not test the inverse: **NEW CHAT IN FLIGHT → NEW SEND**.
4. Strict parsing was added to the staging path but not audited across every destructive detached-store mutator (`removeDetachedObservation` still used lenient load → `[]`).
5. Focused S-tests exercised the lib helper while production executes a separate public Repair-4/5 copy; regex wiring tests are not behavioral parity tests.

---

## Tests

| Suite | Result |
|-------|--------|
| Focused Repair-5 U/D/T + public behavioral + coordination | **PASS 27/27** |
| Slice-1 Repair-1/2/3/4/5 combined | **PASS 100/100** |
| Item #6 + UX + Stage2A + session-open + provenance + history + Slice-1 | **PASS 214/214** |
| Full Control Center `npm test` | **PASS 725/725** |
| Authority walls | **PASS** |

Artifacts under `/opt/cursor/artifacts/roadmap-10-slice1-repair5-*.log`

---

## Explicit stop

**MERGED=NO** — OpenAI Supervisor review against externally frozen COMPLETE merge-tip diff.  
**DO NOT START SLICE 2. DO NOT START ROADMAP #11. DO NOT UNDO REPAIRS 1–4.**

```
HANDOFF FILE: rick/reviews/control-center/RICK_HANDOFF__control-center__roadmap-10-new-chat-archive-memory__slice1-repair-5__2026-09-30T17-15-00Z.md
HUMAN ATTENTION REQUIRED: YES
CURRENT STAGE: control-center / Roadmap #10 / Slice-1 Repair-5 / WAITING_SUPERVISOR
NEXT ACTION: Supervisor review COMPLETE merge-tip bind + attached .b64; do not merge until APPROVE
```
