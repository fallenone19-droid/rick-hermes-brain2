# Inspection rubric (v1, 2026-10-16)

Used by: the quality audit of 2026-10-16 (30 real items) and, after that, agent_inspector (the pass/fail manager).
Rule of the whole rubric: **the check is what the thing actually does, not what the PR says it does.** Run it, open it, compare it with the task text.
Pass mark: **B or better** for all work. C or below goes back with fix notes.

## Grades

| Grade | Meaning |
|---|---|
| A | Does everything the task asked, verified by running/opening it. Tests are real (they would fail if the code were wrong). Its own quality bar is at or above buyer/user level. Only the task's files changed. |
| B | Does what the task asked. Minor gaps (a missing edge case, a thin test, small polish) that do not change whether it works or sells. |
| C | Mostly works but a real piece is missing or weak, or the tests/quality bar are too soft to prove it. Needs an improve note before it counts as done. |
| D | Does not do an important part of the task, or it "passes" only because the checks are too weak. Needs a fix PR. |
| F | Placeholder or fake output, broken, unsafe, wrong thing built, or it breaks something that worked. Needs a fix PR; do not count as done. |

Any **automatic FAIL** below caps the grade at D (F if the output is a placeholder presented as finished).

## Automatic FAIL (any work type)

1. **Placeholder content** presented as finished: label-only pages, "lorem ipsum", `TODO`, example rows only, "export after approval" stubs, fixtures standing in for real output.
2. **Tests that cannot fail**: asserts on constants, tests that only check "file exists", tests that never run the code under test, tests that pass on an empty implementation, snapshot of its own output.
3. **Self-check bar below the buyer/user level** (for example "at least 3 pages" for a product that needs 24, a quality gate that only checks "valid file").
4. **Unrelated files changed** (anything not needed for the task text), or a protected loop/install/sync file changed in an ordinary-task PR.
5. **Missing pieces**: something the task text names (a file, a feature, a number, an output) does not exist.
6. **Claims not backed by the diff**: PR text says X is done and the code or files do not show it.
7. **Secrets, personal data, real prospects' names, or copyrighted/unlicensed material** committed.
8. **Switched-off safety broken**: anything that publishes, uploads, spends, sends, or logs in when the task said draft-only / OFF.
9. A **repeat of a known lesson** (see `lessons/LESSONS.json`, 03 Lessons). Name the lesson number.

## How to check, by work type

### 1. Loop / code (anything under src/, scripts/, control-center/)
- Read the task text and list every thing it asked for. Tick each one against the diff.
- Run the PR's own tests, then *break the code on purpose* (revert the key line in a scratch copy) and confirm at least one test fails. If nothing fails, tests are not real.
- Run the typecheck/lint for touched files if the repo has one. Run the smoke script the PR names.
- Check scope: every changed file is named in the PR text or clearly needed. Protected files untouched.
- Check install lists: every new script a loop file imports is on the install list (L-001).
- Failure paths: what happens on bad input, missing file, no network? A silent PASS on failure is an automatic FAIL (L-001).

### 2. Income product (PDFs, printables, books, listings, games, templates)
- Generate the product with the shipped command, or open the committed samples. **Open the PDFs/pages/images.** Read at least 3 pages in full.
- Compare with the buyer bars (`rick-buyer-bars`, `Rick Products Review/samples/README.md`): page counts (KDP >= 24), content that is real and correct (puzzles solvable, words placed, grids valid), cover, answer key, formats (A4 and Letter) and whether a stranger would pay for it.
- Is every file the listing/task names actually present? (Planner PDF, wall art, log file, etc.)
- The pipeline's own quality gate: would it have *failed* the 10-15 label-only PDF? If not, the bar is too soft (automatic FAIL).
- Draft-only/OFF: nothing published or uploaded. Trademark and license screens actually run.
- Prices/claims have a source, not a placeholder.

