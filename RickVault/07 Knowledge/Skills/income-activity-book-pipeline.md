---
title: Income activity book pipeline (KDP drafts)
type: knowledge
project: income
status: live
updated: 2026-10-15
authority: read-only
owner: Michael
roadmap_item: michael-income-activity-book-pipeline-a98beb
task_id: rt_3d2c8b6715ba
live_vault_rel: 07 Knowledge/Skills/income-activity-book-pipeline.md
---

# KDP activity / puzzle book pipeline

Reusable **draft** pipeline for Amazon KDP activity books. Puzzles are **pure procedural code** (zero per-book AI API cost): mazes, word search, sudoku, dot-to-dot, crosswords, with answer-key pages, interior + cover PDFs, trademark screen, and KDP disclosure JSON. **Does not publish or upload.**

## Batch gate

Each run builds **exactly 3 drafts** (kids, adults, family sampler) and one `rick_human_gate_batch_v1` (`human-gate-batch.json`) for Discord approval before any listing work.

## Code

- Core: `src/lib/rick-activity-books/`
- CC constants: `control-center/lib/income-activity-book-pipeline-core.js`

## Run locally

```powershell
cd "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
npm run smoke:income-activity-book-pipeline
```

Output is written under a temp directory (smoke) or a path you pass to `runActivityBookPipeline({ outputRoot })`.

## Walls

`livePublish`, `liveUpload`, and `retailerWrites` stay **DISABLED**. Trademark check uses bundled USPTO/Etsy/Amazon lists in `src/lib/rick-trademark-check/` (title+subtitle in pipeline; full title/tags/niche via `npm run check:trademark`) — not legal clearance. Live USPTO TESS ships **OFF**.
