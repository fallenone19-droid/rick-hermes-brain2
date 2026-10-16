# Buyer-quality bars (stage 3)

Hard minimums per product type, checked in code before a draft can earn buyer-supervisor **APPROVE** when `productFacts` are supplied on the listing review input.

**PROVISIONAL:** On 2026-10-15 Etsy returned 403 and Amazon 503, so comparables in `src/lib/rick-product-quality/bars.ts` come from search-result summaries only. Michael must confirm real top sellers (sort by best-selling, check badges) before treating counts or prices as canon.

## Commands

```bash
npm run smoke:product-buyer-bars
npx tsx scripts/rick-product-buyer-bars.mts --facts-json path/to/facts.json
```

Example facts JSON:

```json
{
  "type": "etsy_planner",
  "title": "Undated weekly planner",
  "qualityGate": "PASS",
  "paperSizes": ["US Letter", "A4"],
  "fileTypes": ["pdf"]
}
```

Wire into buyer supervisor (618): pass the same object as `productFacts` on each listing in a batch JSON or single `--` review.

## Product types

| `type` | Hard bar (summary) |
|---|---|
| `activity_book_adult` | ≥100 puzzles, answer key, cover, ≥24 pages, quality gate PASS |
| `activity_book_kids` | ≥60 puzzles, answer key, cover, ≥24 pages |
| `kids_printable_pack` | ≥12 content pages, US Letter + A4, cover |
| `etsy_planner` | PDF, US Letter + A4 |
| `etsy_wall_art` | Set of 3 designs, ≥3 print sizes, image/PDF files |
| `etsy_income_log` | ≥5 pages, PDF or spreadsheet |
| `etsy_stub` | At least one sellable file type |
