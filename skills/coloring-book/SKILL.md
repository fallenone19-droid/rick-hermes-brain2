# Skill: coloring-book
Item type `coloring-book` (pipeline `michael-income-coloring-book-pipeline-*`). Output per book: an interior PDF of line-art pages, a cover, manifest, quality check, trademark check, AI disclosure. Draft only.

## Steps that produce an A
1. **Write the book's promise first:** theme, audience and age range (for example "Jungle Friends, ages 4 to 8"), page count, trim size. Everything below is checked against this sentence.
2. **Every page matches the theme.** A jungle animals book contains jungle animals, not rockets, houses, stars or sailboats. Name the subject of each page in the manifest and check it against the theme list.
3. **Real line art, not placeholder art:** closed outlines a child can colour inside, thick even lines, enough white space, no debug marks (grey spokes, lines through the shape). Opened and viewed, not judged from code.
4. **Variety is real:** different subjects and compositions; a scene that only moves a few grass tufts is a duplicate. The variety check must be able to FAIL on real output (do not key it on a seed that is unique per page).
5. **Age range on the cover and difficulty that fits it** (detail level and line thickness for ages 4 to 8 versus adults).
6. **KDP format right for the page count:** trim size, gutter and outside margins and bleed from KDP's CURRENT guide (cite URL and date); print cost from KDP's calculator; profit per sale shown.
7. **Wire it into the real loop:** a function that no loop, doctor or worker file calls is not delivered (L-040). The PR shows the real call site and a test that fails if it is removed.
8. Run the quality gate; prove it FAILS the known-bad book (mismatched subjects, near-duplicate pages).

## Always (every pack)
- **No pack, no job**: this pack exists, so the job may run; the worker never invents its own bar.
- **Buyer and profit thinking:** would a stranger pay this price for this, and does Michael make money on a sale (price, platform fee, cost to make, profit per sale)? A product that loses money at a sensible price is a miss.
- **Open the real output** (PDF pages, the page in a browser, the file) and read at least 3 pieces of it; verify content from the artifact, not from the generator's own output.
- **Break test:** break one rule on purpose in a scratch copy and confirm a test fails; a gate must FAIL the known-bad sample.
- **Nothing publishes, uploads, sends, spends or logs in** (draft only; RED gate for anything else). Real people's data stays in a gitignored private folder with codenames in git.
- **PR text says only what the diff shows**, with a files table under its own `##` heading; known limits stated.

Rubric: `RUBRIC.md`. Examples: `examples/gold/`, `examples/bad/`.
