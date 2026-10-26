# Local pre-check (run it before the Inspector)

Mechanical checks, no model. Run it in the checkout whose HEAD is your pull request, with your PR text saved to a file:

```bash
npm run precheck -- --pr-body /path/to/pr-body.md --item <roadmap item> [--lane claude-code|cursor|local] [--base origin/main]
```

**Nothing calls it for you yet.** Until the local worker runner (pilot step 3) exists, every worker, including Claude Code, runs it by hand before sending a pull request to the Inspector. Step 3 is meant to call `runPrecheck` itself before dispatching to the Inspector and to refuse the dispatch when the status is FAIL.

Exit 0 = PASS (read any WARN), 1 = FAIL (fix it first), 2 = it could not run. The cursor and local lanes must give `--pr-body`; without one the Files table, scope and claims checks print WARN (they did not run).

| Check | What it catches |
|---|---|
| pr-text | no "Files in this PR" table, a row with no reason, a duplicate row, the words the approval-card writer mistakes for the stop switch, text over 4,000 characters |
| scope | a changed file missing from the table, or a table row that is not a changed file |
| forbidden-paths | loop files in a task not named `loop-`; for the local lane also the Inspector, the Supervisor, gates, installers and instruction files |
| secrets-and-private-paths | an added line that looks like a key, token, password, webhook or someone else's home folder (the report never prints what it found) |
| diff-size | local lane over 400 added lines |
| ascii-ps1, doc-headings, parse | non-ASCII in `.ps1`, a removed markdown heading, JSON/shell/Python that does not parse |
| claims-backed | PR text that says it changes the stop switch, spending, publishing and so on with no such change in the diff (L-025) |
| tests | the tests of the touched code: any failure, any skipped test, or code with no test file |
| break-test | puts the old code back in a scratch copy and runs the PR's tests: at least one must fail |

Not covered: install lists, Windows-only tests, a whole-project typecheck (`npx tsc --noEmit`), and whether the change is the right one. For a data or config change the break test is skipped: break one value by hand and confirm a test fails.
