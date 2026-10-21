# L-002 plan: stop retrying a hard rebase conflict

```yaml
roadmap_item: plan-loop-lesson-fix-l-002
task_id: rt_40d08191ebd7
decision: BUILD_ONE_HARD_CONFLICT_RECOVERY_RULE
last_verified: 2026-10-18
next_review_due: 2026-11-17
confidence: high
evidence_base: origin/main dfa5d303bb65676834b42d4cfbc1a13a626d82d1
```

> **Decision by Michael (2026-10-19, recorded in `rick/decisions/2026-10-19-l002-leave-alone-and-tell-once.md`):** of the two outcomes below the second one is built: record `NEEDS_HUMAN` (a record under the pull request and its head), refuse every later attempt, tell once. The rebuild by Rick himself is not built.

The decision is to replace the generic “count the failure and try again” handling for a real `REBASE_CONFLICT` with one durable recovery rule: the first hard conflict must either rebuild the change once on a new branch from current `origin/main`, open one replacement pull request, and retire the old pull request, or record `NEEDS_HUMAN` and refuse every later attempt on the old pull request. Claude Code should build this rule in the real gate-publish and approved-gate merge paths; another note or another retry limit will not fix L-002.

This is an internal engineering plan, not market research. Third-party market evidence and profit-per-sale calculations do not apply. All factual claims below point to repository code or Inspector evidence and were checked on 2026-10-18. The Windows handoff, roadmap, REVIEW queue, loop-doctor log, and progress mirror were not mounted in this cloud run; `node scripts/rick-review-md-pickup.mjs` returned `REVIEW_MD_PICKUP: MISSING`. Therefore this note does not claim a new live-log reproduction.

## 1. WHAT IS WRONG

### The real path on current main

1. The scheduled watchdog runs `scripts/rick-loop-doctor.mts` from `/tmp/rick-loop-scheduled`; that architecture and the 150-second pass limit are the loop-fix pack’s map. In the gate-publish path, `preparePr` fetches the worker branch and `origin/main`, then tries a rebase and a merge-main fallback (`scripts/rick-loop-doctor.mts:649-729`, checked 2026-10-18 at the commit above).
2. When both operations have a real content conflict, `preparePr` aborts and throws the exact failure `REBASE_CONFLICT` at `scripts/rick-loop-doctor.mts:700-703`; the over-20-step path throws the same failure at `:718-721` (same source/date).
3. The pass logs the real failure as `Could not publish a gate for pull request <n>: REBASE_CONFLICT` at `scripts/rick-loop-doctor.mts:2040-2043`. `lessons/LESSONS.json:20-29` identifies that string as L-002’s signature and records the original cause: a dead-end gate post was retried every five minutes (same source/date).
4. Current main no longer retries forever without a bound, but it still knowingly retries the same hard conflict. `publishFailureKind` classifies `REBASE_CONFLICT` as content (`src/lib/rick-loop-doctor/decide.ts:38-49`), while `giveUpOnPublish` increments a counter and deliberately returns after the first failure (`scripts/rick-loop-doctor.mts:545-555`). Only the second failure closes the old pull request; it then changes the task to `FAILED_RETRYABLE` and says a fresh worker will start from main (`:556-598`). That is a generic two-attempt cap, not the lesson’s required clean-branch rebuild.
5. The approved-gate merge path has the same gap. When rebase and merge-main both conflict, `rebasePrBranchAndCarry` marks the existing gate stale and returns `REGATE` for the same pull request (`src/lib/rick-discord-human-gate/rebase-carry.ts:69-83`). The doctor can therefore post the same impossible change again instead of replacing it.
6. The only focused test on current main checks that the text `REBASE_CONFLICT` is classified as `CONTENT`; it never drives `preparePr`, a conflicting repository, a replacement branch, or the forge (`src/lib/rick-loop-doctor/publish-failures.test.ts:19-22`, checked 2026-10-18).

### Failure evidence

- The task reports 15 repeats. That count comes from Michael’s authenticated worker task, checked 2026-10-18; this run could not independently read the unmounted live counter, so the count is not presented as a new measurement.
- Inspector review of [PR 750](https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/750), 2026-10-17, gave the attempted fix a D. It found that the code rebuilt the same branch rather than creating a new branch and pull request; a real content conflict returned `REBUILD_FAILED` and retried forever; the fingerprint included the moving main SHA; the rebuilt commit could not be pushed; and its wiring test still passed when the real call was removed.
- Inspector review of [PR 757](https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/757), 2026-10-17, gave the next attempt a C. It found no test that ran `preparePr` or `publishGate`; removing a conflict-path call and disabling the publish skip still left all tests green; `pr create` or `pr close` failure could rebuild or create duplicate pull requests on every pass; and the main-move test never called the guard after main moved.

