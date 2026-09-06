# Phase 0 — Rick Core audit

**Date:** 2026-09-06  
**Canon:** `rick/LOCKED-PLAN.md`  
**Probe:** `npx tsx scripts/phase0-capability-audit.ts`  
**Smokes:** `npm run smoke:phase0` · `npm run smoke:phase0:demo`  
**Decision:** Phase 10 **not started** — stay on foundation audit.

## Verdict

**Phase 0 Core is functionally present and smoke-green.**  
Hard blockers for “foundation ready”: none found in automated checks.  
Known PARTIALs are honest limits of Phase 0 (not missing modules).

| Status | Count |
|--------|------:|
| PASS | 23 |
| PARTIAL | 4 |
| GAP | 0 |

*(Automated probe: 23 PASS after idempotent overwrite fix on vault write apply.)*

## Checklist (Michael)

| # | Ask | Result | Where / evidence |
|---|-----|--------|------------------|
| 1 | Natural-language understanding | **PASS** (PARTIAL depth) | `intent.ts` regex classifiers + LLM chat via agent; brainstorm ≠ command |
| 2 | Intent detection | **PASS** | brainstorm / command / question / status / plan + STRAY factory gate |
| 3 | Conversation | **PASS** | demo chat smoke; brainstorm acceptance reply; system prompt |
| 4 | Context | **PASS** | `memoryContextBlock` + `tasksContextBlock` injected into Rick prompt |
| 5 | Memory | **PASS** | `memory.ts` → `.hermes/memory/rick-core.json` (user/project/fact/session) |
| 6 | Obsidian synchronization | **PARTIAL** | Shared schema + `RICK_VAULT_PATH` + `VAULT-SYNC.md` + git pull-sync. **Not** a live bi-di daemon |
| 7 | Project state | **PARTIAL** | `projectId` on tasks + memory `scope=project`; no separate project entity DB in Phase 0 |
| 8 | Task management | **PASS** | `tasks.ts` add/list/update + tools |
| 9 | Planning | **PASS** | `planning.ts` default plans by intent |
| 10 | Tool system | **PASS** | `tools.ts` registry + `executeRickTool` (core tools present) |
| 11 | Skill system | **PASS** | `.hermes/skills/rick-core/SKILL.md` + `listSkills` / `readSkill` |
| 12 | Model routing | **PASS** | `models.ts` cloud/local lanes by intent |
| 13 | Permissions | **PASS** | `approvals.ts` L1–L3 + request/resolve; vault write needs `approved=true` |
| 14 | Error handling | **PARTIAL** | Path safety throws; unknown-tool handling; no dedicated error-taxonomy module |
| 15 | Logging | **PASS** | `progress.ts` → `.hermes/memory/rick-progress.jsonl` |
| 16 | Verification | **PASS** | `verify.ts` / `verify_core` + phase0 smoke |
| 17 | Cloud Rick ↔ Local Rick sync | **PARTIAL** | Same vault schema; Cloud uses `./vault`; Local uses `RICK_VAULT_PATH` / RickVault; Michael `pull-sync` for git brain |

## Automated evidence

```text
npm run smoke:phase0          → PASS
npm run smoke:phase0:demo     → PASS (brainstorm, STRAY, verify)
npx tsx scripts/phase0-capability-audit.ts → PASS 23 / PARTIAL 4 / GAP 0
```

## PARTIAL meaning (not failures)

1. **NLU depth** — Phase 0 uses intent regex + model chat, not a standalone NLU service. Good enough for Core; refine later if needed.  
2. **Project entity** — projects are IDs hanging off tasks/memory, not a full project registry.  
3. **Error taxonomy** — operational throws exist; no formal error codes module.  
4. **Cloud↔Local sync** — architectural contract is correct; live sync is Michael-driven (`pull-sync` + shared vault path), not an always-on sync process.

## Live gates still on Michael

1. Pull-sync on Windows  
2. Live Ollama Cloud brainstorm in cockpit  
3. Open/init local RickVault on locked schema  

## Next

When Michael accepts Phase 0 audit → audit **Phase 1 Obsidian brain structure** the same way.  
**Do not** start Phase 10 until foundation audits through the ordered plan are done.
