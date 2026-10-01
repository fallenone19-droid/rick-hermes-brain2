# RICK HANDOFF — Control Center Roadmap #10 Slice-1 Repair 1 (ARCHIVED_COMPLETION_NOT_REQUEST_BOUND)

```
STAGE_ID=control-center
RUN_ID=roadmap-10-slice1-repair-1-archived-completion-bound
TIMESTAMP=2026-09-29T23-44-36Z
ROADMAP_ITEM=10
SLICE=1
REPAIR=1
RESULT=PASS
MODE=WHOLE_CLASS_REPAIR
VERDICT_PREVIOUS=REQUEST_CHANGES
BLOCKER_PREVIOUS=ARCHIVED_COMPLETION_NOT_REQUEST_BOUND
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

**Locked product decisions:** unchanged (Decision 2 archive read-only; only Item #6 in-flight assistant completion exception).  
**Slice 2:** not started.

---

## Defect

`insertMessage()` treated `role === "assistant"` as sufficient to set `allowArchivedCompletion=true`, so generic `insertChatMessage(archivedId, "assistant", …)` could write to an ARCHIVED USER thread without a durable Item #6 request proof.

Prior A10 **masked** this: it asserted the desired “completion lands on A” outcome by calling the generic insert directly, **bypassing** `sendRickChat` / RUNNING `chat_requests` authorization.

---

## Repair

1. **Generic insert fail-closed** on ARCHIVED USER — `insertChatMessage` strips `item6ChatRequestId` / `allowArchivedCompletion` / `item6CompletionAuth`.
2. **`assertChatRequestAuthorizesArchivedAssistantWrite`** — proof requires durable `chat_requests` row with:
   - exact `request_id`
   - exact `thread_id`
   - exact `tenant_bind_key`
   - `state === "RUNNING"`
   - assistant role only
3. **`sendRickChat` executor** uses private `insertAssistantReply` that passes `item6ChatRequestId` + `callerBindKey` only on the Item #6 path.
4. **OPS unchanged** — still `allowOps` only; not routed through archived USER exception.
5. **Tenant omit bypass closed** for archived completion — `callerBindKey` required.

### Call-site class review

| Path | Result |
|------|--------|
| `insertChatMessage` (public) | Cannot authorize archived USER writes |
| `insertMessage` + `role=assistant` alone | Rejected when ARCHIVED |
| `executeRickChatRoutes` assistant inserts | All via `insertAssistantReply` + RUNNING proof |
| Session-open OPS | `allowOps` only |
| Observer / COMPLETED replay | Reads existing messages; no archived insert |
| Client `threadId` / body bind key | Still ignored |

---

## Process failure question (re-answered)

**Why could our implementation process fail to catch this?**

A10 encoded the *product outcome* (“assistant text exists on archived A”) while using the *wrong mechanism* (generic `insertChatMessage`). Happy-path New Chat + Item #6 suites never raced a live RUNNING executor through `sendRickChat`’s LLM/completion tail after archive, so the overly broad `role===assistant` escape hatch never failed CI. Sibling paths (retries, diagnostics, replay) could have inherited the same broad flag.

---

## Tests

| Suite | Result |
|-------|--------|
| Focused Slice-1 + Repair-1 R1–R18 | **PASS 30/30** |
| Item #6 lifecycle + session-open + provenance/UX/history | **PASS 109/109** |
| Full Control Center `npm test` | **PASS 655/655** |
| Authority walls (R18 + constants) | **PASS** |

Artifacts:
- `/opt/cursor/artifacts/roadmap-10-slice1-repair1-focused.log`
- `/opt/cursor/artifacts/roadmap-10-slice1-repair1-item6-auth.log`
- `/opt/cursor/artifacts/roadmap-10-slice1-repair1-full-cc-suite.log`

---

## Explicit stop

**MERGED=NO** — OpenAI Supervisor review of PR #374 against externally frozen COMPLETE merge-tip diff.

```
HANDOFF FILE: rick/reviews/control-center/RICK_HANDOFF__control-center__roadmap-10-new-chat-archive-memory__slice1-repair-1__2026-09-29T23-44-36Z.md
HUMAN ATTENTION REQUIRED: YES
CURRENT STAGE: control-center / Roadmap #10 / Slice-1 Repair-1 / WAITING_SUPERVISOR
NEXT ACTION: Supervisor review COMPLETE merge-tip bind externally; do not merge until APPROVE
```
