# Skill: kids-printable-pack
Item type `kids-printable-pack` (kids printables pipeline). Output: a pack PDF of real worksheets in A4 and US Letter, a cover, answer keys where relevant, listing text draft. Draft only.

## Steps that produce an A
1. **State the pack:** topic, age range, skill (counting, letter tracing, matching), number of pages (kids packs at least 12 real pages), both paper sizes.
2. **Every page is a real worksheet** a child can do: something to count, trace, match or colour; not a label, not two empty circles, not a fixed picture with the numbers changed.
3. **The task is doable as drawn** (a number line that runs 0 to 1 when the question says 0 to 1; shapes inside the page border; nothing overflowing).
4. **Answer key** for every worksheet that has one right answer; the key solves exactly that page.
5. **A4 and Letter pair** produced and checked; both open and read.
6. **Variety:** pages differ in layout and content, not one problem cycling three layouts with two thirds of the page blank.
7. **Listing text has no placeholders** (no example.invalid URLs, no "[fill in]"); price from a comparison with real top sellers or labelled provisional.
8. Quality gate reads the pages and FAILS the known-bad 6-page label pack.

## Always (every pack)
- **No pack, no job**: this pack exists, so the job may run; the worker never invents its own bar.
- **Buyer and profit thinking:** would a stranger pay this price for this, and does Michael make money on a sale (price, platform fee, cost to make, profit per sale)? A product that loses money at a sensible price is a miss.
- **Open the real output** (PDF pages, the page in a browser, the file) and read at least 3 pieces of it; verify content from the artifact, not from the generator's own output.
- **Break test:** break one rule on purpose in a scratch copy and confirm a test fails; a gate must FAIL the known-bad sample.
- **Nothing publishes, uploads, sends, spends or logs in** (draft only; RED gate for anything else). Real people's data stays in a gitignored private folder with codenames in git.
- **PR text says only what the diff shows**, with a files table under its own `##` heading; known limits stated.

Rubric: `RUBRIC.md`. Examples: `examples/gold/`, `examples/bad/`.
