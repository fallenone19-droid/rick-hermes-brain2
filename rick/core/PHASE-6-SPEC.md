# Phase 6 — Coding Engine

**Status:** IMPLEMENTED (fixture-first; software manager loop; no auto-deploy) — re-audit graded in `PHASE-6-AUDIT.md` (31P / 1Part / 0Gap)  
**Canon:** `rick/LOCKED-PLAN.md`  
**Code:** `src/lib/rick-coding/` · tools on Rick core · smoke `npm run smoke:phase6` · audit `npm run audit:phase6`

## Goal

Rick runs a dedicated **Coding Intelligence / software manager** workflow — not a
“coding factory dump.” Every project follows the locked product loop and the
engineering invariant:

**write → run → test → inspect → fix → retest**

Deploy stays a **plan** until Michael L3 approval. Never auto-deploy.

## Locked workflow

```
1. Idea / discovery
2. Requirements
3. Market
4. Competitors
5. Spec
6. UX
7. Architecture
8. DB
9. Backend
10. Frontend
11. AI layer (optional, model-router friendly)
12. Test plan
13. Security checklist
14. Deploy plan (gated)
15. Monitor plan
16. Coding loop report (write→run→test→inspect→fix→retest)
```

## Explicit non-goals (still STRAY)

- “Coding factory” dump language
- Website factory (Phase 7)
- Etsy factory (Phase 8)
- Auto-deploy / auto-publish without Michael L3
- Invented production metrics

## Tools

| Tool | Purpose |
|------|---------|
| `code_start` | Start coding project from seed idea |
| `code_requirements` | Must/should/could requirements |
| `code_market` | Market read |
| `code_competitors` | Competitor gaps |
| `code_spec` | Spec (+ vault propose) |
| `code_ux` | UX flows/screens |
| `code_architecture` | Architecture (+ vault propose) |
| `code_db` | Data model |
| `code_backend` | Backend plan |
| `code_frontend` | Frontend plan |
| `code_ai` | AI layer plan |
| `code_test` | Test plan (+ vault propose) |
| `code_security` | Security checklist |
| `code_deploy` | Deploy plan only |
| `code_monitor` | Monitor plan |
| `code_loop` | Critical write→run→test→inspect→fix→retest |
| `code_status` | List / show projects |

## Vault

- Specs → `CODING/Specifications/`
- Architecture → `CODING/Architecture/`
- Tests → `CODING/Tests/`
- Releases → `CODING/Releases/`
- Projects → `CODING/Projects/`

All writes: propose → Michael approve → apply.

## Acceptance

1. Idea → loop path works without LLM (fixture/deterministic)
2. `code_loop` records write→run→test→inspect→fix→retest cycles
3. Security / deploy not auto-ready without Michael L3
4. “Start coding factory” still STRAY; `code_start` is not
5. `npm run smoke:phase6` green