Three spot checks hold: current main still throws `REBASE_CONFLICT` in both `preparePr` hard-conflict exits; the current focused test only classifies a string; and neither rejected implementation is an ancestor of the verified `origin/main` commit (`git merge-base --is-ancestor 5293d63c origin/main` returned nonzero on 2026-10-18). The cause is therefore present on main and the rejected branch work must not be mistaken for a landed fix.

### Why the existing rule did not stop it

The lesson is prose, while the executable rule is only “close after two content failures.” No durable record identifies an old pull request as already rebuilt or terminal, no production function creates a replacement pull request from current main, and no real-path test fails if the conflict call is removed. A moving main, a failed replay, an unavailable forge login, or a failure while closing the old pull request can therefore return the old pull request to a later pass. The previous implementations also wrote recovery state too late, after side effects that could partially succeed.

## 2. THE SMALLEST CHANGE

Add one production function, `recoverHardRebaseConflict`, under `src/lib/rick-loop-doctor/`, and make both hard-conflict exits in `preparePr` and the hard-conflict exit in `rebasePrBranchAndCarry` call it. Do not add another timer, worker retry, or independent recovery implementation.

The function must implement one state machine keyed by old pull-request number, old head SHA, and sorted unmerged paths. The key must not contain the main SHA, because main moving must not turn the same conflict into a new attempt.

1. Atomically claim the old pull request in the loop doctor’s durable log directory before any push or forge call. An existing `RECOVERING`, `REBUILT`, or `NEEDS_HUMAN` record refuses side effects immediately. A crash with `RECOVERING` fails closed to `NEEDS_HUMAN`; it never starts over silently.
2. Create one deterministic feature branch from freshly fetched `origin/main`, replay the old pull request’s net diff once, and validate the resulting changed-file set. Never write to or push `main`, and never overwrite the old worker branch.
3. If replay or validation conflicts, atomically store `NEEDS_HUMAN`, preserve the old branch and pull request, emit one plain alert, and return a terminal refusal that later passes recognize without running git or the forge again.
4. Reconcile before creating: if the deterministic remote branch or a pull request from that branch already exists after a crash, adopt it instead of creating another. On push, login, network, or `pr create` failure, store `NEEDS_HUMAN` with the branch and failure stage before returning.
5. After `pr create` succeeds, atomically store `REBUILT` with the new pull-request number **before** trying to close the old pull request. If closing fails, keep `REBUILT`, alert once, and make later passes skip; never create a second replacement.
6. Mark every gate on the old pull request stale. The replacement gets no inherited approval: it must pass the Inspector and Supervisor and receive a new approval from `approved_by=michael` bound to the replacement PR and exact head.
7. Remove the old pull request from the awaiting-inspection list and make `REBUILT` and `NEEDS_HUMAN` terminal content outcomes. Do not relaunch a worker for either result. Only the expected recovery-state file, replacement branch/PR when successful, stale old gate, task transition, and one audit/alert record may change.

Files Claude Code should change:

| File | Required change |
|---|---|
| `src/lib/rick-loop-doctor/rebase-conflict-recovery.ts` | New single recovery function, atomic durable state, deterministic branch reconciliation, bounded git/Origin calls, and fail-closed outcomes. |
| `scripts/rick-loop-doctor.mts` | Replace the throws at current lines 702 and 720 with the recovery call; make the terminal outcomes leave awaiting inspection and bypass `giveUpOnPublish`. |
| `src/lib/rick-discord-human-gate/rebase-carry.ts` | Call the same function at current lines 80-83; stale the old gate and never carry approval to the replacement. |
| `src/lib/rick-loop-doctor/rebase-conflict-real-path.test.ts` | Drive the real `--gate-pr` path with temporary repositories and a fake local Origin executable; include the break test. |
| `src/lib/rick-discord-human-gate/rebase-carry.test.ts` | Drive the real approved-gate conflict path and prove no approval carries to the replacement. |
| `src/lib/rick-loop-doctor/publish-failures.test.ts` | Assert the two terminal recovery outcomes are content refusals, not retryable infrastructure errors. |
| `lessons/LESSONS.json` and generated `lessons/LESSONS.md` | After the implementation PR number exists, record that exact PR in `fixed_in`; do not claim the roadmap item is a PR. |

