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

## Walls

`liveList`, `etsyPublish`, `tptUpload`, and `retailerWrites` stay **DISABLED**. Trademark check uses bundled USPTO/Etsy/Amazon lists in `src/lib/rick-trademark-check/` (title+subtitle in pipeline; full title/tags/niche via `npm run check:trademark`) — not legal clearance. Live USPTO TESS ships **OFF**.
