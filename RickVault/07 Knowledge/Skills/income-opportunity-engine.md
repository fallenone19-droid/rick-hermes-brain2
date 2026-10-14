---
title: Income opportunity engine (weekly scout)
type: knowledge
project: income
status: active
owner: agent_scout
source: 01 Human/Goals.md
roadmap_item: income-opportunity-engine
---

# Income opportunity engine

Permanent weekly scout owned by **agent_scout**. Scores demand, competition, startup cost, time to first dollar, recurring potential, risk, platform-rule exposure, and skill fit. Ranks opportunities on Control Center **Opportunities** (page leaves Coming soon once rows exist). Each scan proposes the **top 3** to Michael; approved items become **one** income experiment at a time (budget, check date, scale/kill criteria). Experiment decisions nudge future scores. The whole pool is never auto-launched.

**Ships switched OFF** until `INCOME_OPPORTUNITY_WEEKLY_ENABLED=1` (or force from CC / `--force` CLI).

## CLI

```bash
npx tsx scripts/rick-income-opportunity-weekly.mts
npx tsx scripts/rick-income-opportunity-weekly.mts --force
```

## Control Center

`/opportunities` — weekly scout section, ranked pool with SVG score bars, approve-as-experiment forms.
