# Activity / puzzle book pipeline (KDP drafts)

Procedural puzzle books (mazes, word search, sudoku, dot-to-dot, crosswords) with answer keys, interior + cover PDFs, trademark screen, and KDP disclosure JSON.

**Does not publish or upload.** Each run produces **3 drafts** and one `human-gate-batch.json` for Discord review.

## Commands

```bash
npm run smoke:income-activity-book-pipeline
npx tsx scripts/rick-income-activity-book-pipeline-smoke.ts
```

## Code

- Core: `src/lib/rick-activity-books/`
- Control Center constants: `control-center/lib/income-activity-book-pipeline-core.js`

## Output

Pass `outputRoot` to `runActivityBookPipeline({ outputRoot, taskId })`. Drafts land under `drafts/<draftId>/` with SVG pages, `interior.pdf`, `cover.pdf`, and manifests.

roadmap_item=`michael-income-activity-book-pipeline-a98beb`
