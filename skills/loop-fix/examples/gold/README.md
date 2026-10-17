# Gold examples: loop-fix (Claude Code's own PRs, all through the Inspector)

None is claimed to be a perfect A on every line; they are the best Rick has, and each shows a habit to copy. Inspector grades are from the PR history.

## PR 727: the Inspector's real login probe (grade B)
- **Habit: find the real cause, not another patch.** "Inspector ready" only checked that a login FILE existed; the login had expired. Cause found in code and proved on the credentials file (rewritten with expiresAt 0): the Inspector worked on a COPY of the login that it deleted, so a token refresh inside a run was lost.
- Real probe (one authenticated call, cached 5 min), a circuit breaker (3 failures, probes 1/5/15/30 min, closes only on a real success), ONE alert when lost and one when recovered, no doomed background job started while lost.
- Tests: 7, including "no background process is started while the login is lost" and the write-back of a refreshed login (mode 600, never printed).

## PR 728: the reaper (B after two Cs)
- **Habit: take the Inspector's C seriously and move the logic into tested functions.** First versions leaked entries on FAIL, marked a task DONE before inspection, and kept the logic untested inside the 2000-line doctor script. Fixed: `parkForInspection`, `settleAwaitingGate`, `retryActions` tested on a temp ledger; a mutation check (leave the parked job RUNNING) fails a test.
- Root cause written plainly: the 600-minute "stuck" job had FINISHED at Cursor; the doctor only closes a job when the gate publishes, and the gate waited on a blind Inspector.

## PR 732: approval security (B, third attempt, by Claude)
- **Habit: write the audit row BEFORE the decision, check the whole log, drive the real routes.** A corrupt log refuses and the gate stays PENDING; the real `POST /approvals/discord-gate` and the phone route are tested and hard-coding the actor fails the route test (checked).

## PR 736: five fire drills and the outside guard (A)
- **Habit: prove failures with repeatable drills, and let the drills find your own bugs.** They caught a PowerShell variable clash that would have meant no alert was ever written, and a sandbox run that really restarted WSL.

Common to all four: a PR body that says what is NOT in it, a files table, an honest note of what the Inspector found, and the break test.
