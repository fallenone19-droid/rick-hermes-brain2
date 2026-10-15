# Rick handoff

CURRENT_STAGE: WAITING_HUMAN
ROADMAP_ITEM: income-opportunity-pool
TASK_ID: rt_94aa96c8ced8
PR: (open on branch cursor/rick-income-opportunity-pool-4575)
MERGE_AUTHORIZED: NO

## Current status

Research-only worker job: ten Goals.md lanes scored and added to the income opportunity **pool catalog** (`income-opportunity-pool-seeds.js` → `WEEKLY_OPPORTUNITY_SEEDS`). No launch, no experiments. Knowledge: `RickVault/07 Knowledge/Skills/income-opportunity-pool.md`. Weekly scan still **ships switched OFF** until `INCOME_OPPORTUNITY_WEEKLY_ENABLED=1`.

## Exact bind

- Branch: `cursor/rick-income-opportunity-pool-4575`
- Seeds: `control-center/lib/income-opportunity-pool-seeds.js`
- Engine merge: `control-center/lib/income-opportunity-engine-core.js`
- Smoke: `npm run smoke:income-opportunity-engine`

## Next exact action

Michael: review PR; run weekly scan with `--force` when ready to materialize ranked rows on `/opportunities`; after merge run Windows sync.
