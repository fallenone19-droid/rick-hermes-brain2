# Skill: research-note
Item type `research-note` (market research, avenue playbooks, skill notes, niche research). Output: ONE markdown note merged into the existing skill note for that area (`RickVault/07 Knowledge/Skills/`), with sources Michael can follow. Never a parallel copy (L-032).

## Steps that produce an A
1. **Answer the question the task asked,** in the first paragraph, with the decision it supports.
2. **Every number and claim has a source:** a link and a retrieval date, or "Michael's screenshot, date". No source = write "UNSOURCED" and do not rank on it. Invented anecdotes are an automatic FAIL; spot-check three claims before you finish.
3. **Rankings use evidence,** not the worker's own scores; admit when a score is a heuristic and say what would replace it.
4. **Actionable:** first experiments, thresholds, kill rules with the reasoning behind each number, the exact next step.
5. **Merge, do not fork:** find the existing note, add to its sections, update its dates; `last_verified` and `next_review_due` must be consistent (review date AFTER the verified date).
6. **If the research tool cannot read a site** (Amazon and Etsy block bots), say so and use the allowed routes (official APIs, public data, Michael's screenshots); never fill the gap with a guess.
7. **Profit thinking:** for any money claim show price, fees, cost and profit per sale, each with a source or marked estimate.

## Always (every pack)
- **No pack, no job**: this pack exists, so the job may run; the worker never invents its own bar.
- **Buyer and profit thinking:** would a stranger pay this price for this, and does Michael make money on a sale (price, platform fee, cost to make, profit per sale)? A product that loses money at a sensible price is a miss.
- **Open the real output** (PDF pages, the page in a browser, the file) and read at least 3 pieces of it; verify content from the artifact, not from the generator's own output.
- **Break test:** break one rule on purpose in a scratch copy and confirm a test fails; a gate must FAIL the known-bad sample.
- **Nothing publishes, uploads, sends, spends or logs in** (draft only; RED gate for anything else). Real people's data stays in a gitignored private folder with codenames in git.
- **PR text says only what the diff shows**, with a files table under its own `##` heading; known limits stated.

Rubric: `RUBRIC.md`. Examples: `examples/gold/`, `examples/bad/`.
