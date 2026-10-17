# Gold example: activity book (best real output so far)

**Honest status: this is the best Rick has produced, but against the CURRENT rubric (with Michael's six additions) it is a C, not a B.** It was a solid B against the first rubric. It becomes the reference for a B when it passes lines 7, 22, 23 and 24 (adult word-search count), and for an A when it also passes the A lines (10, 11, 13, 21, 25, 26, 27).

Built 2026-10-17 by the shipped pipeline (`runActivityBookPipeline`, main at 24210df7) into a temp folder; three books. Pictures here are real pages from "Kids Puzzle Playground" (`maze-page.png`, `maze-answer-page.png`, `word-search-page.png`, `cover.png`).

## Facts, checked
| | Kids Puzzle Playground | Family Game Night Puzzles | Adult Puzzle Break |
|---|---|---|---|
| Interior pages | 122 | 122 | 202 |
| Puzzles | 60 (26 mazes, 26 word searches, 8 dot-to-dot) | 60 (13 each of 4 kinds + 8 dot-to-dot) | 100 (34 sudoku, 34 crosswords, 32 word searches) |
| Distinct word-search lists | 26 of 26 | 13 of 13 | 32 of 32 |
| Quality gate | PASS (interior valid, 122 >= 24 pages, no label-only page, matches manifest, trademark PASS) | PASS | PASS |
| Publish / upload | blocked, goes to a human gate | same | same |

## Re-scored against the lines Michael added (2026-10-17): this build is now BELOW the B bar
- Line 7 / 22 area: it makes one answer page per puzzle (60 answer pages for 60 puzzles); KDP prints per page, so answers must be packed 4 to 6 per page. FAIL.
- Line 22: pages are 8.5 x 11 with a 0.5 in border, plausible for the gutter at this page count, but nothing in the build or the PR checks it against KDP's current guide. NOT SHOWN.
- Line 23: the kids cover has no age range. FAIL.
- Line 24: the kids word searches have 8 words (inside the 8 to 12 bar: pass), but the adult book's word searches have 10 words (`WORDS_PER_PUZZLE.adults` in `word-pools.ts:43`), below the adult bar of about 15 to 25. FAIL for the adult book; family has 9 (no bar set between kids and adults: check it).
- Lines 25 and 26 (research-based niche, royalty math): not present.
So this is the best build so far but a C against the new rubric. The next build must fix 7, 22, 23 and 24 (adult word count) to be a B.

## Why it is good (copy this)
- The maze page: one route, START and FINISH marked with arrows, clean thick walls, an instruction line a child can read, page number.
- The word search: a real grid, a plain word list, the topic in the title ("Animals"), words different on every page.
- Answers are built from the same seed as their puzzle and the key is after the puzzles (but it uses one page per puzzle: a miss, see above).
- The count the cover promises ("60 puzzles + answer key") is true.

## What keeps it from an A (the next build must fix these)
1. Cover is procedural (dots and a band), no artwork; no spine or back cover, so it cannot be printed as a KDP paperback yet (rubric 13).
2. No difficulty progression or per-kind how-to detail (rubric 10).
3. Pages are plain black line work; a top-seller has more visual character (rubric 11).
4. No price or competitor evidence in the listing snippet (rubric 21).