If the real-script test needs an Origin executable seam, add one optional path parameter/environment override whose production default remains `/home/omni/.local/bin/origin`; verify the default under the scheduled bare PATH. Do not build a second helper path that production never calls.

### Invariants it must never break

- No merge, publish, spend, send, or push to `main`; only a deterministic feature branch may be pushed.
- No gate lands without `approved_by=michael` bound to the exact PR and head. Approval from the old PR never covers the replacement.
- Missing/corrupt state, missing git/Origin, expired login, network failure, and malformed PR metadata all refuse. None reports success.
- Every external process has a timeout and cannot abort the whole scheduled pass.
- State writes are atomic; any lock is released in `finally` only by its owner. Corrupt state is moved aside, never deleted, and still fails closed.
- No secret is read, printed, stored in recovery state, or included in a pull-request comment.
- The old branch, old PR diff, task ledger, gates, and awaiting file remain unchanged until the specific transition is proven; repeated passes make no additional disk or forge changes.
- The scheduled pass stays inside its 150-second budget, uses absolute paths, and does not depend on an interactive profile or Discord.

## 3. THE TESTS TO WRITE

Each test must use `os.tmpdir()` plus cleanup, a temporary bare git remote, a temporary clone, temporary `HERMES_HOME`, temporary gate/ledger/log folders, and the real `scripts/rick-loop-doctor.mts --gate-pr` entry point. The fake Origin executable is local fixture data and must record calls without network access.

1. Drive `--gate-pr` with a worker branch and `origin/main` editing the same line so both rebase and merge-main fail; on the first invocation require exactly one deterministic replacement branch and one replacement PR from current main, require the old PR close to be attempted, refuse gate creation, and prove the old branch, `origin/main`, gate folder, and unrelated ledger files do not change.
2. Run that exact old PR through `--gate-pr` two more times; both invocations must refuse from durable `REBUILT` state before git replay or forge mutation, while remote refs, PR-create/close call counts, gate files, task ledger, and recovery-state bytes remain unchanged.
3. Give the real path a net diff that cannot apply to current main; it must store `NEEDS_HUMAN` on the first invocation, create no branch or PR, close no PR, create no gate, and on two later invocations refuse without changing any disk file except the first expected state/audit/alert writes.
4. Make the fake Origin `pr create` return an expired-login error after the replacement branch push; the path must store `NEEDS_HUMAN` with the pushed branch, refuse, and a second invocation must not push, create, close, mutate gates, or rewrite the state.
5. Let `pr create` return a new PR number and make `pr close` fail; the function must persist `REBUILT` before the close call, and the second invocation must not create another branch or PR and must not change the old branch, gate folder, ledger, or stored recovery record.
6. Interrupt after pushing the deterministic branch and before PR creation, then rerun with the fake forge reporting an existing PR for that head branch; the path must adopt that PR, record it once, and never create a duplicate.
7. Move `origin/main` after the first terminal record, then invoke the same old PR again; the old conflict identity must still match, so no new branch, PR, notice, gate, ledger write, or recovery-state rewrite occurs.
8. Start with a missing state folder and separately with corrupt recovery JSON; missing state may be created atomically, but corrupt state must be moved aside and the operation must refuse without any git/forge/gate/ledger mutation.
9. Drive `rebasePrBranchAndCarry` with an approved exact-head gate and the same real conflicting repository; require the shared recovery outcome, require the old gate to become stale, require no successor to carry `approved_by`, and require the replacement PR to have no gate until the normal Inspector/Supervisor/human path creates one.
10. Remove the recovery call from the first real hard-conflict branch in a scratch copy of `scripts/rick-loop-doctor.mts`; test 1 must fail because the script logs/retries `REBASE_CONFLICT` and no replacement PR is created. The assertion must be unconditional.

## 4. THE BREAK TEST

