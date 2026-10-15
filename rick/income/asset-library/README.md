# Asset library (licensed or self-made only)

Roadmap goal: **only licensed or self-made assets** — no copyrighted characters, music, fonts, or art without proof.

## What ships

- Library schema `rick_asset_library_v1` in `src/lib/rick-asset-library/`
- Shared franchise/trademark watch list used by income draft pipelines
- Kids printables drafts write `proof/asset-library.json` per draft (procedural pages recorded as `self_made`)

## Smoke

```bash
npm run smoke:asset-library
npm run smoke:income-kids-printables
```

## Product folder layout

```
drafts/<draftId>/
  proof/
    asset-library.json   # licence records for fonts, images, music, etc.
```

For **licensed** or **client_owned** assets, add `licenseProofRelPath` (e.g. `proof/fonts/ofl-license.txt`) before any live gate.
