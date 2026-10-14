# Rick handoff

CURRENT_STAGE: WAITING_HUMAN
ROADMAP_ITEM: income-opportunity-engine
TASK_ID: rt_36f19ea0bf68
PR: (open on branch cursor/rick-income-opportunity-engine-c96b)
MERGE_AUTHORIZED: NO

## Current status

Weekly income opportunity engine owned by **agent_scout**: heuristic scoring (8 dimensions), ranked pool on `/opportunities`, top-3 proposal per scan, per-item approve → income experiment (budget, check date, scale/kill). **Ships switched OFF** until `INCOME_OPPORTUNITY_WEEKLY_ENABLED=1` or force from CC/CLI. Whole pool is not auto-launched.

## Exact bind

- Branch: `cursor/rick-income-opportunity-engine-c96b`
- Core: `control-center/lib/income-opportunity-engine-core.js`, `control-center/lib/income-opportunity-engine.js`
- CLI: `scripts/rick-income-opportunity-weekly.mts`
- Smoke: `npm run smoke:income-opportunity-engine`

## Next exact action

Michael: review PR; enable weekly scan when ready (`INCOME_OPPORTUNITY_WEEKLY_ENABLED=1`); after merge run Windows sync.