At current main, the key line to replace is `if (!mergeFallback()) throw new Error("REBASE_CONFLICT");` at `scripts/rick-loop-doctor.mts:702`. After implementation, neutralize the `recoverHardRebaseConflict(...)` call that replaces that line in a scratch copy, restoring the old throw. Run test 1 from the preceding section. It must fail on the missing single replacement PR and must show the old `REBASE_CONFLICT` retry behavior. Also run the same mutation at the second hard-conflict exit and at the merge-queue call before review; each corresponding real-path test must fail, or the wiring is not proven.

## 5. HOW TO PROVE IT

Before the gate, from the candidate commit:

```bash
npx tsx --test src/lib/rick-loop-doctor/rebase-conflict-real-path.test.ts
npx tsx --test src/lib/rick-discord-human-gate/rebase-carry.test.ts
npx tsx --test src/lib/rick-loop-doctor/publish-failures.test.ts
npx tsx --test src/lib/rick-loop-doctor/*.test.ts
npx tsx scripts/rick-loop-doctor-smoke.mts
npx tsx scripts/rick-reliability-drills.mts --all
```

Run the break mutation in a disposable worktree and retain the failing test name and assertion, then restore the candidate and rerun it green. Run `git diff --check`, parse/type-check the changed loop files, and inspect the final diff so only the named implementation, tests, and generated lesson files remain.

For scheduled proof, do not use the developer shell’s PATH or checkout. Run the real-path fixture from the candidate snapshot with `env -i`, `PATH=/usr/bin:/bin`, absolute Node/tsx paths, temporary `HERMES_HOME`, temporary ledger/gate/log paths, and the same repository layout used by `/tmp/rick-loop-scheduled`. Then, after the change lands and the watchdog has built the actual `/tmp/rick-loop-scheduled` from main, repeat the smoke and all reliability drills from that tree under the watchdog environment. Record one plain doctor-log or equivalent receipt containing the scheduled tree commit, bare PATH, test names, `REBASE_RECOVERY=PASS`, smoke result, and drill result. A developer-shell pass alone is not sufficient.

Expected proof lines are: one hard conflict produces one `REBUILT old_pr=<old> new_pr=<new>` or one `NEEDS_HUMAN old_pr=<old> stage=<stage>`; later passes produce `REBASE_RECOVERY_SKIP old_pr=<old> state=<state>` without another forge call; the smoke passes; and every reliability drill passes.

## 6. RISKS

- A crash between remote/forge side effects and durable state can duplicate a branch or PR. Deterministic branch naming plus remote-branch and head-PR reconciliation is required; state alone is insufficient.
- A net diff can conflict on current main or can apply while changing meaning. Replay must validate changed files and run the candidate’s normal tests; an uncertain replay becomes `NEEDS_HUMAN`, not “success.”
- Closing the old PR can fail after the replacement exists. Persist the replacement first and alert once; never forget it and create another.
- The doctor and approved-gate merger can race on the same PR. The atomic claim must be shared by both paths, and a non-owner must refuse without side effects.
- Carrying the old approval to a new PR would violate exact-bind approval security. The old gate must become stale and the replacement must start unapproved.
- A test-only Origin seam can accidentally become a scheduled dependency. Production must retain the absolute default and the scheduled bare-PATH proof must exercise it.
- Recovery work can exceed the pass budget. Every git and forge operation needs the repository’s bounded process wrapper; timeout records `NEEDS_HUMAN` and returns control to the pass.
- Updating `fixed_in` before the exact implementation PR exists would be false evidence. Change it only in the implementation PR, using that PR number.

## Evidence index

| Evidence | What it establishes | Checked |
|---|---|---|
| `scripts/rick-loop-doctor.mts:649-729, 2040-2184` at `dfa5d303bb65676834b42d4cfbc1a13a626d82d1` | Real gate preparation, hard-conflict throws, log line, and generic retry handling | 2026-10-18 |
| `src/lib/rick-discord-human-gate/rebase-carry.ts:69-83` at the same commit | Approved-gate conflict re-gates the same PR | 2026-10-18 |
| `src/lib/rick-loop-doctor/publish-failures.test.ts:19-22` at the same commit | Existing focused test does not drive the real path | 2026-10-18 |
| `lessons/LESSONS.json:20-29` at the same commit | L-002 signature, historical cause, and required clean-branch rule | 2026-10-18 |
| [PR 750 Inspector comment](https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/750) | First rejected implementation’s concrete retry and test failures | 2026-10-17 |
| [PR 757 Inspector comment](https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/757) | Second rejected implementation’s real-path, partial-forge, and mutation-test failures | 2026-10-17 |
