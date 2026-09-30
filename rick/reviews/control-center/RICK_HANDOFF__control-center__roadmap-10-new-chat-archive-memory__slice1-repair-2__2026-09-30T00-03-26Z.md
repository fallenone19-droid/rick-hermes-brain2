# RICK HANDOFF — Control Center Roadmap #10 Slice-1 Repair 2 (NEW_CHAT_INFLIGHT_OBSERVER_IDENTITY_BREAK)

```
STAGE_ID=control-center
RUN_ID=roadmap-10-slice1-repair-2-new-chat-observer-identity
TIMESTAMP=2026-09-30T00-03-26Z
ROADMAP_ITEM=10
SLICE=1
REPAIR=2
RESULT=PASS
MODE=WHOLE_CLASS_REPAIR
VERDICT_PREVIOUS=REQUEST_CHANGES
BLOCKER_PREVIOUS=NEW_CHAT_INFLIGHT_OBSERVER_IDENTITY_BREAK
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
NOTE=Committed handoff MUST NOT claim authoritative COMPLETE Supervisor binding. After this binding/repair handoff commit freezes the branch, generate `git diff --binary --full-index BASE_COMMIT..REMOTE_HEAD` and report COMPLETE_* externally. Do not treat FINAL_*/COMPLETE_* placeholders in this file as the merge-tip bind.
PRODUCTION_CODE_CHANGED_DURING_REPAIR=YES
PRODUCTION_CODE_CHANGED_DURING_BINDING_REPAIR=NO
REPAIR_1_UNDONE=NO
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

**Locked product decisions:** unchanged (1 empty New Chat no-op; 2 never reactivate archived; 3 OPS for session-open; 4 tenant_bind_key only).  
**Repair 1:** intact — archived assistant writes remain Item #6 RUNNING-request-bound.  
**Slice 2:** not started.

---

## Defect

Approved Roadmap #10 discovery contract: switch thread while RUNNING → old request continues; UI observes old `clientRequestId`; new sends use the new thread.

`public/rick-chat-ux.js` violated that in two related ways:

1. `runNewChat()` gated on `if (newChatInFlight || inFlight) return` — New Chat was blocked while Item #6 chat transport was in flight, so the real product UI could not produce the Repair-1 race that backend tests created by calling `performNewChat()` inside a mocked provider fetch.
2. On successful New Chat, `clearActiveIdentity()` discarded the previous Item #6 observer identity, turning RUNNING/UNKNOWN work into untracked work and encouraging unsafe duplicate execution on Stage 2A / long-running paths.

---

## Repair

1. **New Chat gate** — `decideNewChatClientGate({ newChatInFlight, chatInFlight })` allows New Chat while `chatInFlight`/`inFlight` is true; only `newChatInFlight` blocks duplicates.
2. **No Send coupling** — New Chat disables only `[data-rick-chat-new]` buttons; does **not** call `setBusy(true)` (would unlock Send in `finally` while RA still RUNNING).
3. **Detach, don’t discard** — on non-noop New Chat success, snapshot nonterminal active identity → `applyNewChatSuccessToClientStorage` upserts into bounded detached observation collection keyed by `clientRequestId`, bound to `archivedThreadId` (thread A).
4. **Clear ACTIVE send identity only** — so thread B mints a fresh `clientRequestId` (RB ≠ RA). RA is never rebound to B.
5. **Detached observation path** — `pollDetachedUntilSettled` / `decideDetachedObservationUi`: GET-only; never appends assistant bubbles into active transcript; never mutates/clears active send identity; UNKNOWN / unrecognized fail-closed retain; terminal clears only that detached entry.
6. **Reload recovery** — detached collection in `sessionStorage` (`rick.cc.chatDetachedObservations.v1`); `maybeResumeDetachedObservations` on load.
7. **No server cancel** — New Chat does not abort/cancel RA server execution.
8. **Repair 1 unchanged** — archived completion authority still requires exact RUNNING Item #6 proof.

### Separation

| Concept | Storage | Role |
|---------|---------|------|
| ACTIVE-THREAD SEND IDENTITY | `rick.cc.chatActiveRequest.v1` | Current thread B send / poll |
| DETACHED/ARCHIVED OBSERVATION | `rick.cc.chatDetachedObservations.v1` | Prior RA(s) on archived A (bounded keyed list) |

---

## Process failure question (re-answered)

**Why could our implementation process fail to catch a production defect here?**

The Repair-1 backend test created the New Chat race by calling `performNewChat()` **directly inside a mocked provider fetch**. That proved server persistence (completion lands on archived A) but **bypassed the actual `rick-chat-ux.js` interaction**, where:

- `inFlight` blocked New Chat from ever firing during a live send
- `clearActiveIdentity()` discarded the old observer after New Chat

Library/backend tests that invoke internal functions (`performNewChat`, `sendRickChat`) during mocked I/O can green-pass while the real client state machine still cannot reach that transition — or reaches it only by destroying observation identity. Sibling defects: tests that assert product outcomes through helper/API shortcuts without driving the public UI gate, busy flags, storage keys, and reload recovery path (same class as Repair-1’s A10 masking via generic `insertChatMessage`).

---

## Tests

| Suite | Result |
|-------|--------|
| Focused Repair-2 U1–U24 behavioral | **PASS 10/10** |
| Slice-1 + Repair-1 + Repair-2 | **PASS 40/40** |
| Item #6 lifecycle + UX + Stage 2A | **PASS 99/99** |
| Session-open + provenance + history | **PASS 73/73** |
| Full Control Center `npm test` | **PASS 665/665** |
| Authority walls (U23) | **PASS** |
| Repair-1 race U18 | **PASS** |

Artifacts:
- `/opt/cursor/artifacts/roadmap-10-slice1-repair2-focused.log`
- `/opt/cursor/artifacts/roadmap-10-slice1-repair2-slice1-suite.log`
- `/opt/cursor/artifacts/roadmap-10-slice1-repair2-item6-ux-auth.log`
- `/opt/cursor/artifacts/roadmap-10-slice1-repair2-session-provenance.log`
- `/opt/cursor/artifacts/roadmap-10-slice1-repair2-full-cc-suite.log`

---

## Explicit stop

**MERGED=NO** — OpenAI Supervisor review of PR #374 against externally frozen COMPLETE merge-tip diff.  
**DO NOT START SLICE 2. DO NOT START ROADMAP #11. DO NOT UNDO REPAIR 1.**

```
HANDOFF FILE: rick/reviews/control-center/RICK_HANDOFF__control-center__roadmap-10-new-chat-archive-memory__slice1-repair-2__2026-09-30T00-03-26Z.md
HUMAN ATTENTION REQUIRED: YES
CURRENT STAGE: control-center / Roadmap #10 / Slice-1 Repair-2 / WAITING_SUPERVISOR
NEXT ACTION: Supervisor review COMPLETE merge-tip bind externally; do not merge until APPROVE
```
