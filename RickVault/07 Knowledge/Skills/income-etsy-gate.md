---
title: Income Etsy gate — digital & printable drafts
type: knowledge
project: income
status: active
owner: worker
roadmap_item: income-etsy-gate
task_id: rt_5cc168a2f1fe
live_vault_rel: 07 Knowledge/Skills/income-etsy-gate.md
updated: 2026-10-15
---

# Income Etsy gate — digital & printable drafts

Produces **three** Etsy listing drafts (mix of **digital download** and **printable PDF** SKUs) as **one human-gate batch**. Aligns with `etsy-digital.md` first experiments (seller spreadsheet, listing log, printable kit).

## Rules

- **Do not publish** before Michael **Approves** (batch or per-item gate in Control Center).
- **Deny any item** via per-item Deny on `gate_id`; batch Deny blocks the whole set.
- Live Etsy API / shop writes remain **DISABLED** in pipeline safety flags.
- Research in `etsy-digital.md` is heuristic only — not live Etsy metrics.

## Run

```bash
npm run smoke:income-etsy-gate
```

Programmatic: `runEtsyGatePipeline({ outputRoot, taskId })` from `src/lib/rick-income-etsy-gate/`.

## Related

| Path | Role |
| --- | --- |
| `rick/income/etsy-digital-gate/README.md` | Operator readme |
| `RickVault/07 Knowledge/Skills/etsy-digital.md` | Niche research |
| `.hermes/skills/rick-etsy/SKILL.md` | Full Etsy engine stages (separate from this batch gate) |
