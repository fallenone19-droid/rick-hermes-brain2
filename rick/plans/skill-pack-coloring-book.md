---
title: Level 1 plan — coloring-book skill pack (every page matches the theme; kids age range on the cover)
type: plan
roadmap_item: plan-skill-pack-coloring-book
target_roadmap_item: skill-pack-coloring-book
task_id: rt_c5fc5916082f
area: coloring-book
last_verified: 2026-10-18
next_review_due: 2027-01-16
confidence: high for the code cites; low for every KDP or Etsy dollar figure (none could be read on 2026-10-18)
has_real_results: no
---

# Coloring-book pack: make "every page matches the theme" and "age range on the cover" a check that can fail

**Decision:** Claude Code adds one rule to the shared buyer bar on main: a new product type `coloring_book_kids` in `src/lib/rick-product-quality/bars.ts`. Its hard check refuses a kids coloring book when any page's named subject is not on the book's theme list, or when the cover PDF has no "Ages N to M" text. The facts come from the real files, read by `inspectProductFiles` in `src/lib/rick-product-quality/inspect-product.ts`. Both PR 735 and PR 741 wrote their own `coloring_book_kids` bar inside their own pull request, and neither bar had a line for either promise. With the rule in the shared bar, the next coloring pipeline gets the check through `buyerBarCheck`, the same call every draft pipeline already makes. This plan does not pick a niche or a price. The profit worksheet at the end is labelled ESTIMATE because no KDP or Etsy page could be read today. The pack stays `"status": "draft"` (`skills/index.json` line 97) until a book reaches B.

This file is the only file in this pull request. It does not add a skill note. The coloring findings belong to the existing notes (`income-activity-book-pipeline.md`, `etsy-digital.md`, `amazon-kdp.md`), and none of them is edited here because the task allows one file.

## 1. WHAT IS WRONG

### 1.1 The real failures (Inspector record)

`skills/coloring-book/examples/bad/README.md` (6 lines, read 2026-10-18):

- Line 3, PR 735 (grade D): "Jungle Friends: cute animals for ages 4-8" was full of rockets, houses, stars, crowns, sailboats and trees all labelled "Color the animal". The variety check "could never fail because its key included each page's unique seed."
- Line 5, PR 741 (grade D): `runIncomeRoadmapDraftJob` was called only by its own smoke. The wiring tests grepped source text. The coverage check was inert, and "a 3-circle owl on the shipped background would pass."

The code behind those notes is on two closed branches. I checked each cite below with `git show <sha>:<path>` and `git blame -s e0d90019`.

**PR 735**: one commit, `654b2201` (branch `cursor/rick-michael-income-coloring-book-pipeline-55465c-c0ac`).

- `src/lib/rick-coloring-books/contracts.ts` lines 120–128: the first default book has `theme: "jungle_friends"`, the subtitle "Cute animals for ages 4-8" (line 124), and `artStyles: ["animal", "landscape"]`. The theme is a free string. No list of jungle subjects exists anywhere.
- `src/lib/rick-coloring-books/line-art.ts` line 4 imports `DOT_SHAPES` from the activity-book dot-to-dot module. Line 54 picks a random one for every "animal" page. Those shapes are heart, star, house, fish, tree, sailboat, rocket and crown (`src/lib/rick-activity-books/dot-to-dot.ts` lines 60–99 on main; the same list is in `RickVault/07 Knowledge/Skills/income-activity-book-pipeline.md` line 38).
- `line-art.ts` lines 67–70 draw six spokes with `stroke="#bbb"`. Line 71 draws the line at `y1="680"` across the page.
- `src/lib/rick-coloring-books/coloring-pages.ts` line 45 prints "Color the animal with your favorite colors." on every page of style `animal`. Line 69 builds the seed as `${draftId}:${style}:${i}`, which is unique per page.
- `line-art.ts` line 81 sets `variety: [shape.name, seed]`, and line 165 sets `variety: [\`landscape:${seed}\`]`. `src/lib/rick-coloring-books/quality.ts` lines 14–33 hold `bookVarietyProblems`. Line 26 joins `variety` into the key, so the key always contains the unique seed and never repeats. Line 28 also tries to exempt landscapes (it compares `variety[0]` with `"landscape"`, but line 165 makes it `landscape:<seed>`, so the exemption never matches either).
- `quality.ts` lines 35–39 and 102–109 call `buyerBarCheck` with `coloring_book_kids`, a type the same commit added to its own copy of `bars.ts` (lines 135–148 of `git show 654b2201:src/lib/rick-product-quality/bars.ts`). That bar checks only the page count, the cover and the file gate. It has no theme line and no age line.

