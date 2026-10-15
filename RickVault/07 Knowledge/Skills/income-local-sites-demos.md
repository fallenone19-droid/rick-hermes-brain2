---
title: Local business website demos
type: knowledge
project: income
status: active
owner: agent_automation
source: 01 Human/Goals.md
roadmap_item: income-local-sites-demos
task_id: rt_e8db2e0c3469
---

# Local business website demos

Static **replacement-site previews** for researched local prospects. No outreach. Confidential fields stay in `rick/income/local-sites-demos/research/prospects.private.json` (gitignored).

## Commands

```bash
npm run build:local-sites-demos
npm run smoke:income-local-sites-demos
```

## Output

`rick/income/local-sites-demos/demos/<slug>/` — `index.html` + `styles.css`, plus gallery `demos/index.html`.
