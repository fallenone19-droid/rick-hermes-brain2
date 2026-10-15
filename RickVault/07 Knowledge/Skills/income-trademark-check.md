---
title: Income trademark check (US / marketplace lists)
type: knowledge
project: income
status: live
updated: 2026-10-15
authority: read-only
owner: Michael
roadmap_item: goal-trademark-check-on-titles-keywords-and-niches-us
task_id: rt_81229f552727
live_vault_rel: 07 Knowledge/Skills/income-trademark-check.md
---

# Trademark check (titles, keywords, niches)

Offline screen against **bundled** USPTO-style, Etsy, and Amazon seller watch lists. **Does not** call USPTO TESS or marketplace APIs (live USPTO ships **OFF**). **Not legal clearance.**

## Run

```powershell
cd "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
npx tsx scripts/rick-trademark-check.mts --title "..." --niche "..." --keyword "..." --proof-dir .\proof
```

```bash
npm run smoke:trademark-check
```

## Code

- Core: `src/lib/rick-trademark-check/`
- Operator readme: `rick/income/trademark-check/README.md`
- Draft pipelines still call `runTrademarkScreen` on **title + subtitle**; use this CLI for full **title + tags + niche** proof before listing gates.

## Walls

Read-only bundled data. No listing, publish, spend, or outbound contact.
