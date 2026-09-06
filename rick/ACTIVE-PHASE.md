# Active phase tracker — LOCKED PLAN

**Canon:** `rick/LOCKED-PLAN.md`  
**Active phase:** PHASE 0 — Rick Core  
**Active Cursor stage:** Stage 1 — Rick Core  
**Updated:** 2026-09-06

## Gate

Nothing from Phase 2+ ships until Phase 0 Core is real (intent + memory + tasks + tools + skills + model routing + verification + approvals + Obsidian integration).

Phase 1 vault folder structure is part of foundation and may run with / right after Core scaffolding — before Research Engine.

## Stray protocol

If Michael asks for books, videos, Etsy, coding factories, Claude chapter drafts, or later phases while Phase 0 is active:

> **STRAY:** Active phase is Phase 0 (Rick Core). That request belongs to Phase N. Return to Core.

## Checklist — Phase 0

- [x] Natural-language conversation surface (cockpit + Rick Core system prompt)
- [x] Intent understanding (brainstorm vs command) — `src/lib/rick-core/intent.ts`
- [x] Context awareness (memory + tasks injected into system prompt)
- [x] Persistent memory — `.hermes/memory/rick-core.json`
- [x] User preferences (memory scope `user`)
- [x] Project memory (memory scope `project`)
- [x] Task management — `tasks.ts`
- [x] Planning — `planning.ts`
- [ ] Research hooks (stub only — full engine is Phase 2)
- [x] Tool calling — `RICK_CORE_TOOLS` wired in `agent.ts`
- [x] Skill loading — list/read skill tools
- [x] Model selection / routing — `models.ts`
- [x] File management (vault layout + memory/task files)
- [ ] Web research capability hook (Phase 2)
- [x] Verification — `verify.ts`
- [x] Error handling (agent error events + tool failures)
- [x] Approval system — `approvals.ts`
- [x] Progress reporting — `progress.ts`
- [x] Obsidian integration (layout + `vault/` stubs + init script)

## Behavior acceptance test (Phase 0)

User: brainstorm children's robot story without committing.  
Rick: treats as brainstorm, challenges, offers stronger directions — does not auto-start a book factory.

**Demo mode:** passes this test via `brainstormAcceptanceReply`.

## Still open before Phase 0 = DONE

1. Live (non-demo) smoke with Ollama key: brainstorm turn + verify_core tool
2. Optional research-hook stub only (no Phase 2 engine)
3. Michael `pull-sync` + confirm Discord/Hermes sees `rick-core` skill