**PR 741**: head `e0d90019` (branch `...-3996`). For each cite I name the commit that wrote those lines.

- `src/lib/rick-coloring-books/animals-line-art.ts` lines 29–42, `JUNGLE_ANIMALS` (commit `59fa9a01`), include `"bear"` (37), `"rabbit"` (38) and `"penguin"` (41). Lines 44–57, `OCEAN_ANIMALS` (`59fa9a01`), include `"frog"` (56).
- `src/lib/rick-coloring-books/quality.ts` lines 45–68, `themeMatchProblems` (`59fa9a01`, with lines 43 and 51–57 from `da8e8bf6`). Line 58 checks only that the variety string `startsWith("animal:")`. It never compares the animal to the book's theme. Line 43 allows two landscape pages in an animal book.
- `src/lib/rick-coloring-books/contracts.ts` lines 142–148 (`59fa9a01`): "Ocean Creatures Coloring Book", with the subtitle "Friendly sea animals for kids" at line 145. `src/lib/rick-coloring-books/cover.ts` lines 3–18 (`59fa9a01`) print the title, that subtitle and "DRAFT — not for KDP upload". The cover has no age range, and nothing checks for one.
- `src/lib/rick-coloring-books/line-art.ts`, lines 182–234 (`4d4e9c09`): `MIN_PRIMITIVES = 25` is at line 182. `estimateDrawingCoverage` (lines 190–234) pushes every x and y into one array, `nums` (line 191). Lines 226–229 take `minX`/`minY` and `maxX`/`maxY` from that same array. The page border `<rect x="36" y="36" width="540" height="720">` (`animals-line-art.ts` line 479, `59fa9a01`) adds 36 and 756, so both spans exceed the frame and coverage is 1.0 on any bordered page. I ran lines 182–234 with `node` on 2026-10-18. A border alone returned `1`, and so did the border plus three 5-pt circles. The same three circles with no border returned `0.043`.
- `animals-line-art.ts` lines 110–121, `jungleLeaves` (`4d4e9c09`), have 9 shapes. Lines 460–471, `extraSceneDetail` (`4d4e9c09`), have 10. With the border, that is 20 fixed shapes on every jungle page, before any animal is drawn.
- `line-art.ts` line 253 (`59fa9a01`): the "no debug spokes" regex looks for `#888|#999`. PR 735's spokes were `#bbb`.
- `src/lib/rick-income-draft-runner/roadmap-jobs.ts` lines 10–12 (`e0d90019`): `runIncomeRoadmapDraftJob` only forwards to `runIncomeDraftPipeline`. `roadmap-jobs.test.ts` lines 9–19 (`e0d90019`) and `src/lib/rick-coloring-books/pipeline.test.ts` lines 168–173 (`da8e8bf6`) read `.ts` files with `readFileSync` and assert on the source text.
- `git show e0d90019:src/lib/rick-product-quality/bars.ts` lines 214–227 (`59fa9a01`): PR 741's own `coloring_book_kids` bar. It checks pages, content pages and the cover. It has no theme line and no age line.

### 1.2 Why the existing rule did not stop it

1. **The rule did not exist when they ran.** The pack (`skills/coloring-book/SKILL.md` line 6 on theme, line 9 on age range; `RUBRIC.md` MUST 2 at line 5, MUST 6 at line 9) landed in `e3457e94` at 2026-10-17T18:38:35Z. PR 735 was created at 13:30Z and last updated at 13:44Z; PR 741 was created at 14:42Z and last updated at 14:50Z. Both are closed (`origin pr view 735` and `741`, read 2026-10-18).
2. **The rule is words, not code.** On main (`0402d70b`), `ProductType` in `src/lib/rick-product-quality/bars.ts` lines 11–19 has no coloring type. `BARS` (line 112) has no coloring entry. Nothing on main reads a page subject or a cover's text. Each worker wrote its own bar (above) and could leave the promise out.
3. **Even when packs reach a prompt, they are only text.** Packs ship OFF (`src/lib/rick-skill-packs/packs.ts` line 4). A rubric in a prompt cannot refuse a file.
4. **The sibling kids book has the same hole.** `skills/activity-book/examples/gold/README.md` line 19: "the kids cover has no age range. FAIL." `BARS.activity_book_kids` (`bars.ts` lines 128–141) has no age line either.

