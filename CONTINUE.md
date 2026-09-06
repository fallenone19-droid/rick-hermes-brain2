# Saved progress

**LOCKED PLAN is canon.** See `rick/LOCKED-PLAN.md` + `rick/ACTIVE-PHASE.md`.

## Active now
- **PHASE 0 — Rick Core** (in progress, foundation scaffolded)
- Code: `src/lib/rick-core/*` wired through `src/lib/agent.ts`
- Vault stubs: `vault/` + `scripts/init-obsidian-vault.ps1`
- Skill: `.hermes/skills/rick-core/SKILL.md`
- Book drafting / factories = **PAUSED** (STRAY if requested)

## Next
1. `pull-sync`
2. Optional: open cockpit in demo mode and try the robot-story brainstorm
3. With Ollama key: live smoke of intent + `verify_core`
4. Only after Phase 0 checklist closes → Phase 1 polish / Phase 2 Research

## Pull-sync
```powershell
powershell -ExecutionPolicy Bypass -File "\\wsl$\Ubuntu\home\omni\rick-hermes-brain2\scripts\pull-sync.ps1"
```

## Paused (not deleted)
- CH03 edited draft + CH06 handoff under `rick/books/`
- Resume only when Phase 3 (Book Intelligence) is active
