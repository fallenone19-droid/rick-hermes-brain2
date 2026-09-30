# RICK HANDOFF — Control Center Roadmap #10 Slice-1 Repair 8 (CANONICAL CLIENT OBSERVATION MUTATION BOUNDARY CLOSURE)

```
STAGE_ID=control-center
RUN_ID=roadmap-10-slice1-repair-8-mutation-boundary
TIMESTAMP=2026-09-30T18-40-00Z
ROADMAP_ITEM=10
SLICE=1
REPAIR=8
RESULT=PASS
MODE=WHOLE_CLASS_REPAIR
VERDICT_PREVIOUS=REQUEST_CHANGES
BLOCKER_PREVIOUS=CANONICAL_CLIENT_OBSERVATION_MUTATION_BOUNDARY_NOT_CLOSED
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
MUTATOR_INVARIANT_MATRIX=PASS
ACTIVE_RESUME_PROVENANCE=PASS
GENERATED_BROWSER_CURRENT=PASS
REPAIR_1_UNDONE=NO
REPAIR_2_UNDONE=NO
REPAIR_3_UNDONE=NO
REPAIR_4_UNDONE=NO
REPAIR_5_UNDONE=NO
REPAIR_6_UNDONE=NO
REPAIR_7_UNDONE=NO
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
**Repairs 1–7:** intact.  
**Slice 2 / #11:** not started.  
**No `rick-chat-ux-lifecycle-r8.js`.**

---

## Defect class

`CANONICAL_CLIENT_OBSERVATION_MUTATION_BOUNDARY_NOT_CLOSED` — Repair-7 tightened the parser, but exported mutation primitives still allowed null/undefined erase, capacity bypass via persist, nonterminal/staged generic remove, String() coercion in upsert, and ACTIVE resume without thread provenance.

---

## Architecture (unchanged authority)

- Canonical: `control-center/lib/rick-chat-ux-lifecycle.js`
- Generator: `scripts/generate-rick-chat-ux-lifecycle-browser.mjs` (`--check`)
- Browser: `public/rick-chat-ux-lifecycle.js`
- **No R4–R8 override chain**

---

## Mutation boundary repairs

| Blocker | Fix |
|---------|-----|
| A null/undefined erase | `persist` accepts **only Array**; intentional clear = `[]` |
| B capacity bypass | `countNonterminalDetached(proposed) <= 16` at persist |
| C generic nonterminal remove | remove requires `!staged && isProvenTerminalState` |
| D allowStagedRemoval | **removed**; staged delete only via DEFINITE_REJECTION reconcile |
| E String() coercion | `validateIncomingDetachedObservation` typed schema |
| F ACTIVE resume open | resume only when valid `persisted.threadId === currentActive` |
| UX terminal cleanup | `clearDetachedAfterProvenTerminalStatus` terminalize→remove |

---

## Exported mutator invariant matrix

| FUNCTION | READS_EXISTING_STRICTLY | VALIDATES_PROPOSED | ENFORCES_CAPACITY | CAN_REMOVE_NONTERMINAL | CAN_REMOVE_STAGED | STRING_COERCES_IDENTITY | FAILS_CLOSED | CALLERS |
|----------|-------------------------|--------------------|-------------------|------------------------|-------------------|-------------------------|--------------|---------|
| `persistDetachedObservations` | YES | YES (Array only) | YES | NO | NO | NO | YES | prune/upsert/remove/commit/reconcile |
| `upsertDetachedObservation` | YES | YES (typed incoming) | YES | NO | NO | NO | YES | stage/poll/UX/apply |
| `removeDetachedObservation` | YES | YES (id shape) | via persist | NO | NO | NO | YES | UX after terminalize; tests |
| `clearDetachedAfterProvenTerminalStatus` | YES | YES | YES | NO | NO | NO | YES | UX detached poll; tests |
| `pruneTerminalDetachedObservations` | YES | via persist | YES | NO | NO | NO | YES (no-op if corrupt) | upsert/capacity |
| `stageDetachedObservationBeforeNewChat` | YES | via upsert | YES | NO | NO | NO | YES | New Chat UX |
| `commitStagedDetachedOnNewChatSuccess` | YES | via persist | YES | NO | NO (promotes) | NO | YES | New Chat success |
| `reconcileStagedDetachedOnNewChatFailure` | YES | via persist | YES | NO | DEFINITE_REJECTION + exact token only | NO | YES | New Chat failure |
| `reconcileStagedTransitionsOnPageLoad` | YES | via persist | YES | NO | CASE1 rollback only | NO | YES | page load |
| `applyNewChatSuccessToClientStorage` | YES | via upsert | YES | NO | NO | NO | YES | legacy path |
| `persistActiveRequest` | N/A (active key) | shape-validated | N/A | N/A | N/A | NO (shape gates) | YES | send/resume |
| `clearPersistedActiveRequest` | N/A | N/A | N/A | N/A | N/A | NO | YES | commit/reconcile |
| `writeValidatedDetachedStateInternal` | PRIVATE | caller-validated | caller-enforced | PRIVATE | PRIVATE | NO | YES | persist only |

Browser global does **not** export `writeValidatedDetachedStateInternal`.

---

## Process failure question (re-answered)

**Why did our process fail to catch this?**

1. Repair-7 tested malformed CURRENT storage and malformed proposed objects, but did not test null/undefined as destructive proposed state.
2. The hard capacity invariant was enforced in upsert/staging but not at the lower persistence boundary, allowing another exported function to bypass it.
3. The generic removal API relied on its CALLER having already proven terminality instead of encoding terminality into the mutation primitive.
4. A caller-controlled `allowStagedRemoval` boolean violated the journal model by giving generic removal authority it should never possess.
5. The validator stopped arbitrary coercion, but upsert reconstructed an object with `String()`, reintroducing coercion before persistence.
6. Thread provenance was added to ACTIVE identity, but missing provenance was treated as permission to resume rather than inability to prove same-thread ownership.

**Process correction:** every exported mutator must itself encode the invariant it claims, rather than assuming all current callers behave perfectly.

---

## Tests

| Suite | Result |
|-------|--------|
| Focused Repair-8 M1–M30 + matrix + freshness | **PASS 65/65** |
| Slice-1 Repair-1…8 combined | **PASS 232/232** |
| Item #6 + UX + Stage2A + session-open + provenance + Slice-1 | **PASS 473/473** |
| Full Control Center `npm test` | **PASS 857/857** |
| `GENERATED_BROWSER_CURRENT` | **PASS** |
| Authority walls | **PASS** |

Artifacts under `/opt/cursor/artifacts/roadmap-10-slice1-repair8-*.log`

---

## Explicit stop

**MERGED=NO** — OpenAI Supervisor review against externally frozen COMPLETE merge-tip diff.  
**DO NOT START SLICE 2. DO NOT START ROADMAP #11. DO NOT UNDO REPAIRS 1–7. DO NOT ADD R8 OVERRIDE FILE.**

```
HANDOFF FILE: rick/reviews/control-center/RICK_HANDOFF__control-center__roadmap-10-new-chat-archive-memory__slice1-repair-8__2026-09-30T18-40-00Z.md
HUMAN ATTENTION REQUIRED: YES
CURRENT STAGE: control-center / Roadmap #10 / Slice-1 Repair-8 / WAITING_SUPERVISOR
NEXT ACTION: Supervisor review COMPLETE merge-tip bind + attached .b64; do not merge until APPROVE
```
