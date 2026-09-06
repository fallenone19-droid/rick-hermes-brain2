# Phase 1 — Obsidian brain (SPEC)

**Status:** Code-complete; re-audit graded in `PHASE-1-AUDIT.md` (16P / 2Part / 0Gap)  
**Depends on:** Phase 0 Core  
**Blocks:** Phase 2 Research Engine (also needs Phase 0 live Ollama smoke)  
**Audit probe:** `npx tsx scripts/phase1-capability-audit.ts`

## Goal

Cloud Rick and Local Rick share one Obsidian vault schema as durable state.

## Delivered

| Item | Location |
|------|----------|
| Vault schema | `src/lib/rick-core/obsidian.ts`, `vault/**` |
| Init script | `scripts/init-obsidian-vault.ps1` |
| Sync contract | `rick/VAULT-SYNC.md` |
| Read tools | `vault_list`, `vault_read` |
| Write policy | propose → approve → apply (default deny) |
| Canonical notes | `vault/RICK/Core/*`, `vault/RICK/User/Preferences.md` |
| Templates | Decisions / Projects / Memory |
| Hermes skill | `.hermes/skills/obsidian-vault/SKILL.md` |
| Retrieval smoke | `npm run smoke:phase1` |

## Access policy

- Read: allowed
- Write apply: Michael L3 approval only

## Done when

1. `npm run smoke:phase1` PASS (repo)
2. Michael opens local RickVault with same schema
3. Rick can answer retrieval questions from vault notes

## Not Phase 1

Live web research, book/video factories, opportunity engine.
