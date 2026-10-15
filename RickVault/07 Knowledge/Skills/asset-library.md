---
title: Asset library (licensed or self-made only)
type: knowledge
status: IN USE
owner: agent_auditor (Quality and Compliance manager)
updated: 2026-10-15
written_by: Cursor worker (goal-only-licensed-or-self-made-assets-no-copyrighted)
---

# Asset library

```yaml
area: asset-library
manager: agent_auditor
owner_model: glm-5.3
status: IN USE
last_verified: 2026-10-15
next_review_due: 2027-01-13
confidence: medium
has_real_results: no
```

## 1. What this is and how it makes money

Every product (Etsy download, website, video, book interior) must use **only licensed or self-made** fonts, images, music, characters, and art. The asset library is the proof folder: one JSON record per asset, with licence files for anything we did not make ourselves. It prevents takedowns and gate failures; it does not directly earn revenue.

## 2. The playbook (step by step)

1. **List every asset** in the deliverable (fonts, clip art, photos, audio, mockup backgrounds).
2. **Classify provenance:** `self_made`, `licensed`, or `client_owned` (buyer gave permission).
3. **For licensed/client_owned:** save the licence PDF or URL screenshot under `proof/` and set `licenseProofRelPath` in `proof/asset-library.json`.
4. **Run the watch screen** on titles and asset display names (franchise terms → blocked).
5. **Before any human gate:** `npm run smoke:asset-library` and the product pipeline smoke for that area.
6. **Michael approves** only when trademark + asset library + area checklists pass.

## 3. Tools and cost per unit

| Step | Tool | Free or paid | Cost per unit | Notes |
|---|---|---|---|---|
| Record assets | `proof/asset-library.json` + repo `src/lib/rick-asset-library/` | Free | $0 | Schema `rick_asset_library_v1` |
| Franchise screen | Shared watch list in code | Free | $0 | Not legal clearance |
| Licence files | Store in product `proof/` | Free | $0 | One file per font/stock pack |

## 4. Platform rules (dated)

| Platform | Rule | Source | Checked | Status |
|---|---|---|---|---|
| All income areas | No copyrighted characters, music, fonts, or art without licence proof | Goals note `01 Human/Goals.md` (Michael, 2026-10) | 2026-10-15 | CURRENT |
| Etsy | Originality + IP policy; asset proof expected in product folder | `etsy-digital.md` §6 | 2026-10-14 | CURRENT |

## 5. Quality checklist (before any gate)

- [ ] `proof/asset-library.json` exists and validates (`npm run smoke:asset-library`).
- [ ] Every non–self-made asset has `licenseProofRelPath` or `licenseName`.
- [ ] No `fixture` provenance on production-bound packages.
- [ ] Franchise watch screen not `BLOCKED` on title or asset names.
- [ ] Area playbook checklists (`etsy-digital.md`, `websites.md`, etc.) still satisfied.

## 6. Compliance checklist

- [ ] Trademark/copyright screen saved (see area playbooks).
- [ ] **Asset-license record** matches library JSON + files in `proof/`.
- [ ] No personal-use-only stock in resale products.
- [ ] Link `proof/asset-library.json` from the product folder index.

## 7. Reusable templates and prompts

| What | Where | Example |
|---|---|---|
| Library schema + validation | `src/lib/rick-asset-library/` | `validateAssetLibrary(lib)` |
| Operator readme | `rick/income/asset-library/README.md` | smoke commands |
| Kids printables auto-record | Pipeline writes procedural SVG pages as `self_made` | `proof/asset-library.json` per draft |

## 8. Teardowns: why the top performers win

No data yet — compliance is defensive, not a ranking factor.

## 9. Experiments log (the only place "what worked" is recorded)

| Date | What we made | Where | Hypothesis | Check date | Result | Decision | Lesson |
|---|---|---|---|---|---|---|---|
| — | — | — | — | — | — | — | no experiments yet |

## 10. What we have learned (rules)

- `[RESEARCH]` If provenance is `licensed` or `client_owned`, the library must name the licence or point at `proof/` — validation fails otherwise (2026-10-15, code in `rick-asset-library`).
- `[RESEARCH]` Franchise watch terms block automated drafts; human clearance still required for edge cases (2026-10-15).

## 11. Unverified and open questions

- Whether to require OCR/hash of licence files at gate time — not built yet; Michael decides when first live listing nears.

## 12. Hand-offs

- **Depends on:** `platform-policy.md`, `etsy-digital.md`, `websites.md`, Goals note.
- **Feeds:** All income draft pipelines; kids printables already writes the library file.

## Update log

| Date | Who | What changed | Why |
|---|---|---|---|
| 2026-10-15 | Cursor worker rt_2647a7b541c5 | Created note + code library | Roadmap goal licensed/self-made only |
