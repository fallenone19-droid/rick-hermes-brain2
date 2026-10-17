# Skill: etsy-product
Item type `etsy-product` (Etsy digital drafts and listings). Output: the PRODUCT FILES a buyer downloads (planner PDF in A4 and US Letter, wall-art print files at print resolution, an income/expense log as a spreadsheet) AND the listing draft that describes exactly those files. Draft only; a listing publishes only through a RED gate.

## Steps that produce an A
1. **The listing describes files that exist.** Every file named in the listing ("2 PDF files", "PNG 300 DPI", "XLSX") exists in the product folder and opens. If the product folder is missing, there is no listing.
2. **Format bars:** planner PDF in A4 and Letter, readable fonts (licensed or system-safe stated truthfully), no placeholder rows; wall art as 300 DPI PNG/PDF in the common frame ratios; the log as a real XLSX/CSV with formulas that work.
3. **Review it as a buyer:** would a stranger pay this price for these pages? Compare with 3 real top sellers (screenshots from Michael if the tool cannot read Etsy) and say what they have that this lacks.
4. **Trademark scan really run** (title, tags, niche), with the date and result; never a "fixture" scan.
5. **Price from evidence** (comparable listings with dates) or labelled provisional; profit per sale: price minus Etsy fees (listing, transaction, payment) minus your costs.
6. **One source of truth:** one Etsy tree, merged into the existing note; never a parallel copy (L-032).
7. The buyer-supervisor review (OpenAI) runs on the real product, not on text.

## Always (every pack)
- **No pack, no job**: this pack exists, so the job may run; the worker never invents its own bar.
- **Buyer and profit thinking:** would a stranger pay this price for this, and does Michael make money on a sale (price, platform fee, cost to make, profit per sale)? A product that loses money at a sensible price is a miss.
- **Open the real output** (PDF pages, the page in a browser, the file) and read at least 3 pieces of it; verify content from the artifact, not from the generator's own output.
- **Break test:** break one rule on purpose in a scratch copy and confirm a test fails; a gate must FAIL the known-bad sample.
- **Nothing publishes, uploads, sends, spends or logs in** (draft only; RED gate for anything else). Real people's data stays in a gitignored private folder with codenames in git.
- **PR text says only what the diff shows**, with a files table under its own `##` heading; known limits stated.

Rubric: `RUBRIC.md`. Examples: `examples/gold/`, `examples/bad/`.