## 2. THE SMALLEST CHANGE

**One rule:** `BARS.coloring_book_kids` in `bars.ts`. Its `hard` function is `[...common(f), ...coloringPromiseGaps(f), kdp_min_pages, cover]`. `coloringPromiseGaps` is the one new function. It lives in `bars.ts` next to `common` (lines 106–110) and returns these hard gaps:

- `theme_unknown`: `f.coloringThemeId` is missing, or it is not a key of `COLORING_THEME_SUBJECTS`. That constant is new in `bars.ts`, beside `COMPARABLES` (line 75). It starts with `jungle_friends` and `ocean_creatures`. The lists are a judgement for Michael to review in the build PR. No source decides them. The jungle list must not contain penguin, bear or rabbit, and the ocean list must not contain frog (the PR 741 lists above).
- `subjects_missing`: `f.pageSubjects` is missing or empty, or `f.unnamedContentPages` is not empty. `unnamedContentPages` is every interior PDF page whose substance clears `CONTENT_PAGE_SUBSTANCE` (`inspect-product.ts` line 23, used at line 110) but has no subject entry for its page number and is not in the manifest's `frontMatterPages`. If the book does not name what is on each drawn page, it fails.
- `page_off_theme`: any `pageSubjects[i].subject` that is not on the theme list. The detail names the page number and the subject.
- `cover_age_range`: no cover text matches `/\bages?\s*\d{1,2}\s*(?:-|–|to)\s*\d{1,2}\b/i`. The test runs on the cover PDF's strings after octal escapes are decoded and the strings are joined with spaces.

**Two facts read from real files**, in `src/lib/rick-product-quality/inspect-product.ts`:

- `coverText: string[]`: the `(…) Tj` strings of the PDF whose name matches `/cover/i` (`isCoverFile`, line 98; the PDF text is already read as latin1 at line 96). Decode `\ooo` octal escapes first. `pdfString` writes the en dash as byte 0x96 (`src/lib/rick-pdf-render/svg-to-pdf.ts` line 49, escaped at line 68), so PR 741's "ages 4–8" is stored as `\226`.
- `pageSubjects`, `coloringThemeId` and `unnamedContentPages`: read from `manifest.json` in the product folder (`themeId`, `frontMatterPages`, `pages[].pageNumber` and `pages[].subject`), and checked against the per-page reports `inspectPdf` already returns (line 95). `inspectProductDir` loads bytes only for `.pdf` files today (line 66). The build loads `manifest.json` as well. `ProductFacts` (`bars.ts` lines 21–50) gains the four optional fields.

**Where the real flow calls it:**

- Every draft pipeline calls `buyerBarCheck` (`src/lib/rick-product-quality/pipeline-check.ts` lines 11–19), which calls `evaluateBar` (`bars.ts` lines 223–225), which calls `BARS[f.type].hard(f)`. The kids activity book does this at `src/lib/rick-activity-books/quality.ts` line 115, and the owned-audience audit runs that pipeline at `src/lib/rick-income-owned-audience/audit.ts` line 82.
- The Supervisor buyer review opens a folder through `resolveProductFacts` (`src/lib/rick-supervisor-buyer-review/rubric.ts` lines 148–162) and applies `evaluateBar` at line 180. `runDeterministicBuyerReview` (`evaluate.ts` lines 15–18) is how its tests drive it.
- No coloring pipeline is on main (`src/lib/rick-coloring-books/` does not exist). So today the rule runs in the real flow only through the Supervisor buyer review. The next coloring pipeline build (roadmap item `michael-income-coloring-book-pipeline-55465c`) must call `buyerBarCheck(files, "coloring_book_kids", …)` and add an `attempt("coloring_book", …)` line to `audit.ts` (lines 80–94). That is its own task. This change gives it a bar it cannot weaken in its own PR without the diff showing it.

**Must never break (loop-fix invariants, `skills/loop-fix/SKILL.md` lines 14–20):**

