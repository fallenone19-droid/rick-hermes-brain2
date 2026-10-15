# Trademark check (titles, keywords, niches)

Bundled **USPTO / Etsy / Amazon watch-list** screen for listing copy before gates. **Not legal clearance.** Live USPTO TESS search ships **OFF**.

## Run

```powershell
cd "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
npx tsx scripts/rick-trademark-check.mts --title "Your title" --niche "niche" --keyword "tag one" --keyword "tag two" --proof-dir .\proof
```

```bash
npm run check:trademark -- --title "Your title" --keyword "tag"
npm run smoke:trademark-check
```

Exit codes: `0` PASS, `2` BLOCKED, `3` REVIEW_REQUIRED.

## Code

`src/lib/rick-trademark-check/` — shared by kids printables and KDP activity-book draft pipelines.
