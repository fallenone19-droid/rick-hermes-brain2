---
title: Income sales & distribution tooling (run guide)
type: knowledge
project: income
status: live
updated: 2026-10-16
authority: read-only
owner: Michael
confidence: high
tags:
  - sales
  - distribution
  - seo
source: 01 Human/Goals.md
roadmap_item: michael-income-sales-distribution-expert-cc64d1
task_id: rt_43deed3b3372
live_vault_rel: 07 Knowledge/Skills/income-sales-distribution-tooling.md
---

# Income sales & distribution tooling (run guide)

Playbook (gold standard): **`sales-distribution.md`**. This file is the **run guide** for repo tools.

## What ships

| Piece | Path |
| --- | --- |
| Playbook | `RickVault/07 Knowledge/Skills/sales-distribution.md` |
| Lint CLI | `scripts/rick-income-sales-distribution-lint.mts` |
| Core rules | `src/lib/rick-sales-distribution/`, `control-center/lib/income-sales-distribution-core.js` |
| Fixtures | `rick/income/sales-distribution/fixtures/` |
| Hermes skill | `.hermes/skills/rick-sales-distribution/SKILL.md` |

**Ships switched OFF** for live publish, paid ads, automated outreach, and platform price edits until Michael enables outside this repo.

## Commands

```powershell
npm run smoke:income-sales-distribution
npx tsx scripts/rick-income-sales-distribution-lint.mts --platform etsy --file rick/income/sales-distribution/fixtures/listing-etsy-sample.json
```

## Experiments & outreach

- A/B outcomes feed **`/income-experiments`** then avenue `*-experiments.md` notes.
- Local email drafts: `rick/income/local-sites-proposals/` (never auto-send).

## Update log

| Date | Who | What changed | Why |
|---|---|---|---|
| 2026-10-16 | Cursor worker (cc64d1) | Initial tooling + playbook pointer. | Roadmap `michael-income-sales-distribution-expert-cc64d1` |
