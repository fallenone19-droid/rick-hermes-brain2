# RICK HANDOFF — Control Center Roadmap #10 Slice-1 Repair 7 (CANONICAL DETACHED-STORE INTEGRITY CLOSURE)

```
STAGE_ID=control-center
RUN_ID=roadmap-10-slice1-repair-7-detached-store-integrity
TIMESTAMP=2026-09-30T18-21-00Z
ROADMAP_ITEM=10
SLICE=1
REPAIR=7
RESULT=PASS
MODE=WHOLE_CLASS_REPAIR
VERDICT_PREVIOUS=REQUEST_CHANGES
BLOCKER_PREVIOUS=DETACHED_STORE_INTEGRITY_BOUNDARY_NOT_CLOSED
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
ARCHITECTURE_CONSOLIDATED=YES
LAYERED_OVERRIDE_CHAIN=NO
STRICT_STORE_BOUNDARY=PASS
GENERATED_BROWSER_CURRENT=PASS
REPAIR_1_UNDONE=NO
REPAIR_2_UNDONE=NO
REPAIR_3_UNDONE=NO
REPAIR_4_UNDONE=NO
REPAIR_5_UNDONE=NO
REPAIR_6_UNDONE=NO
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
**Repairs 1–6:** intact (architecture consolidation kept).  
**Slice 2 / #11:** not started.  
**No `rick-chat-ux-lifecycle-r7.js`.**

---

## Defect class

`DETACHED_STORE_INTEGRITY_BOUNDARY_NOT_CLOSED` — Repair-6 removed R4/R5 split-brain, but the new canonical implementation still accepted `stagingToken` without a valid staged journal and allowed `persistDetachedObservations` to wipe/replace storage without proving existing + proposed state.

---

## Architecture (unchanged authority)

- Canonical source: `control-center/lib/rick-chat-ux-lifecycle.js`
- Generator: `control-center/scripts/generate-rick-chat-ux-lifecycle-browser.mjs` (`--check` freshness)
- Single browser artifact: `public/rick-chat-ux-lifecycle.js`
- Layout loads only lifecycle.js + rick-chat-ux.js
- **No R4/R5/R6/R7 override chain**

---

## Integrity repairs

### Blocker 1 — stagingToken journal contract
- `validateDetachedObservationList` is the single pure validator
- `stagingToken` legal **iff** `staged===true` + valid `clientRequestId` + valid `threadId` + valid token
- Token-only / staged=false+token / missing identity → `CHAT_DETACHED_OBS_MALFORMED`
- Exact allowed schema keys; unknown fields fail closed
- `stagingToken` included in pending/identity-suspect detection

### Blocker 2 — persist boundary
- `persistDetachedObservations` validates **existing** store then **proposed** list
- Only then calls private `writeValidatedDetachedStateInternal`
- Malformed existing → typed failure; raw byte-for-byte preserved
- Invalid proposed → typed failure; existing preserved
- Private writer **not** exported on Node or browser global

### Freshness
- `node scripts/generate-rick-chat-ux-lifecycle-browser.mjs --check` → `GENERATED_BROWSER_CURRENT=PASS`

### PARITY != CORRECTNESS
- Repair-6 parity suite retained and documented as equivalence-only
- S1–S17 assert canonical semantics independently on lib + generated browser

---

## Process failure question (re-answered)

**Why did our process fail to catch this?**

1. Repair-6 correctly consolidated the implementation, but consolidation made Node and browser share the same bug.
2. The parity suite proved equivalence, not semantic correctness.
3. The strict-corruption test matrix covered malformed JSON and duplicate IDs but did not execute the explicit required case: stagingToken present without a valid staged journal.
4. `persistDetachedObservations` remained an exported/raw mutation boundary even though Repair-6 said every mutator, including persistence, must consume strict validated state.
5. A fail-closed system must validate both CURRENT durable state AND PROPOSED replacement state before destructive persistence.

This is why another patch file is forbidden — the fix belongs in the canonical source, then regenerate.

---

## Tests

| Suite | Result |
|-------|--------|
| Focused Repair-7 S1–S17 + freshness + independence | **PASS 39/39** |
| Slice-1 Repair-2…7 combined | **PASS 137/137** |
| Item #6 + UX + Stage2A + session-open + provenance + Slice-1 + Repair-7 | **PASS 408/408** |
| Full Control Center `npm test` | **PASS 792/792** |
| `GENERATED_BROWSER_CURRENT` | **PASS** |
| Authority walls | **PASS** |

Artifacts under `/opt/cursor/artifacts/roadmap-10-slice1-repair7-*.log`

---

## Explicit stop

**MERGED=NO** — OpenAI Supervisor review against externally frozen COMPLETE merge-tip diff.  
**DO NOT START SLICE 2. DO NOT START ROADMAP #11. DO NOT UNDO REPAIRS 1–6. DO NOT ADD R7 OVERRIDE FILE.**

```
HANDOFF FILE: rick/reviews/control-center/RICK_HANDOFF__control-center__roadmap-10-new-chat-archive-memory__slice1-repair-7__2026-09-30T18-21-00Z.md
HUMAN ATTENTION REQUIRED: YES
CURRENT STAGE: control-center / Roadmap #10 / Slice-1 Repair-7 / WAITING_SUPERVISOR
NEXT ACTION: Supervisor review COMPLETE merge-tip bind + attached .b64; do not merge until APPROVE
```
