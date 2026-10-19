---
title: Income experiment tracker
type: knowledge
project: income
status: live
updated: 2026-10-14
authority: read-only
owner: Michael
confidence: high
tags:
  - experiments
  - income
source: 01 Human/Goals.md
roadmap_item: income-experiment-tracker
task_id: rt_891ba1d96af3
live_vault_rel: 07 Knowledge/Skills/income-experiment-tracker.md
---

# Income experiment tracker

`01 Human/Goals.md` asks Rick to treat every product, video, and listing as an experiment with a check date. On that date the decision is **scale**, **improve**, or **kill**, recorded in Control Center and appended to the matching avenue skill note.

## Check windows

| Kind | Days until check |
| --- | --- |
| listing | 14 |
| product | 14 |
| video | 7 |

## Control Center

- Page: `/income-experiments` (`control-center/lib/income-experiments-page.js`)
- Storage: `income_experiments` table (schema migration 11)
- Core rules: `control-center/lib/income-experiment-core.js`

## Avenue skill notes

Decisions append under `## Experiment decisions` in:

| Avenue | Vault file |
| --- | --- |
| etsy / listing | `etsy-experiments.md` |
| youtube / tiktok / video | `video-experiments.md` |
| kdp / books / product | `kdp-experiments.md` |
| digital | `digital-experiments.md` |
| merch | `merch-experiments.md` |
| affiliate | `affiliate-experiments.md` |
| other | `income-experiments-other.md` |

Playbooks for each lane: `README.md` gold-standard table (`video-editing.md`, `amazon-kdp.md`, `digital-products.md`, etc.) plus remaining-area notes (`affiliate.md`, `newsletters.md`, `mobile-games.md`, …).

Override vault root with `RICK_VAULT` (same as Market page).

## CLI

```powershell
cd "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
npx tsx scripts/rick-income-experiment-check.mts
```

## Tests

```bash
node --test control-center/test/income-experiment-tracker.test.js
npm run smoke:income-experiment-tracker
```

## Walls

No publish, no spend, no invented metrics. Early decisions before check date are rejected unless a test passes `allowEarly`.

## Update log

| Date | Who | What changed | Why |
|---|---|---|---|
| 2026-10-19 | Cursor worker (`skills-remaining-areas`, `rt_86e806e78208`) | Playbook pointer lists remaining-area notes | Remaining stub playbooks |
| 2026-10-15 | Cursor worker (income-skills-pass) | Full avenue → experiment file table; playbook pointer. | Created missing `*-experiments.md` stubs |
