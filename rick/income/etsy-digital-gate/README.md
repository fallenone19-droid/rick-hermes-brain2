# Etsy digital + printable drafts (batch gate)

Three listing **drafts** per run (digital downloads + printable PDF kit), one `human-gate-batch.json` for Discord / Control Center review.

**Does not publish to Etsy.** Michael approves or denies the batch (or any single item by `gate_id`) before any live listing step.

## Commands

```bash
npm run smoke:income-etsy-gate
npx tsx scripts/rick-income-etsy-gate-smoke.ts
```

## Code

- Core: `src/lib/rick-income-etsy-gate/`
- Control Center constants: `control-center/lib/income-etsy-gate-core.js`

## Output

Pass `outputRoot` to `runEtsyGatePipeline({ outputRoot, taskId })`. Drafts land under `drafts/<draftId>/` with product files, `listing-draft.json`, and `manifest.json`. See `batch-approval.md` in the run root.

roadmap_item=`income-etsy-gate`
