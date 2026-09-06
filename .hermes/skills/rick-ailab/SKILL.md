---
name: rick-ailab
description: Phase 10 AI Lab — research→problem→requirements→model→data→RAG/finetune/train→eval→deploy(L3)→monitor.
---

# rick-ailab

Phase 10 AI Lab for Rick — fixture-first AI systems factory with L3 deploy gate.

## When to use

Michael wants to design/plan an AI system (RAG, finetune, or train) without dumping a factory or auto-deploying.

## Rules

- Never invent accuracy or revenue
- Never auto-deploy (`readyToDeploy` stays false; Michael L3 required)
- “AI lab factory” / “train all models” → STRAY
- Vault writes: propose → approve → apply
- Phase 12+ stay blocked until ordered
- Model routing: prefer Phase 11 `model_route` / `model_list` (AI Lab only picks a starting lane)

## Tools

`ailab_start` → `ailab_problem` → `ailab_research` → `ailab_requirements` →
`ailab_model` → `ailab_data` → `ailab_approach` → `ailab_train_plan` →
`ailab_evaluate` → `ailab_deploy_plan` → `ailab_monitor` / `ailab_status`
