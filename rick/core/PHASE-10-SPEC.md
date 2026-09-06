# Phase 10 — AI Lab (SPEC)

**Status:** IMPLEMENTED (fixture-first; L3 deploy gate) — graded in `PHASE-10-AUDIT.md` (29P / 1Part / 0Gap)  
**Canon:** `rick/LOCKED-PLAN.md` § PHASE 10  
**Depends on:** Foundation Phases 0–9 accepted  
**Code:** `src/lib/rick-ailab/` · tools on Rick core · `npm run smoke:phase10` · `npm run audit:phase10`

## Goal

Rick runs an **AI Lab / AI systems factory**:

```
research → problem → requirements → model → data
  → RAG / finetune / train → test → deploy → monitor
```

Fixture-first. No auto-deploy. No invented accuracy.

## Delivered

| Item | Location |
|------|----------|
| Pipeline | `src/lib/rick-ailab/` |
| Tools | `ailab_start` … `ailab_status` |
| Skill | `.hermes/skills/rick-ailab/SKILL.md` |
| Vault | `vault/AI_LAB/{Models,Datasets,Training,Evaluations,Experiments,Deployments}` |
| Smoke / audit | `npm run smoke:phase10` / `audit:phase10` |

## Access policy

- Read / plan: allowed after foundation accept  
- Vault write apply: Michael L3 approval  
- Deploy: `readyToDeploy=false` until Michael L3  

## Explicit non-goals (STRAY)

- AI factory dump / train-all-models spam  
- Auto-deploy without Michael L3  
- Invented accuracy / revenue  
- Phase 11–15 (Model Manager, Hybrid, Autonomy, Learn, Command Center)

## Done when

1. `npm run smoke:phase10` PASS  
2. `npm run audit:phase10` 0 GAP  
3. Deploy plan never auto-ready  

## Stop

Michael ordered: build Phase 10 then stop. Phase 11+ wait for explicit order.