- **Fail closed.** A missing manifest, theme, cover or subject list is a hard gap. It is never a pass.
- **No other bar changes.** The `activity_book_*`, `kids_printable_pack`, `etsy_*` and `tpt_resource_pack` facts and gaps stay byte-for-byte the same. The new facts are read only when `type === "coloring_book_kids"`. `pipeline-check.test.ts`, `bars.test.ts` and `src/lib/rick-supervisor-buyer-review/real-files.test.ts` pass unchanged.
- **The audit stays green.** `auditIncomeProductCtas` (`audit.ts` lines 68–101) still passes, because no producer there is a coloring book yet.
- **Read-only.** The inspection writes nothing, publishes nothing and makes no network call.
- **No protected or loop file changes.** No edit to `scripts/rick-loop-doctor.mts`, `src/lib/rick-loop-doctor/`, `src/lib/rick-discord-human-gate/`, `src/lib/rick-development-supervisor/` or `worker-launch-prompt.ts`. Packs stay OFF. `skills/index.json` line 97 stays `"draft"`.

## 3. THE TESTS TO WRITE

Each test builds its book in a folder from `os.tmpdir()`, inside `scripts/with-test-tmp.mjs`. It renders the real SVG pages with the shared renderer `svgPagesToPdf` (`src/lib/rick-pdf-render/svg-to-pdf.ts` line 331, the same call `src/lib/rick-activity-books/pdf.ts` line 10 uses), not the `makePdf` helper. It writes `interior.pdf`, `cover.pdf` and `manifest.json`, hashes every file before the check, and confirms after the check that the hashes are the same and no new file exists. The assertion sits in the test body, not inside an `if`.

