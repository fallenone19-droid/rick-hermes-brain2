---
title: Income kids printables (Etsy + TPT drafts)
type: knowledge
project: income
status: live
updated: 2026-10-15
authority: read-only
owner: Michael
roadmap_item: michael-income-kids-printables-f12412
task_id: rt_b7b6c553eed8
live_vault_rel: 07 Knowledge/Skills/income-kids-printables.md
---

# Kids worksheets & activity printables

Reusable **draft** pipeline for Etsy and Teachers Pay Teachers digital packs. Combines **pipeline 1** (worksheet pages) and **pipeline 2** (activity pages), with trademark screen, quality checks, and marketplace AI disclosure JSON. **Does not list or upload.**

## Art policy

- Production pages: **self-made**, **licensed**, or **local/Ollama** only.
- **Blocked** for production: OpenAI, Anthropic, Midjourney, DALL·E, premium cloud image APIs, Cursor cloud image.

## Batch gate

Each run builds **exactly 3 drafts** and one `rick_human_gate_batch_v1` (`human-gate-batch.json`) so Michael can approve the set in Discord before any listing work.

## Code

- Core: `src/lib/rick-kids-printables/`
- CC constants: `control-center/lib/income-kids-printables-core.js`

## Run locally

```powershell
cd "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
npx tsx scripts/rick-income-kids-printables-smoke.ts
```

```bash
npm run smoke:income-kids-printables
```

Output is written under a temp directory (smoke) or a path you pass to `runKidsPrintablesPipeline({ outputRoot })`.

## Quality gate (PR: product PDF quality)

The pack PDF and cover preview are rendered from the real page SVGs (shared renderer `src/lib/rick-pdf-render`). A pack must have at least 12 pages (5+ worksheets, 4+ activities). The draft FAILS, and the pipeline refuses to gate it, if a PDF is malformed, any page is label-only, the page count is below the bar, or the PDF does not match the manifest. Pages are real worksheets now (count and write, letter tracing, number matching, a seeded maze with start and finish, connect-the-dots shapes, spot the pair). Question pages never print answers: the answers live only in an answer key at the back (text answers, plus maze solutions and the finished pictures); the quality gate fails if a question page prints a number word or the word answer. Mazes and pictures are verified like the activity books (solvable with one route; outlines do not cross); spot-the-pair has exactly one identical pair. The answer key does not count toward the 12-page bar. Content is still plain line work: whether it beats top sellers is the buyer-quality bar in `income-sale-ready-quality`.

## Walls

`liveList`, `etsyPublish`, `tptUpload`, and `retailerWrites` stay **DISABLED**. Trademark check uses bundled USPTO/Etsy/Amazon lists in `src/lib/rick-trademark-check/` (title+subtitle in pipeline; full title/tags/niche via `npm run check:trademark`) — not legal clearance. Live USPTO TESS ships **OFF**.
