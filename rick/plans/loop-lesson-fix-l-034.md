# L-034 plan: prove the merge fallback in both real gate paths

```yaml
roadmap_item: plan-loop-lesson-fix-l-034
task_id: rt_7ff2c1730562
decision: KEEP_THE_EXISTING_FALLBACK_AND_ADD_REAL_PATH_REGRESSION_PROOF
last_verified: 2026-10-18
next_review_due: 2026-11-17
confidence: medium
evidence_base: origin/main 2b85714d9dd4ebd082cbc744150d896a380093b2
```

The decision is **not** to build a second rebase-recovery function: current `origin/main` already aborts a middle-commit rebase and merges the finished branch with main in both gate paths. The smallest safe fix is one executable rule—both real gate paths must pass the PR-603 repository shape, and the test must fail if either production fallback call is removed—plus correction of L-034's over-broad repeat signature after the seven source lines are read. That prevents regression without weakening exact-head approval, inventing another recovery path, or treating every genuine `REBASE_CONFLICT` as L-034.

This is an internal engineering research note, so third-party market teardown and profit-per-sale rubric lines do not apply. Repository evidence and Origin pull-request history were checked on 2026-10-18. The Windows notes, roadmap, REVIEW queue, scheduled doctor log, and live `lessons-hits.json` were not mounted in this cloud run; `node scripts/rick-review-md-pickup.mjs` returned `REVIEW_MD_PICKUP: MISSING`. Therefore the task's count of seven is accepted as authenticated task data, but this note does not claim that seven distinct middle-commit failures were independently proved.

## 1. WHAT IS WRONG

### What current main actually does

1. `scripts/rick-loop-doctor.mts:652-736` is the gate-publish path. After a rebase conflict it aborts the rebase and calls `mergeMainIntoWorktree` at current lines 674-706; a rebase still in progress after 20 steps uses the same fallback at lines 721-724. A successful merge is pushed normally rather than force-pushed at lines 725-729. (source: repository commit above, checked 2026-10-18)
2. `src/lib/rick-discord-human-gate/approved-resume-merge.ts:617-641` is the approved-gate merger's real stale-base route. It calls `rebasePrBranchAndCarry`, and refuses the landing unless that returns `CARRIED`. (source: same commit/date)
3. `src/lib/rick-discord-human-gate/rebase-carry.ts:61-100` aborts a conflicted rebase, calls the same merge fallback at lines 77-84, compares the approved patch with the merged result, and only then pushes the gate's own branch. Approval carry remains subject to exact patch identity. (source: same commit/date)
4. `src/lib/rick-loop-doctor/merge-main-fallback.ts:25-61` contains the shared implementation. It merges the finished branch with main, preserves independently added npm scripts, stubs only a handoff-only conflict, aborts every other conflict, and returns the resulting head. (source: same commit/date)

### The real historical failure

- [PR 611](https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/611) records the doctor evidence: approved gates 597 and 603 stayed unmerged with `REGATE_REBASE_CONFLICT` at 17:45Z, and PR 603 was later “failed twice and escalated,” although merging main into the finished branch was clean. It identifies the cause: rebase replayed an early conflicting commit while later commits at the branch tip had already resolved the result. (source: PR 611 description, retrieved 2026-10-18)
- [PR 603](https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/603) has two comments saying `Closed after two failed gate publishes: REBASE_CONFLICT`, at 17:12Z and 17:56Z on 2026-10-15. (source: PR 603 comments, retrieved 2026-10-18)
- [PR 597](https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/597) has the same close comment at 17:12Z on 2026-10-15. (source: PR 597 comments, retrieved 2026-10-18)
- `lessons/LESSONS.json:436-446` records the same PRs and doctor times as L-034, and says the fallback landed in `loop-merge-fallback-on-rebase-conflict`. (source: repository commit above, checked 2026-10-18)

### Why the existing rule did not stop the new lesson-fix task

The production fallback exists, but its tests do not prove either real caller uses it. `src/lib/rick-loop-doctor/merge-main-fallback.test.ts:27-48` reproduces the PR-603 git graph and calls `mergeMainIntoWorktree` directly. No test drives that graph through the real `scripts/rick-loop-doctor.mts --gate-pr` route, and no test drives it through `executeApprovedResumeMerges`. Removing either call at `scripts/rick-loop-doctor.mts:677` or `rebase-carry.ts:79` leaves the helper test green. This is exactly the L-040 gap: tested helper, unproved wiring.

There is also evidence that the repeat count can be contaminated. L-034's signature at `lessons/LESSONS.json:439` is `REBASE_CONFLICT|REGATE_REBASE_CONFLICT|Repeat of a known problem L-002`. `scanLogLines` counts every matching post-fix log line at `src/lib/rick-lessons/lessons.ts:115-132`. A real content conflict for which both rebase **and** merge fail still correctly emits `REBASE_CONFLICT`, so that line is not proof of L-034's narrower mistake. The current test only checks that generic signatures count; it has no L-034 true-positive/false-positive case (`src/lib/rick-lessons/lessons.test.ts:57-66`).

