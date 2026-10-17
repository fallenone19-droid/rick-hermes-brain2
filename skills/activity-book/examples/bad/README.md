# Bad examples: activity book (Rick's real misses)

## 1. The label-only book (PR 592, grade F, 2026-10-15)
- Interior PDFs were 6, 6 and 10 pages; every page was only a text label ("maze p1", "maze p2 (answer)") in a box. The real puzzles existed only as separate SVG files. KDP needs at least 24 pages.
- The quality gate checked only that the file starts with `%PDF-`: replacing every page with an empty stream still passed 4 of 4 tests.
- Sudoku had 42 random cells removed with no unique-solution check; the crossword was the same three words every time (STAR/TREE/MOON) with no clues and an accidental "EMOON" row; maze solvability and word-search words were never verified; the PDF itself had a structural error (an object used as both a stream and the page tree).
- Cover: title text in a box.
- **Why it failed, in one line:** placeholder shipped as a product, behind a gate that could not fail. Lines 4, 5, 6, 14, 16.

## 2. The padded 100-puzzle book (PR 695, grade C, 2026-10-16)
- Reached its count by repeating content: 33 word searches used only 4 word lists (the Kitchen list on 9 pages) and the same crossword clue appeared in 8 of 33 crosswords.
- The "distinct pages" check hashed the whole page, so a new letter grid on the same words counted as new.
- **Why it failed:** the bar measured what the code makes, not what a buyer pays for. Line 8.

## 3. The 10-15 samples after the first PDF fix (2026-10-15 review)
- 26 pages, real PDFs, but: sudoku without grid lines, a crossword that did not interlock (STAR drawn over TREE as "TTAR"), a dot-to-dot that was only a ring of numbered dots, mazes with no start or finish, answer keys belonging to different puzzles.
- **Why it failed:** puzzle content never verified from the real page. Lines 6, 7.

Pattern across all three (L-038): the self-check bar was below the buyer's bar. Rule: open the pages, verify the puzzles in code from the page, make the gate fail on the known-bad sample.
