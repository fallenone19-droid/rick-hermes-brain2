# Skill: KDP activity / puzzle book (draft)

Item type: `activity-book`. Output: for each book an `interior.pdf`, a `cover.pdf`, a manifest, a quality-check, a trademark check and the KDP AI disclosure. It is a DRAFT: nothing is published, uploaded or listed (those need a RED gate from Michael).

Related notes (single source of truth for how the pipeline works and its walls; this pack adds the quality bar and the examples, it does not replace them): `RickVault/07 Knowledge/Skills/income-activity-book-pipeline.md`, `amazon-kdp.md`.

Code that already exists (use it, do not rebuild it): `src/lib/rick-activity-books/` (pipeline, puzzles, quality gate), run with `npx tsx scripts/rick-income-activity-book-pipeline-smoke.ts`. Puzzles are pure code (no AI cost per book).

## Steps that produce an A
1. **Read the task and write the bar down first.** List what it names (book kinds, page counts, puzzle kinds, formats). The page bar is the BUYER's, not the code's: KDP interior at least 24 pages; a book sold as "100 puzzles" has 100 different puzzles.
2. **Build with the shipped pipeline.** Do not hand-draw pages. If a puzzle kind is missing, add a generator and its verifier together.
3. **Verify every puzzle in code, from the real artifact** (the page that goes in the PDF), never from the generator's own output: maze has exactly one route from START to FINISH; sudoku has exactly one solution; every crossword run of letters is a clued word and the grid interlocks; every word-search word is found by a separate scan; a dot-to-dot outline does not cross itself.
4. **Answer key = the same puzzle solved** (same seed), packed 4 to 6 answers per page (KDP charges per page), placed after the puzzles.
4b. **Get the KDP format right for the page count:** pick the trim size, then take the gutter and outside margins and the bleed rule from KDP's CURRENT guide for that page count and write the URL, date and numbers in the PR. Do the royalty math from KDP's own calculator (print cost = fixed + pages x per-page) and show profit per sale.
4c. **Kids books:** put the age range on the cover and keep difficulty inside it. **Word searches:** kids about 8 to 12 words, adults about 15 to 25.
4d. **Choose the niche and title from the research note** (cite its sources), not from the generator's theme list.
5. **Variety is part of the product.** Distinct word lists, distinct clues, distinct pictures. Counting the hash of a whole page is not variety (a new letter grid on the same word list is the same puzzle to a buyer).
6. **Open the PDF.** Read at least 3 interior pages as images (a maze, a word search, an answer page) and the cover. Look for: overlapping text, a puzzle that cuts off the page, an unreadable font size, START and FINISH marked.
7. **Run the gate and the break test.** Run the pipeline's quality gate and the tests. Then break one rule on purpose in a scratch copy (make the label-only check `return true`; swap a puzzle for a label) and confirm a test FAILS. If nothing fails, the tests cannot fail: fix the tests before you ship.
8. **Safety stays OFF.** `livePublish`, `liveUpload`, `retailerWrites` stay DISABLED. Title and subtitle pass the trademark check; the disclosure JSON is present. Prices or sales claims need a source or are labelled provisional.
9. **PR text says only what the diff shows.** Files table under its own `##` heading. State known limits plainly (for example "cover is procedural, not artwork").

## Do not
- Ship a PDF whose pages are labels ("maze p1") or a book under 24 pages (592, F).
- Pad the count with repeated word lists or clues (695, C).
- Let a quality gate that cannot fail stand in for looking at the pages (592, 593).
- Edit the doctor, poll or sync scripts, or protected handoff files (598).

Rubric: `RUBRIC.md` (the Inspector scores every line). Examples: `examples/gold/` and `examples/bad/`.