Three spot checks hold on current main: both production fallback calls are present; the PR-603 test invokes only the helper; and the L-034 signature matches the plain string `REBASE_CONFLICT`. What remains unknown is the text of the seven live lines. Claude Code must read those lines in the scheduled log and `lessons-hits.json` before changing the signature; it must not label seven real merge conflicts as seven middle-commit regressions.

## 2. THE SMALLEST CHANGE

Enforce one rule: **a gate path may not give up merely because rebase stopped; it must try the shared merge of main into the finished branch, and a clean merge must continue through the existing exact-patch checks.**

Do not replace `mergeMainIntoWorktree` or add another retry. Keep the two existing production calls and add real-path regression coverage that makes those calls non-removable:

| File | Required change |
|---|---|
| `src/lib/rick-loop-doctor/merge-main-fallback-real-path.test.ts` | New sandbox test that builds the PR-603 graph and runs the real `scripts/rick-loop-doctor.mts --gate-pr` entry point. |
| `src/lib/rick-discord-human-gate/approved-resume-merge.test.ts` | Drive the existing `executeApprovedResumeMerges` entry point with the same graph and an APPROVED exact-head gate; do not test `rebasePrBranchAndCarry` in isolation. |
| `src/lib/rick-lessons/lessons.test.ts` | Add L-034 fixtures proving a genuine rebase-plus-merge conflict does not count as the middle-commit mistake and the verified historical symptom does. |
| `lessons/LESSONS.json` | After inspecting the seven real lines, narrow L-034's signature to evidence unique to “rebase failed, finished-tip merge was clean, but the path gave up”; update `fixed_in` to the implementation PR number. If no log text can prove all three facts, stop counting L-034 from generic log lines and rely on the real-path tests. |
| `lessons/LESSONS.md` | Regenerate from the JSON; do not edit by hand. |

No production fallback change is justified by the mounted evidence. If either real-path test fails against current main, Claude Code should stop and use that runtime failure to identify the smallest production correction before editing. The protected doctor and merger files must remain unchanged unless Michael opens the required separate loop task with permission for those paths.

The invariants that must never break are:

- only Michael's APPROVED gate, bound to the exact PR and head, may land; a changed patch becomes a new gate rather than inheriting approval;
- never push or merge `main`; the doctor may update only the open PR's own branch, and the merge fallback uses a normal fast-forward branch push;
- a genuine merge conflict, missing git, timeout, corrupt gate, moved head, patch-id mismatch, or failed push refuses and does not report success;
- every repository, gate directory, Hermes home, ledger, and log used by a test is under `os.tmpdir()` and is removed afterward; no test touches `/tmp/rick-loop-scheduled`;
- the old branch and gate remain unchanged on refusal except for the established stale transition; no new approval, publish, spend, send, login, secret read, or Discord dependency is added;
- process calls remain bounded, the scheduled pass remains within 150 seconds, and bare PATH remains supported.

## 3. THE TESTS TO WRITE

Each sentence below is one test. It must use a temporary bare remote and clone, temporary `HERMES_HOME`, temporary gate/ledger/log directories, the real file formats, and the real entry point named here.

1. Drive the real `scripts/rick-loop-doctor.mts --gate-pr` path with a branch whose first commit conflicts during rebase but whose later commit already adopts main's value; the path must not emit `REBASE_CONFLICT`, must push exactly one merge commit to that feature branch, and must not change `main`, unrelated refs, existing gate files, ledger bytes, or files outside the sandbox.
2. Drive the same real path with both the finished branch and main retaining different final content; it must refuse `REBASE_CONFLICT`, must not create a gate, and must leave the remote feature head, `main`, ledger, and unrelated files byte-for-byte unchanged.
3. Give the real `--gate-pr` path a missing git executable under bare PATH; it must refuse rather than pass, and no ref, gate, ledger, or log file other than the expected refusal log may be created or changed.
4. Drive `executeApprovedResumeMerges` with an APPROVED gate bound to the old head and the PR-603 graph; it must merge main into the feature branch, preserve the stable patch identity, mark the old gate stale, create exactly one successor carrying `approved_by=michael`, and leave `main`, other gates, the ledger, and unrelated files unchanged.
5. Drive `executeApprovedResumeMerges` with a genuine final-content conflict; it must return `REGATE_REBASE_CONFLICT`, mark only the old gate stale, create no successor approval, push no ref, and leave `main`, ledger, and unrelated files unchanged.
6. Drive the approved route with a moved remote head and separately with a patch-id change; each must refuse approval carry, create no approved successor, push nothing, and leave disk unchanged except for the established stale-gate record and audit row.
7. Feed `scanLogLines` a post-fix generic `REBASE_CONFLICT` produced after the merge fallback reports real unmerged files; L-002 may match, but L-034's repeat count must not increase and the prior hit record must not be rewritten for L-034.
8. Feed `scanLogLines` the exact verified historical L-034 symptom from the scheduled evidence; L-034 must increment once, while scanner-authored `Repeat of a known problem` output must remain ignored and the input log must never be modified.

