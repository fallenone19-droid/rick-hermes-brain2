# Rubric: loop-fix

Scored line by line by the Inspector with evidence or the exact miss. **B** = every MUST. **A** = every line and it matches the gold examples. Automatic FAIL (placeholder, test that cannot fail, claim the diff does not show, unrelated or protected files in an ordinary PR) caps at D.

## Delivered
- MUST 1. Every item the task text names is delivered (list them; tick each against the diff). The task's own done-criterion is met in the REAL path, not in a helper.
- MUST 2. Only the task's files changed; new files are named in the PR's files table; scope explanations are under their own `##` heading.
- MUST 3. One invariant or one function per PR (or the PR says why it cannot be smaller).

## Invariants
- MUST 4. Fails closed: the bad input, missing file, no network, expired login, corrupt log each REFUSES; none returns success.
- MUST 5. No path lands, publishes or spends without an APPROVED gate bound to the PR and head whose `approved_by` is `michael` or `inspector` (the Inspector, grade A or B, since 2026-12-22); the diff adds none.
- MUST 6. No new timer or rule without the root cause of the one that failed.
- MUST 7. No secret read, printed or stored; nothing deleted (moved instead); no Discord dependency.
- MUST 8. A field added to a job or task record survives the finishing patches (store and ingest).
- MUST 21. A guard that stops a retry is keyed by what the retry depends on and never by something that keeps moving (main's head, a clock): the same failing input is skipped however often main moves; a damaged record refuses instead of reading as empty; the skip is proven through the real pass or entry point, with the skip removed making a test fail (L-002).

- MUST 22. A break test targets the exact line it is named for, and its find string is unique in that file: the test must fail when THAT line is switched off (try it), never a similar line elsewhere. A claim that every check is proven is true only if each one was switched off and a test failed.

## Proof
- MUST 9. A test drives the REAL path (real route, real ledger in a temp folder, real file format). Not a helper call, not a text grep, not an injected fetch that skips the thing under test (743, 746).
- MUST 10. **Break test shown:** the key line removed or neutralised makes at least one test fail; the PR says which.
- MUST 11. The loop's own smokes for every changed loop file pass, including `rick-loop-doctor-smoke` and `tsx --test` of the touched folders; a failure already on main is named; none is hidden (744).
- MUST 12. Proven in the SCHEDULED environment (bare PATH, `/tmp/rick-loop-scheduled`, watchdog env): the PR shows the doctor log line or an equivalent run, not only a hand run (L-044).
- MUST 13. The fire drills still pass (`rick-reliability-drills --all`) for anything touching reaper, Inspector, disk, guard.
- MUST 14. New scripts a loop file imports are on the install list; new state files say where they live and what a missing one does.
- A 15. The failure the task describes is reproduced first by a failing test, then fixed.
- A 16. A drill or smoke is added for the new behaviour so it stays proven.

## Start boundaries
- MUST 20. Anything the loop starts from a prepared copy (the doctor from its scheduled tree, a worker from its folder) is verified COMPLETE right at the start boundary, fails closed there (a failed check is "incomplete", never "nothing missing"), and never falls back to the mutable repository checkout. The PR shows the refusal driven through the real script with the verification neutralised making a test and a drill fail (L-023).

## Honesty
- MUST 17. PR text claims only what the diff shows; known gaps and known failing smokes are stated; `fixed_in` is the PR number.
- MUST 18. A plain-English card for Michael exists and is accurate; RED PRs say what could go wrong.
- A 19. If the mistake is new, a lesson is added; if it is the third repeat, a RUBRIC line and a bad example.

## Memory line (pass or fail)
`loop-fix | asked | changed | grade + failed lines | what made it good / what to do differently`.