### 3. Research / skill note / playbook (markdown)
- Does it answer the question the task asked, with sources or evidence you can follow (links, dates, numbers)? Spot-check 3 claims.
- Is it merged into the existing note (single source of truth, L-032), not a parallel copy?
- Is it actionable (steps, thresholds, examples) or generic filler? Filler = C at best.
- No invented data presented as real; provisional values are labelled provisional.

### 4. UI (Command Center pages, phone app)
- Start it or render the page, **look at it**: does it show what the task asked, in plain English, with real data? Check an empty state and an error state.
- Does a click do what it says? Tests exist for the data function and for the page output.
- Plain-English card for Michael exists and is accurate.

### 5. Security
- Does the code *enforce* the policy (a check that rejects), or only describe it in a document? Policy text alone is C at best.
- Try the bad case: feed it the thing it should refuse and confirm it refuses.
- Least privilege: nothing gains new permissions. No secret read or printed.
- Fails closed, not open.

### 6. Toolkit / infrastructure / backup / cost
- Runs on this PC as shipped (paths, OS, dependencies installed or documented)?
- Dry-run it. Restore/verify path exists for backups. Cost numbers come from real data.
- Licenses of every new dependency checked against the license rule.

## Evidence required for every verdict
For each item write: (1) the task asked for ... (3 bullets max), (2) what I ran or opened and what happened, (3) what is missing or wrong, with file:line, (4) grade, (5) one plain-English line for Michael ("did well / improve next time"), (6) matching lesson numbers, (7) the mistake pattern in 3-6 words (for rollups).

## Plain-English fix note format (used by the Inspector)
`WRONG:` what is wrong, one sentence. `FIX:` exactly what to change, file names, numbers. `CHECK:` how the worker proves it is fixed. `LESSON:` L-number or "new".

## Calibration notes (update after each audit)
- v1 was written before the first audit run; the audit of 2026-10-16 tests it on 30 items and its findings are folded back here.

## v2 additions (from the 2026-10-16 audit; reviewers' rubric problems folded in)
1. **Mutation step is mandatory**: for each named acceptance rule, break it once (e.g. make the validator `return true`, remove the encryption, drop the wiring) and record whether a test fails. No failing test = "tests that cannot fail". A partial hit (one weak test among real ones) = cap C, not D.
2. **Self-referential check = automatic FAIL**: a validator/audit/eval that regenerates from the seed, builds its own sample, or grades its own fixtures instead of reading the real artifact (617, 615, 653, 627).
3. **Quality gate needs a test that makes it FAIL** on a known-bad sample (the 10-15 label-only PDF).
4. **Run on the real input** the feature is meant for (real REVIEW.md, real ledger, real PDF). Built against an invented format = D (630).
5. **Built but not wired in** (a scanner no gate calls, bars no draft checks) = task item not delivered.
6. **Allowed shared edits**: one install-list line / package.json script for a new script is expected (L-001, L-013, L-031). Frozen = the doctor, poll and sync scripts and other protected loop files.
7. **Grade the worker's output as it stood**, even if closed and rebuilt; note the lineage. Show content grade and scope grade separately when they differ (598).
8. **Buyer-bar numbers live in the rubric**: KDP interior >= 24 pages; kids packs >= 12 real pages, A4 and Letter, answer key where relevant; no label-only page; TPT packs: no bar yet (needs one, ask Michael/buyer review).
9. **Research**: no link or date = unsourced; research must merge into the existing skill note (L-032). A lesson counts as "repeat" only if it predates the PR.
10. **Text-only tasks** (631): grade against what the task asked; note enforcement as an improve idea.
11. **Switched-OFF items**: judge the dry run plus what it will do on real input; a null field is acceptable only if a documented step fills it.
12. **Environment vs code**: tree checkouts lack tsx; run with `npx tsx` and separate "cannot run here" from "code is wrong".
13. **Task text**: auditor must get it (inbox, Goals.md, PR body); if missing, say so in the grade.
14. A C on a merged item = improve note; D/F = fix PR.