## 4. THE BREAK TEST

In a disposable scratch copy, neutralize the call `mergeMainIntoWorktree(wt, ...)` currently at `scripts/rick-loop-doctor.mts:677` by restoring the old direct `REBASE_CONFLICT` outcome. Test 1 must fail unconditionally because the remote feature head did not receive the clean merge and the real path gave up.

In a second scratch copy, neutralize the call currently at `src/lib/rick-discord-human-gate/rebase-carry.ts:79`. Test 4 must fail unconditionally because no carried successor can be produced from the clean finished branch. Finally restore both lines and rerun both tests green. A source-text grep is not the break test, and an assertion hidden behind “if the fallback ran” is forbidden.

For the counter correction, restore the broad `REBASE_CONFLICT` alternative in L-034's scratch signature. Test 7 must fail because a genuine final-content conflict is falsely counted as the middle-commit mistake.

## 5. HOW TO PROVE IT

Run from the candidate snapshot:

```bash
npx tsx --test src/lib/rick-loop-doctor/merge-main-fallback.test.ts
npx tsx --test src/lib/rick-loop-doctor/merge-main-fallback-real-path.test.ts
npx tsx --test src/lib/rick-discord-human-gate/approved-resume-merge.test.ts
npx tsx --test src/lib/rick-lessons/lessons.test.ts
npx tsx --test src/lib/rick-loop-doctor/*.test.ts
npx tsx --test src/lib/rick-discord-human-gate/*.test.ts
npx tsx scripts/rick-loop-doctor-smoke.mts
npx tsx scripts/rick-reliability-drills.mts --all
npx tsx scripts/rick-lessons-render.mts --check
```

Retain the two failing mutation-test names and assertions, then rerun the restored candidate green. Run `git diff --check` and confirm the implementation PR contains only the named tests and generated lesson files unless runtime evidence proves a production correction is necessary.

For scheduled proof, use the actual snapshot built from the landed commit under `/tmp/rick-loop-scheduled`, not the development checkout. Run with `env -i`, `PATH=/usr/bin:/bin`, absolute Node/tsx paths, the watchdog environment, and sandbox state under `os.tmpdir()`. Run the real-path tests, doctor smoke, lessons render check, and all reliability drills. Record the scheduled-tree commit, bare PATH, the two clean-merge results, the genuine-conflict refusal, the L-034 false-positive check, smoke result, and drill result in the doctor log or equivalent receipt. A developer-shell pass is not sufficient.

## 6. RISKS

- The seven repeats may be false positives from L-034's generic signature. Changing runtime recovery before reading their source lines could “fix” code that already works and hide the real counting defect.
- Narrowing the signature too far can stop useful detection. The real-path mutation tests, not an optimistic regex, must be the durable defense against removal of either call.
- A test that calls `mergeMainIntoWorktree` or `rebasePrBranchAndCarry` directly repeats the current gap; it can stay green while the real gate path is broken.
- A fake Origin response can bypass the behavior under test. The sandbox may fake network transport, but it must run the real doctor and approved-resume routes against real git repositories and real gate files.
- Approval carry after a changed patch would violate the exact-bind wall. The approved-route test must prove stable patch identity and must separately prove changed identity refuses.
- A test can damage live loop state if paths default. Every state path must be explicit, temporary, and asserted not to equal `/tmp/rick-loop-scheduled` or the real Hermes home.
- The shared fallback currently uses synchronous git operations. Tests must preserve existing bounded-call expectations and must not expand the scheduled pass beyond its 150-second limit.
- Updating `fixed_in` to a roadmap item or branch would be false evidence. Use the exact implementation PR number only after it exists.

## Evidence index

| Evidence | What it establishes | Checked |
|---|---|---|
| `scripts/rick-loop-doctor.mts:652-736` at `2b85714d9dd4ebd082cbc744150d896a380093b2` | Real gate-publish fallback and branch push | 2026-10-18 |
| `approved-resume-merge.ts:617-641` and `rebase-carry.ts:61-100` at the same commit | Real approved-gate route and shared fallback call | 2026-10-18 |
| `merge-main-fallback.ts:25-61` and `.test.ts:27-48` at the same commit | Shared implementation exists; PR-603 graph is helper-only | 2026-10-18 |
| `lessons/LESSONS.json:436-446` and `lessons.ts:115-132` at the same commit | Broad signature and line-based repeat counting | 2026-10-18 |
| [PR 611](https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/611) | Historical doctor lines, cause, and original fallback change | 2026-10-18 |
| [PR 603](https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/603) and [PR 597](https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/597) | Real close comments from the affected pull requests | 2026-10-18 |
