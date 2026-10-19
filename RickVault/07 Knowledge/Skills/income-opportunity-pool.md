---
title: Income opportunity pool — researched lanes
type: knowledge
project: income
status: research
owner: agent_scout
confidence: medium
authority: heuristic-only
source: 01 Human/Goals.md
roadmap_item: income-opportunity-pool
task_id: rt_94aa96c8ced8
live_vault_rel: 07 Knowledge/Skills/income-opportunity-pool.md
---

# Income opportunity pool — researched lanes

Research-only worker job. Ten lanes from Goals.md were scored with the **income opportunity engine** (eight dimensions + composite). Rows are in `control-center/lib/income-opportunity-pool-seeds.js` and merge into `WEEKLY_OPPORTUNITY_SEEDS` for weekly scout scans. **Nothing was launched** — no experiments, spend, or publish.

`01 Human/Goals.md` was not mounted on this agent; scores are heuristic research notes, not live market proof.

## Ranked pool (composite, higher = better)

| Rank | Composite | seedId | Lane |
| ---: | ---: | --- | --- |
| 1 | 7.1 | `ai_workflow_templates` | digital |
| 2 | 6.7 | `design_assets_dev_tools` | digital |
| 3 | 6.4 | `resume_products` | digital |
| 4 | 6.2 | `niche_databases_market_reports` | digital |
| 5 | 6.2 | `personalized_digital_products` | digital |
| 6 | 6.0 | `niche_directories` | websites |
| 7 | 6.0 | `rick_built_tool_licensing` | apps |
| 8 | 5.6 | `browser_extensions` | apps |
| 9 | 5.2 | `niche_podcasts` | podcast |
| 10 | 4.6 | `licensed_audio` | digital |

## Takeaways

- **Best fit now:** AI workflow templates and design/dev digital SKUs — fast listing, strong overlap with Rick/Hermes skills, moderate platform risk.
- **Strategic but slow:** Rick-built tool licensing — high recurring upside and skill fit; needs packaging, legal clarity, and a real buyer conversation before spend.
- **Deprioritize for this stack:** Licensed audio — production and rights overhead with weak skill fit unless tied to existing video/book IP.

Weekly scan still **ships switched OFF** until `INCOME_OPPORTUNITY_WEEKLY_ENABLED=1`; pool rows appear after scan materializes seeds.

Playbook mapping (2026-10-15): `digital` lane → `digital-products.md` + `etsy-digital.md`; `websites` → `websites.md`; `apps` → `mobile-apps.md` + `mobile-games.md` + `saas.md` (2026-10-19 remaining-areas); `video` → `video-editing.md`; `books`/KDP → `amazon-kdp.md`.

## Update log

| Date | Who | What changed | Why |
|---|---|---|---|
| 2026-10-19 | Cursor worker (`skills-remaining-areas`) | Apps lane mapping → mobile + saas notes | Remaining stub playbooks |
| 2026-10-15 | Cursor worker (income-skills-pass) | Playbook mapping; update log. | Link pool research to avenue notes |
