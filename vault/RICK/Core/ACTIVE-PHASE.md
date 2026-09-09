# Active phase tracker — LOCKED PLAN

**Current:** **Development Automation Stage 2.1 — Approval / Worktree Deadlock Fix PASS** — safe acceptance complete  
**Updated:** 2026-09-09

## Books status (canonical)
- Stage 1–5: **PASS** (do **not** rerun unless repairing)
- Stage 6: **PASS** — Publishing Prep complete (`PUBLISHING PREP != PUBLISHING`)
- Stage 7: **PLANNED / NOT APPROVED** — End-to-End Book Factory Acceptance — **DO NOT START**
- Learning System Phase A: **PLANNED** (not started)

## Development automation
- Stage 2 (persistent unattended loop): **PASS**
- Stage 2.1: **PASS** — managed-state vs unexpected dirty; approve → `PENDING_APPROVAL` only; live `automation-test-safe-stage` acceptance PASS (single wake)
- Next planned synthetic: `automation-test-money-stage` (PLANNED — money gate negative; do not approve unless ordered)

**STOP rules:** No live KDP/upload/publish · no spend · no deploy · no Books Stage 7 · no Learning System Phase A.

OpenAI ↔ Cursor Bridge Stage 1 remains **PASS** (do not rerun).
