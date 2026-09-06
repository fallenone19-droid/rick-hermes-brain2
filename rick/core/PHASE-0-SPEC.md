# Phase 0 — Rick Core (spec)

**Status:** Implemented — foundation audit recorded in `PHASE-0-AUDIT.md`  
**Canon:** `rick/LOCKED-PLAN.md`  
**Code:** `src/lib/rick-core/`  
**Skill:** `.hermes/skills/rick-core/SKILL.md`  
**Vault stubs:** `vault/` (Phase 1 layout scaffolded with Core)  
**Audit probe:** `npx tsx scripts/phase0-capability-audit.ts`

## Delivered in this pass

| Capability | Location |
|------------|----------|
| Intent (brainstorm vs command) | `intent.ts` |
| Persistent memory | `memory.ts` → `.hermes/memory/rick-core.json` |
| Tasks | `tasks.ts` → `.hermes/memory/rick-tasks.json` |
| Planning | `planning.ts` |
| Approvals | `approvals.ts` |
| Model routing | `models.ts` |
| Verification | `verify.ts` |
| Progress log | `progress.ts` |
| Obsidian layout constants | `obsidian.ts` + `vault/**` |
| Tool registry + system prompt | `tools.ts` |
| Agent wiring | `src/lib/agent.ts` |

## Behavior gates

1. Factory / later-phase asks → **STRAY**
2. Brainstorm kids-robot story → challenge, no factory start
3. `verify_core` tool checks locked plan + active phase + vault template

## Not in Phase 0

Research engine, Book Intelligence, Video factory, Coding factory, Etsy, Opportunity engine, AI Lab, autonomy levels, command center UI.
