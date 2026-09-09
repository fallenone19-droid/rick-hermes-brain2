# Active phase tracker — LOCKED PLAN

**Current:** **Development Automation Stage 2.1 — Approval / Worktree Deadlock Fix**  
**Updated:** 2026-09-09

## Books status (canonical)
- Stage 1–5: **PASS** (do **not** rerun unless repairing)
- Stage 6: **PASS** — Publishing Prep complete (`PUBLISHING PREP != PUBLISHING`)
- Stage 7: **PLANNED / NOT APPROVED** — End-to-End Book Factory Acceptance — **DO NOT START**
- Learning System Phase A: **PLANNED** (not started)
- **Do not approve Books Stage 7 or learning-system-phase-a in this change**

## Development automation
- Stage 2 (persistent unattended loop): **PASS**
- Stage 2.1: managed-state vs unexpected dirty classification; approve CLI → `PENDING_APPROVAL` only; no commit required to consume approval on next wake
- Safe synthetic stage (`automation-test-safe-stage`) is the only acceptance target for 2.1

**STOP rules:** No live KDP/upload/publish · no spend · no deploy · no Books Stage 7 execution · no Learning System Phase A.

OpenAI ↔ Cursor Bridge Stage 1 remains **PASS** (do not rerun).
