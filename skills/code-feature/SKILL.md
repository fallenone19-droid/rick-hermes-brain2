# Skill: code-feature
Item type `code-feature` (any ordinary coding job that is NOT Rick's own machinery: apps, SaaS slices, games, tools, scripts, evals, spend caps, graders). Core machinery work (loop-*, security) is `loop-fix` / `security-fix` and goes to Claude. This pack is Michael's main skill: coding, apps, software, games.

## Steps that produce an A
1. **Write the done-criterion first:** list every thing the task names (a file, a number, a behaviour, an output) and how each will be PROVEN. If the task text is vague, say what you assumed in the PR.
2. **Test from the real path first.** The test drives the real entry point (the real route, CLI, function the user calls, the real file format), with a bad input and a good input. A test that calls a helper, greps source text, injects around the thing under test, or asserts a constant cannot fail and counts for nothing.
3. **Build the smallest thing that passes, then wire it in.** A function that no real code calls is not delivered (L-040): name the call site and prove the test fails if the call is removed.
4. **Break test (mandatory):** in a scratch copy remove or neutralise the key line and confirm a test fails. Record which.
5. **Fail closed and say so:** missing file, bad input, no network, empty result: refuse or report failure. A silent default (zero, empty, PASS) is a defect.
6. **Run it for real:** run the app/game/tool on real input and look at the output (open the page, play the game level, run the CLI). For UI also check an empty state and a phone width.
7. **Cost and licence:** no new dependency unless MIT/Apache/BSD/ISC; no secret read or printed; nothing publishes, spends, sends or logs in.
8. **PR text claims only what the diff shows,** names every new file in a files table, states known limits and any smoke that already fails on main.
9. **Profit thinking for anything Michael may sell:** what would a customer pay, what does it cost to run, what is the margin.

## Always (every pack)
- **No pack, no job**: this pack exists, so the job may run; the worker never invents its own bar.
- **Buyer and profit thinking:** would a stranger pay this price for this, and does Michael make money on a sale (price, platform fee, cost to make, profit per sale)? A product that loses money at a sensible price is a miss.
- **Open the real output** (PDF pages, the page in a browser, the file) and read at least 3 pieces of it; verify content from the artifact, not from the generator's own output.
- **Break test:** break one rule on purpose in a scratch copy and confirm a test fails; a gate must FAIL the known-bad sample.
- **Nothing publishes, uploads, sends, spends or logs in** (draft only; RED gate for anything else). Real people's data stays in a gitignored private folder with codenames in git.
- **PR text says only what the diff shows**, with a files table under its own `##` heading; known limits stated.

Rubric: `RUBRIC.md`. Examples: `examples/gold/`, `examples/bad/`.
