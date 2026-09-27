# RICK HANDOFF — Control Center Batch Approvals View (Roadmap Item #3) — DISCOVERY

**Stage:** `control-center-batch-approvals-view`  
**Run ID:** `discovery`  
**Timestamp:** `2026-09-27T11-58-03Z`  
**Status:** PASS (discovery only — no implementation)  
**HUMAN ATTENTION REQUIRED:** NO  
**CURRENT STAGE:** discovery complete / ready for implementation planning  

## Verdict

Roadmap Item #3 (Batch Approvals View) should **extend** the existing `/approvals` human-attention inbox (`approvalsInboxPageHtml` + `listHumanAttentionItems`), not invent a parallel route. Per-item Approve/Deny already wire to existing pathways (`POST /approvals/bound`, `POST /approvals/approve`). There is **no** Approve All and **no** standing-authority grant surface.

## Key evidence (absolute paths)

- Aggregation: `/workspace/control-center/lib/approvals-inbox.js`
- Bound decisions: `/workspace/control-center/lib/bound-approvals.js`
- Legacy consume: `/workspace/control-center/lib/approvals.js`
- UI: `/workspace/control-center/lib/stage-a-pages.js` (`approvalsInboxPageHtml`)
- Routes: `/workspace/control-center/server.js` (`/approvals`, `/approvals/bound`, `/approvals/approve`)
- Nav: `/workspace/control-center/lib/nav.js` (Approvals already at `/approvals`)
- Schema: `/workspace/control-center/migrations/index.js` (v1 consumptions, v5 bound_approvals, v6/v7 prepared packets)

## Gaps for Item #3 (implementation hints only)

1. Status tabs `APPROVED` / `REJECTED` / `CONSUMED` filter `listHumanAttentionItems()` which only emits pending/attention rows — decided bound rows are not listed (`listBoundApprovals("PENDING")` only).
2. Tab label `REJECTED` ≠ store status `DENIED`.
3. File-backed `PENDING_APPROVAL.json` path has Approve but no Deny.
4. Informational cards (Night Shift merge scope, controller attention, task review) correctly have `approve: false`.
5. No JSON list API; HTML form POST only.
6. `business-approval-view.js` is presentation-only (disabled buttons); not wired to routes.

## Safety invariants observed

- `APPROVAL_DECISION_AND_EXECUTION_SEPARATED = true`
- `GENERIC_APPROVAL_EXECUTES_ARBITRARY_ACTION = false`
- `standingAuthorityGrantPresent: false` on business VM
- BOG CLOSED; no Approve All

## NEXT ACTION

Implement Item #3 by extending `/approvals` inbox (per-item existing pathways only); do not add Approve All or standing authority.

---

HANDOFF FILE: rick/reviews/control-center/RICK_HANDOFF__control-center-batch-approvals-view__discovery__2026-09-27T11-58-03Z.md  
HUMAN ATTENTION REQUIRED: NO  
CURRENT STAGE: control-center-batch-approvals-view / discovery PASS  
NEXT ACTION: Extend existing `/approvals` inbox for Batch Approvals View (per-item Approve/Deny via existing pathways)  