1. **Off-theme subject (PR 741's list).** Drive `buyerBarCheck` on files read back from the temp folder, type `coloring_book_kids`. The manifest is `themeId: "jungle_friends"` with 35 subjects, and page 12 is `"penguin"`. The cover says "Ages 4 to 8". It must return `pass: false`, and the detail must contain `[page_off_theme]`, `12` and `penguin`.
2. **Off-theme subject (PR 735's shapes).** Same as test 1, but pages 3, 4 and 5 are `"rocket"`, `"house"` and `"sailboat"`. All three page numbers must appear in the detail.
3. **No age range on the cover (PR 741's ocean book).** The cover SVG's text is exactly "Ocean Creatures Coloring Book" and "Friendly sea animals for kids" (`contracts.ts` lines 144–145 at `e0d90019`). Every subject is on the ocean list. `buyerBarCheck` must fail with `[cover_age_range]`.
4. **Fail closed on missing facts.** Three folders: one with no `manifest.json`, one with `themeId: "space_explorers"` (not on the list), and one whose manifest names subjects for pages 3–12 of a book with 35 drawn pages from page 3 on (front matter pages 1–2 listed). Each must fail, with `[subjects_missing]`, `[theme_unknown]` and `[subjects_missing]` respectively. The third detail must name page 13.
5. **The good book passes.** All 35 subjects are on the jungle list. The cover text "Jungle Friends" and "Ages 4–8" is rendered with an en dash, so the PDF holds `\226`. Every coloring page draws enough to clear `CONTENT_PAGE_SUBSTANCE` (12, `src/lib/rick-product-quality/inspect-product.ts` line 23), and no page falls under `MIN_PAGE_SUBSTANCE` (6, `src/lib/rick-pdf-render/inspect-pdf.ts` line 27). `buyerBarCheck` must pass. A second cover splits the text into the two lines "Cute animals for ages" and "4-8", and it must also pass. This test is what stops the rule from simply refusing everything.
6. **The Supervisor path on main today.** Call `runDeterministicBuyerReview` with `productDir` set to test 1's folder and `productType: "coloring_book_kids"`. `requiredFixes.join(" ")` must match `/page_off_theme/`. With test 5's folder, the `buyer_bar` check must pass.
7. **Other types are untouched.** Run `inspectProductDir` on a folder that holds a `manifest.json` with subjects plus an activity-book PDF, with type `activity_book_kids`. Its `facts` must not contain `pageSubjects` or `coverText`, and `evaluateBar` must return the same gaps as on main.

## 4. THE BREAK TEST

In a scratch copy (a `git worktree`, never the doctor's tree):

1. In `coloringPromiseGaps`, make the off-theme filter return `[]`. Tests 1 and 2 must fail. If either passes, the assertion is not on the real gap.
2. Restore that. Remove `...coloringPromiseGaps(f)` from `BARS.coloring_book_kids.hard`. Tests 1, 2, 3, 4 and 6 must fail.
3. Restore that. In `inspect-product.ts`, remove the octal-escape decode. Test 5 (en dash cover) must fail.
4. Restore that. Change `inspectProductDir` back to loading bytes only for `.pdf` (line 66 as on main). Tests 1 and 6 must fail with `[subjects_missing]` instead of `[page_off_theme]`. The detail assertion is what catches this.

Record which test failed for each break in the build PR.

## 5. HOW TO PROVE IT

Nothing in this plan has run in the scheduled tree, because the rule does not exist yet. Proof comes after the build lands on main, from the scheduled snapshot `/tmp/rick-loop-scheduled` (`skills/loop-fix/SKILL.md` line 7), with a bare PATH and no profile (line 28):

```
env -i PATH=/usr/bin:/bin HOME="$HOME" bash -c 'cd /tmp/rick-loop-scheduled && node scripts/with-test-tmp.mjs -- node node_modules/tsx/dist/cli.mjs --test src/lib/rick-product-quality/*.test.ts src/lib/rick-supervisor-buyer-review/real-files.test.ts src/lib/rick-supervisor-buyer-review/evaluate.test.ts'
```

If `node` is not on `/usr/bin:/bin`, that is the finding (L-044). Record it and do not switch to an interactive shell.

Smokes, from the same tree with the same bare PATH:

- `npm run smoke:product-buyer-bars` (`package.json` line 437) must pass.
- `npm run smoke:income-activity-book-pipeline` (line 418) must still pass, which shows the shared bar change did not break the kids book.
- `npm run smoke:income-owned-audience` (line 426) must still pass. It runs `auditIncomeProductCtas`.

Drills: `npx tsx scripts/rick-reliability-drills.mts --all` is required only when a loop file changes (`skills/loop-fix/SKILL.md` line 27). This change touches none, so a drill pass is not proof of this rule. No new npm script is needed, and no install-list edit, because no loop file imports `bars.ts`.

## 6. RISKS

- **The theme list is the weak point.** The check is only as strict as `COLORING_THEME_SUBJECTS`. A later PR can add "penguin" to the jungle list. Keep the list in `bars.ts`, where the diff shows it, and let Michael review it. Whether "owl" or "turtle" counts as jungle is a judgement no source in this repo settles.
- **The manifest can lie.** The check reads the subject the pipeline names. It does not recognise the drawing. RUBRIC MUST 2 (line 5) also asks for "a look at the pages", which stays the Inspector's job. A later step could match the manifest against a `data-subject` mark in each page SVG. It is left out to keep this change to one rule.
- **The regex can miss real age formats.** "Ages 4+", "4–8 years" and "Preschool" fail the regex. That is deliberate: the pack's own example is "ages 4 to 8" (SKILL.md line 5). If Michael wants "4+" accepted, it is a one-line change to the regex.
- **Line wrapping can split the text.** `wrapLines` splits a subtitle across `Tj` strings. Joining the strings with spaces handles this, and test 5's split cover proves it.
- **The kids activity book still has no age check.** Adding `cover_age_range` to `activity_book_kids` would fail `runActivityBookPipeline` today (gold README line 19) and turn the owned-audience audit red. It is out of scope and should be its own task.
- **Blank backing pages fail the existing gate.** A single-sided book with blank backs fails the file gate before this rule runs (see the profit worksheet). That is correct under RUBRIC MUST 3, but the next pipeline has to plan for it.
- **Nothing calls the rule until the pipeline exists.** Until a coloring pipeline calls `buyerBarCheck`, the only real caller is the Supervisor buyer review. The pipeline task must show its own call site and a test that fails when that call is removed (SKILL.md line 11).
- **Not available here.** The session notes, `ROADMAP.md`, `REVIEW.md`, `STATUS.txt` and `PROGRESS.txt` are not mounted in this environment (`/mnt/c/Users/falle` does not exist). I did not read the doctor's live log.

## 7. Market and profit evidence (what could and could not be read)

**Could not read (MUST 7).** These were tried on 2026-10-18 from this worker:

- `https://kdp.amazon.com/en_US/help/topic/G201834340` (printing cost) and `.../G201834180` (trim and margins): the fetch tool said "Domain kdp.amazon.com is not in the network allowlist". `curl` got no connection (status 000).
- `https://www.etsy.com/legal/fees/` and `https://www.amazon.com/`: `curl` status 000.
- A web search for KDP printing cost returned no KDP page.
- A web search for jungle coloring books returned one bookshop excerpt (below). Opening that page directly returned HTTP 500.

I did not fill any of these gaps from a snippet presented as fact.

**Third-party evidence I can point to (each with where it was read):**

| # | Evidence | Where | Data date | Label |
|---|---|---|---|---|
| E1 | "Spooky coloring-book bundle 850+ pages", shop Artship7, 74 weekly / 249 total sales, implied price about $1.62 | `RickVault/07 Knowledge/Skills/etsy-digital.md` line 200; source [S14] at line 416 is EtsyHunt, `https://ehunt.ai/category-research/etsy-digital` | 2026-10-01 | THIRD-PARTY ESTIMATE, single source |
| E2 | "+60 Mazes For Kids Ages 4-8", $6.99, 88 pages (Walmart). "Mazes For Kids Ages 4-8 ... (Activity Nest)", $7.62 | `src/lib/rick-product-quality/bars.ts` lines 79 and 81 | 2026-10-15 (`AS_OF`, line 73) | search-result summary (`bars.ts` lines 6–9); a kids activity book, not a coloring book |
| E3 | "Toddler Number Worksheets" (counting, tracing, coloring), $1.92, Etsy listing 1811363178 | `bars.ts` line 84 | 2026-10-15 | search-result summary |
| E4 | "Mindful Moments With Miffy A Cosy Colouring Book ... All 20 illustrations are printed on single-sided pages", $12.99 (currency not shown) | web-search excerpt of `https://d1nmq8yw1yjo7e.cloudfront.net/childrens-books/childrens-non-fiction/activity/` (Boffins Books page); direct fetch HTTP 500 | read 2026-10-18 | excerpt only, single source, branded, so not a price anchor |
| E5 | Etsy fees: listing $0.20; transaction 6.5%; processing 3% + $0.25 (US) | `etsy-digital.md` lines 38–40, sources S1–S4, marked CONFIRMED | checked 2026-10-14 | official page seen as excerpt only (line 27) |

What E1–E4 support, and what they do not:

- Kids activity comparables put the age range in the title ("Ages 4-8", E2). That supports making the age range a hard cover check. It is not a sales ranking.
- Single-sided pages are a visible selling point (E4). One excerpt is not a rule, so this plan does not make single-sided pages a hard check.
- E1 is the only coloring-specific Etsy number, and it is about $1.62 per sale for a seasonal 850-page bundle. `etsy-digital.md` line 141 ranks single-theme coloring PDFs 12th and calls them "Volume game unless there is a brand". That ranking is an admitted heuristic (PR 605), so it is not used to choose here.
- The coloring comparables inside `654b2201:bars.ts` lines 85–88 ("Cute Animals Coloring Book for Kids Ages 4-8", $6.99, and others) have no URL and never landed. They are UNSOURCED and are not used.
- Older RickVault notes do not hold any KDP royalty, print cost or price. `amazon-kdp.md` (145 lines) line 128 lists "Real royalty per unit for our trim/size choice" as an open question. Its lines 18–19 have `next_review_due: 2026-01-13`, which is before `last_verified: 2026-10-15`. That is a known defect, left for that note's own edit. `income-kids-printables.md` (51 lines) has no price or theme rule; line 47 is its quality gate. `income-activity-book-pipeline.md` (42 lines) line 38 is the dot-to-dot shape list.

### Profit worksheet (option the next build would draft: KDP paperback, kids, 8.5 x 11 in, 35 single-sided coloring pages)

Page count: 2 front pages + 35 coloring pages + 35 backs = 72 interior pages. Single-sided is a design choice (E4), not a sourced rule. The backs cannot be blank: `inspectPdf` flags a page under 6 shapes and strings as label-only (`inspect-pdf.ts` line 27), `inspectProductFiles` then fails the file gate (`inspect-product.ts` lines 103–106), and RUBRIC MUST 3 (line 6) forbids blank pages. The build either prints both sides or puts a real back on each page, such as a colour-test grid. Michael decides which. With the ESTIMATE below, print cost is the same flat figure anywhere from 24 to 108 pages, so the table holds for 37 or 72 pages.

**Formula:** profit per sale = royalty rate × list price − print cost. Both inputs belong to KDP and were **not read** on 2026-10-18.

**One print-cost figure, ESTIMATE:** **$2.84** for black-and-white, large trim (wider than 6.12 in), 24–108 pages, US marketplace. Method: this is the worker's recollection of KDP help page G201834340, not a fetch. **Royalty rates, ESTIMATE**, from the same kind of recollection of G201834330: 50% below $9.99 and 60% at $9.99 or more.

| List price | Royalty rate (ESTIMATE) | Print cost (ESTIMATE) | Profit per sale (ESTIMATE) |
|---|---|---|---|
| $7.99 | 50% → $3.995 | $2.84 | $1.16 |
| $8.99 | 50% → $4.495 | $2.84 | $1.66 |
| $9.99 | 60% → $5.994 | $2.84 | $3.15 |

All three rows use the same print cost. Nothing in this table is a fact. The build must replace both inputs from KDP's own calculator, with its URL and date (SKILL.md line 10, RUBRIC A 12 at line 15), before any price is chosen. If KDP's real print cost for 72 pages at this trim is above about $4.00, the $7.99 row loses money ($3.995 − $4.00). So the first number to read is the print cost.

**Etsy PDF, for comparison only:** fees from E5. At a $5 price, the seller keeps $4.28, or $4.08 after the sale renewal (`etsy-digital.md` line 52; line 47 says the table was computed by Claude Code from the confirmed rates on 2026-10-14). The only coloring comparable (E1) sold at about $1.62. At $3, the seller keeps $2.46 (line 51). No Etsy price is recommended. A $5 single-theme coloring PDF has no comparable behind it, so it is UNSOURCED.

### First steps, thresholds and kill rules

1. **First,** Claude Code writes test 1, watches it fail on main (the type does not exist), then adds the rule. Threshold: tests 1–6 pass, all four break tests fail, and the activity-book and owned-audience smokes stay green. Each number comes from section 3. Nothing here is a score.
2. **Before any price:** Michael (or Rick through Michael's browser session) reads G201834340 and KDP's royalty calculator for 72 pages at 8.5 x 11, with the date. Kill rule: if the profit at $7.99 is below $1.00, the 35-page book does not go to a gate at that price. The reason is that a sub-dollar margin leaves nothing for the 3-titles-a-day cap and returns (`amazon-kdp.md` line 31, single source). The $1.00 figure is a judgement, and it should be replaced with Michael's floor when he sets one.
3. **No niche is chosen** until two fetched pages from two different sites support the demand (`research-method.md` line 18). E1–E4 do not meet that bar.

## Spot-check (read 2026-10-18, with `wc -l`, `Read` with offset and `git show`)

1. `skills/index.json` has `"coloring-book": {` at line 84 and `"status": "draft",` at line 97.
2. `git show 654b2201:src/lib/rick-coloring-books/quality.ts` lines 26 and 28: `const key = (p.variety ?? []).join("|");` and `if (seenVariety.has(key) && p.variety?.[0] !== "landscape") {`.
3. `git show e0d90019:src/lib/rick-coloring-books/animals-line-art.ts` line 41 is `"penguin",`, inside `JUNGLE_ANIMALS` (lines 29–42), and `git blame` names `59fa9a01`.
4. `src/lib/rick-product-quality/bars.ts` on main has 229 lines. `grep coloring` finds nothing in it.
5. `RickVault/07 Knowledge/Skills/etsy-digital.md` (436 lines) line 200 holds the Artship7 row with "~$1.62". Line 416 holds the EtsyHunt URL.

## Update log

| Date | Who | What changed | Why |
|---|---|---|---|
| 2026-10-18 | Cursor worker (plan-skill-pack-coloring-book, rt_c5fc5916082f) | Rewrote the plan after the Inspector's D. Every cite was re-opened at its line or commit. bars.ts on main has no coloring bar. The PR 741 cites name commits `59fa9a01`, `4d4e9c09`, `da8e8bf6` and `e0d90019`. KDP figures are now one ESTIMATE. The Highlights, Scholastic, Twinkl and TpT prices and the Etsy $4.50 are dropped as unsourced. | Inspector FAIL, grade D: cites did not hold up |
