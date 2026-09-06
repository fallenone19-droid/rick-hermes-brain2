# Phase 10 — AI Lab (SPEC only — not implemented)

**Status:** SPEC DRAFT — **implementation blocked** until Michael accepts foundation (`rick/FOUNDATION-ACCEPTANCE.md`)  
**Canon:** `rick/LOCKED-PLAN.md` § PHASE 10  
**Depends on:** Phases 0–9 accepted  
**Blocks:** Phase 11 Model Manager

## Goal

Rick runs an **AI Lab / AI systems factory**:

```
research → problem → requirements → model → data
  → RAG / finetune / train → test → deploy → monitor
```

Eventually: sell AI systems to businesses.  
Not a “train everything now” dump. Not Phase 11–15.

## Vault (already scaffolded)

```
AI_LAB/
  Models/
  Datasets/   (LOCKED-PLAN: Datasets)
  Training/
  Evaluations/
  Experiments/
  Deployments/
```

Writes: propose → Michael L3 approve → apply.

## Planned modules (when ungated)

| Module | Role |
|--------|------|
| `src/lib/rick-ailab/` | Pipeline + store + types |
| `ailab_start` … `ailab_status` | Tool surface on Rick core |
| `.hermes/skills/rick-ailab/SKILL.md` | Hermes skill |
| `npm run smoke:phase10` | Fixture smoke |
| `npm run audit:phase10` | Capability audit |

## Locked workflow (target)

1. Lab project start / problem framing  
2. Research (reuse Phase 2)  
3. Requirements  
4. Model choice (cloud/local — handoff to Phase 11 router later)  
5. Dataset / corpus plan  
6. Approach: RAG vs finetune vs train  
7. Training / indexing plan (fixture-first)  
8. Evaluation harness  
9. Deploy plan (L3 gated — no auto-deploy)  
10. Monitor / drift checklist  

## Explicit non-goals (STRAY until built + approved)

- “AI factory dump” / train-all-models spam  
- Auto-deploy models without Michael L3  
- Invented accuracy / revenue claims  
- Skipping to Autonomy / Command Center (Phases 13–15)

## Acceptance (when implemented)

1. Fixture path: start → evaluate → deploy-plan without live GPU  
2. Deploy not auto-ready (`requiresMichaelL3 === true`)  
3. “Start AI factory” STRAY; `ailab_start` allowed  
4. Vault notes under `AI_LAB/` propose-only until approved  
5. `npm run smoke:phase10` green  

## Do not implement this SPEC until foundation acceptance.
