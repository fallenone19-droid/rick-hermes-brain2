# Bad examples: loop-fix (Rick's real misses; Cursor workers on loop tasks, composer-2.5)

## 722 and 723: rick-sec-approvals (C, C; 647 before them was also C)
- The "verified identity" check did nothing in the real flow: every caller passed the fixed string 'michael' (722). Two copies of the identity check disagreed (JS accepted any DISCORD_ALLOWED_USERS id and 'owner'; TS did not).
- On a corrupt audit log the gate was written APPROVED first and the refusal came after ("Refused" on screen, APPROVED on disk) (723). The append checked only the last log line. No test drove the real approval routes. Rubric lines 4, 9, 10.

## 743: loop-repair-rick-morning-summary (D)
- The summary went through a function that refuses unless Discord is enabled; Discord is retired, so it could never deliver. When the send failed the watch printed PASS anyway (a silent PASS on failure, L-001). All "posted" tests injected a fetch that skipped the retired check. Lines 4, 7, 9.

## 745: the same task, second try (C)
- The installed scheduled copy could never find the library (no search root, no env); the "isolated" smoke removed the wrong file, so the real install failure was never tested; a child-process test accepted two outcomes depending on the clock. Line 12 (scheduled environment).

## 744 and 746: loop-lesson-fix-l-004 (D, C)
- The done-criterion ("the repeat counter stops growing") was not delivered: the code still logged the counted phrase on correct refusals (744), and the new signature was never written by any code so the counter could not grow (746). The doctor smoke started failing on the change and was not run (L-036). The guard had no test that fails when it is switched off (L-040). `fixed_in` named a roadmap item instead of the PR. Lines 1, 9, 10, 11, 17.

## 555, then 846 (L-023, ten Inspector rounds): the doctor still started from the repo checkout
- PR 555 restored missing tracked files in the scheduled tree, but when no tree could be built the script kept `RUN=$REPO` and ran the doctor from the mutable checkout; `tree_complete` read a failed `git ls-files` as "no missing files". The first fixes added tests that grepped the script text and a fixture whose `git push` failed silently, so the tests passed with no origin at all. Later rounds were the same miss in new places: no scheduled-environment run, no drill, no smoke output, no rubric line. Lines 4, 9, 10, 11, 12, 13, 16, 20. Pre-flight lesson: a fixture that cannot be built must fail in setup, and every guard needs a drill that fails when the guard is off.

## 673: a syntax error on main (outage)
- A merge left a syntax error in the doctor; every pass failed for 35 minutes and nothing landed. Now guarded by a parse check and the last-good copy (675). Line 11/12: run the loop's own checks before the gate.

## 841: L-002, the "never retry the same conflict" guard (D four times)
- The conflict record was keyed by pull request, head AND main's head, so every time main moved the same conflicting change was tried again and Michael was told again (the plan said the key must not contain main's SHA). A damaged record file read as "nothing recorded", so a damaged file allowed another retry. One of the two hard-conflict exits, the approved-gate route and the pass-level hold (no close, no counted failure, one alert) could each be switched off with every test still green, because only the unit function and one entry point were tested. The first fix had also re-encoded an unrelated lesson. Lines 4, 9, 10, 21.

## 874: L-004, break tests for the four approved-by checks (C three times)
- One break test was named for the carried-approval check but its find string first matched a different function in the same file, so the real carry check could be switched off and every test still passed; the description also dated the last repeat before the fix when it was after the fix was written. Each break test must hit its own line (unique find string, tried by hand), and every date in the text must be checked against the log.

Pattern across all of them: a guard or counter that no real path exercises, tests that read source text or inject around the thing under test, and a smoke or scheduled-environment run skipped.
