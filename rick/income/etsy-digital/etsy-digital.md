# Etsy digital downloads (income) — sample batch 001

Three **draft-only** digital-download listings for Michael to review before any Hermes gate or Etsy API draft. Rick does **not** publish, price as fact, or claim sales.

## The product files now exist (added 2026-10-16)

Until now these three listings described products whose files did not exist (audit grades F for 606 and 608). The files are now built for real by `src/lib/rick-etsy-products` (run `npx tsx src/lib/rick-etsy-products/cli.ts <folder>`):

- **Undated weekly planner**: 75-page PDF (cover, how-to, year at a glance, 12 monthly overviews, 52 weekly spreads, notes, dot grid) in US Letter and A4, plus 4 preview images.
- **Geometric wall-art set**: 3 original designs x 3 print sizes (8x10, 11x14, 16x20 in) as print-ready PDFs, plus 3 preview images.
- **Freelancer income and expense log**: 19-page PDF (cover, how-to, annual summary, 12 monthly logs, categories, mileage log, quarterly worksheet) in US Letter and A4, a starter CSV, plus 3 preview images.

Each product is checked against its hard buyer bar by opening the files. To review the three listings against the built files: `npx tsx src/lib/rick-etsy-products/cli.ts <folder>`, then `npx tsx scripts/rick-supervisor-buyer-review.mts --batch-json rick/income/etsy-digital/reviews/batch-001-listings.json --products-root <folder> --fixture`. Prices and listing images (mockups on a room photo) are still for Michael; nothing is listed or published.

## Pre-gate checklist (all three samples)

| Gate | Batch 001 status |
| --- | --- |
| Trademark / brand scan | Completed in each draft — no third-party marks, characters, or sports/league names |
| Assets | Original layouts and geometry only; no stock photos, no scraped art, no trademarked clip art |
| Supervisor buyer review | **Listing text only** passed on batch 001 (`reviews/batch-001-listings.json`). No product file was opened (the planner PDF, wall-art files and income log did not exist), so this was NOT a product approval and does not count. Corrected 2026-10-16 after the quality audit; the review now opens the product folder and cannot approve without it. Live OpenAI ships OFF |
| Etsy AI disclosure | Draft disclosure copy included (listing + shop policy note); Michael confirms final wording at publish |
| Honesty | No invented reviews, revenue, bestseller claims, or “as seen on TV” language |

**Publish status:** `DRAFT — DO NOT PUBLISH`

## Sample products (fixture batch)

| ID | Slug | Draft file | Format |
| --- | --- | --- | --- |
| 1 | `undated-weekly-planner-a4` | [drafts/sample-01-undated-weekly-planner.md](drafts/sample-01-undated-weekly-planner.md) | Printable PDF (A4 + US Letter) |
| 2 | `neutral-geometric-wall-art-3pack` | [drafts/sample-02-neutral-geometric-wall-art.md](drafts/sample-02-neutral-geometric-wall-art.md) | Printable PNG/PDF (3 designs) |
| 3 | `freelance-income-expense-log` | [drafts/sample-03-freelance-income-expense-log.md](drafts/sample-03-freelance-income-expense-log.md) | Printable PDF (US Letter + A4, 19 pages) + starter CSV |

Preview assets (self-made, committed): `previews/` — simple SVG geometry for sample 2 mockup planning only.

## After review

1. Open each draft and `drafts/supervisor-buyer-review-batch-001.md`.
2. Michael decides go / revise / drop per listing.
3. Only after Supervisor APPROVE + human gate: use Phase 8 `etsy_*` tools for listing draft in Etsy (still not live until Michael publishes).

## Authority

- **Pricing:** Bands are placeholders until Michael sets price from costs and comps (no invented revenue).
- **Legal / tax:** Digital product and spreadsheet disclaimers are non-advice; Michael edits before publish.

Source: `01 Human/Goals.md` · `roadmap_item=income-etsy-draft-3` · `task_id=rt_083682d32def`
