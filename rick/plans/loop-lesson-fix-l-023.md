# L-023 plan: never start the doctor from an incomplete scheduled tree

```yaml
roadmap_item: plan-loop-lesson-fix-l-023
task_id: rt_d3c9806f8063
decision: REFUSE_WITHOUT_A_COMPLETE_SCHEDULED_TREE
last_verified: 2026-10-18
next_review_due: 2026-11-17
confidence: high
evidence_base: origin/main 2b85714d9dd4ebd082cbc744150d896a380093b2
```

The decision is to add one fail-closed rule at the real watchdog execution boundary: the doctor may start only from a strictly verified snapshot of `origin/main`, either the new per-pass tree or the unchanged last-good tree; it must never fall back to the mutable repo checkout. This is the smallest change that closes the remaining L-023 gap. The first repair restored a missing file without proving why it vanished, and the later atomic-tree repair fixed the reproduced deletion race, but current main still leaves `RUN="$REPO"` when neither a new nor previous complete scheduled tree is available.

This is an internal engineering research note, not market research. Third-party market evidence, rankings, and profit-per-sale calculations do not apply. Every factual claim below points to repository code, history, or the authenticated task and was checked on 2026-10-18. The Windows handoff, roadmap, REVIEW queue, doctor log, and progress mirror were not mounted in this cloud run; `node scripts/rick-review-md-pickup.mjs --json` reported `"present":false`. Therefore the reported nine repeats and the historical log lines are identified as task/lesson evidence, not claimed as a new live reproduction.

## 1. WHAT IS WRONG

### The real path on current main

1. `RickPermanentWatchdog` runs `scripts/rick-watchdog-pass.sh`, which is responsible for building `/tmp/rick-loop-scheduled` and starting `scripts/rick-loop-doctor.mts` from that snapshot (`skills/loop-fix/SKILL.md:3-8`, checked 2026-10-18 at the commit above).
2. `tree_complete` treats a tree as complete when `git ls-files -d` reports no deleted tracked file and, for a fresh tree, `git ls-files -m` reports no modified tracked file (`scripts/rick-watchdog-pass.sh:90-95`). Those command substitutions do not distinguish “no output” from a failed `git` command, so a missing/corrupt index or failed `ls-files` can be read as complete.
3. The watchdog creates a per-pass worktree, tries `checkout -- .` after an incomplete result, rechecks it, and promotes it through an atomic symlink only if the recheck and syntax check pass (`scripts/rick-watchdog-pass.sh:219-240`). This is the correct atomic-tree protection and must remain.
4. If the new tree cannot be built or accepted, the watchdog tries the last-good linked tree (`scripts/rick-watchdog-pass.sh:242-248`). But `RUN` began as `$REPO` at line 74; if there is no complete previous tree, it remains `$REPO`.
5. The script then unconditionally prunes/syncs and reaches the doctor block (`scripts/rick-watchdog-pass.sh:250-304`). When `tsx` exists, lines 292-304 link dependencies, `cd "$RUN"`, set `RICK_REPO_ROOT="$RUN"`, and run the doctor. There is no final rule that refuses when `RUN="$REPO"` or when the selected scheduled tree became incomplete after selection.
6. `src/lib/rick-loop-doctor/watchdog-timeouts.test.ts:20-57` deliberately makes `worktree add` fail and asserts that the doctor still runs from the repo. That test preserves the fail-open fallback.

### Failure evidence

- L-023 records the exact signature `Cannot find module '/tmp/rick-loop-scheduled|working copy was missing files`, the observed missing file `control-center/lib/roadmap-order.js`, and the first fix in PR 555 (`lessons/LESSONS.json:293-303`, checked 2026-10-18).
- The first fix said the root cause was “Not proven” and only restored missing tracked files. Commit `4450702006dcff19dcb9688d187f5de82c12022a` added that restore at the then-current watchdog lines 81-86 and added only a source-text test.
- L-033 later records the reproduced cause: tests running the real watchdog deleted the fixed live folder while the doctor used it, producing missing imports at `2026-10-13 23:02Z` and `2026-10-15 17:40Z`; it explicitly says the tree was never shown to be a half-copied checkout (`lessons/LESSONS.json:423-431`).
- Commit `ad8fef709f61f9747c8012b97d38ec608844fc54` fixed that reproduced race by building a per-pass folder and atomically switching the stable link. Current `watchdog-tree.test.ts:59-72` proves normal complete trees are separate and the earlier tree is not deleted.
- The authenticated task says L-023 has accumulated nine repeats. This cloud run could not read the live `lessons-status.json` or doctor log, so the individual nine lines remain unavailable and are not invented here.

Three spot checks hold: current main still initializes `RUN` to the repo and can reach the doctor without selecting a scheduled tree; the timeout test requires that fallback to run; and the original L-023 test in `tmp-guard.test.ts:91-95` only searches source text for `ls-files -d` and `DOCTOR_TREE_INCOMPLETE`, so it can pass without driving the refusal.

### Why the existing rule did not stop it

The original rule was recovery, not a start condition: detect a deleted tracked file, try `checkout -- .`, then continue. It did not prove the cause and did not fail closed when Git itself could not verify the tree. The atomic-tree work correctly prevents one pass or test from deleting a running pass's folder, but it still permits `$REPO` as the final fallback and has no last check immediately before the doctor starts. The source-text test also does not run the watchdog with an incomplete tree, so removing or bypassing the behavior need not fail a test. A note and a grep assertion therefore could not enforce “the doctor only runs from a complete scheduled snapshot.”

## 2. THE SMALLEST CHANGE

Implement one rule in `scripts/rick-watchdog-pass.sh`: **select and verify one scheduled snapshot, or refuse the doctor step**.

Keep `tree_complete` as the single verifier, but make it strict: the directory must exist, both bounded `git ls-files` commands must succeed, deleted tracked files must be empty, and fresh-tree modified tracked files must be empty. After new-tree selection or last-good selection, call that verifier once more at the execution boundary. If `RUN` is still `$REPO`, resolves outside the scheduled-tree family, or fails verification, set the pass to `FAIL`, emit one plain `DOCTOR_TREE_INCOMPLETE=refused`/doctor-log record, do not enter the doctor block, and write the normal FAIL heartbeat. Do not add another timer, repair path, or background process.

Files for the later Claude Code loop implementation:

| File | Required change |
|---|---|
| `scripts/rick-watchdog-pass.sh` | Make `tree_complete` fail closed on verifier errors and add the one final scheduled-tree-only refusal before the doctor invocation. |
| `src/lib/rick-loop-doctor/watchdog-tree.test.ts` | Drive the real shell script through missing-file, verifier-failure, last-good, and final-boundary cases. |
| `src/lib/rick-loop-doctor/watchdog-timeouts.test.ts` | Replace the no-tree fallback expectation with refusal; retain timeout and heartbeat assertions. |
| `src/lib/rick-loop-doctor/tmp-guard.test.ts` | Remove the source-grep L-023 test once the real-path tests cover the rule. |
| `lessons/LESSONS.json` and generated `lessons/LESSONS.md` | Record the implementation PR in `fixed_in`, state the proven L-033 cause rather than the disproven fresh-checkout theory, and narrow the signature so historical/self-diagnostic lines do not keep incrementing L-023. |

### Invariants it must never break

- The stable scheduled-tree link changes only after a complete new tree and syntax check pass; a rejected tree never replaces the last-good link.
- A complete last-good snapshot may keep Rick running when fetch, worktree creation, restore, or syntax validation fails; an unverified repo checkout may not.
- No failure may be reported as PASS. A missing tree, missing file, failed verifier, corrupt worktree metadata, or unavailable Git refuses the doctor step and produces a FAIL heartbeat.
- The scheduled pass lock, 150-second doctor limit, bounded external calls, atomic link swap, old-tree retention, and orphan-doctor protection remain intact.
- Tests use `os.tmpdir()`, temporary `HERMES_HOME`, a temporary scheduled-tree path, and cleanup; no test touches `/tmp/rick-loop-scheduled` or Michael's live ledger, gates, logs, or repo.
- No gate, approval, merge, publish, spend, send, secret, or credential behavior changes.
- Nothing deletes a tree that a running doctor may use, and no cleanup broadens beyond the existing per-pass tree family.

## 3. THE TESTS TO WRITE

Every test below must spawn the real `bash scripts/rick-watchdog-pass.sh` entry point with a temporary real Git origin/clone, temporary `HERMES_HOME`, temporary lock and scheduled-tree path, and a fake local `tsx` that only records whether it ran; no test may call `tree_complete` directly.

1. Drive the real path with a Git shim that delegates to real Git, deletes `control-center/lib/roadmap-order.js` immediately after `worktree add`, and makes the restore fail; with no last-good link, the pass must refuse, `tsx` must not run, no stable link may be created, and the source repo, ledger fixture, and gate fixture must remain byte-for-byte unchanged.
2. Drive the same missing tracked file while allowing `checkout -- .` to restore it; the doctor must run once from the complete per-pass tree, the stable link must name that tree, and the source repo, ledger fixture, and gate fixture must not change.
3. Seed a complete last-good linked tree, then give the real path an incomplete new tree whose restore fails; the bad tree must be refused and removed, the doctor must run once from the old complete tree, and the link target and every byte in the old tree, ledger, and gates must remain unchanged.
4. Make `git ls-files` fail after a worktree is created; the verifier must treat the error as incomplete, refuse the doctor, leave the stable link and source repo unchanged, and write only the expected diagnostics and FAIL heartbeat under the temporary Hermes home.
5. Make `worktree add` fail with no last-good tree, using the real timeout-test path; the pass must refuse instead of running from `$REPO`, and no tracked repo file, ledger file, gate file, or scheduled link may change.
6. Delete a tracked file after the new tree is promoted but before the final execution-boundary check by using a deterministic Git-shim call at that point; the final check must refuse before `tsx`, preserve the last-good link target for diagnosis, and leave the repo, ledger, and gates unchanged.
7. Give the real path a malformed stable link and separately a previous tree with corrupt worktree metadata; both inputs must refuse without `tsx`, without replacing the link, and without changing repo, ledger, or gate files.
8. Run two normal passes against complete trees; both must run from distinct per-pass snapshots, the second pass must not modify or remove the first while it is within the keep window, and neither may run from `$REPO`.

The permitted disk changes in refusal tests are only the temporary candidate-tree cleanup, watchdog log/alert diagnostics, and FAIL heartbeat required by the pass. Assertions on “unchanged” files must compare saved bytes and refs before and after, not only check that the paths still exist.

## 4. THE BREAK TEST

The implementation must place the final `tree_complete "$RUN"` plus scheduled-path refusal immediately before the current doctor block at `scripts/rick-watchdog-pass.sh:287`. In a scratch copy, remove or neutralise that final refusal while leaving tree construction unchanged. Run test 6 above. It must fail unconditionally because the fake `tsx` records `DOCTOR_RAN` from a tree whose tracked file was deleted; with the rule present, `tsx` is never invoked and the heartbeat is FAIL.

Also neutralise the error check inside strict `tree_complete` so a failed `git ls-files` looks empty, then run test 4. It must fail on the unexpected doctor invocation. If either mutation remains green, the real path is not proven.

## 5. HOW TO PROVE IT

Before gating the implementation commit, run:

```bash
bash -n scripts/rick-watchdog-pass.sh
npx tsx --test src/lib/rick-loop-doctor/watchdog-tree.test.ts
npx tsx --test src/lib/rick-loop-doctor/watchdog-timeouts.test.ts
npx tsx --test src/lib/rick-loop-doctor/watchdog-lock.test.ts
npx tsx --test src/lib/rick-loop-doctor/watchdog-sync.test.ts
npx tsx --test src/lib/rick-loop-doctor/tmp-guard.test.ts
npx tsx --test src/lib/rick-loop-doctor/*.test.ts
npx tsx scripts/rick-loop-doctor-smoke.mts
npx tsx scripts/rick-reliability-drills.mts --all
npx tsx scripts/rick-lessons-render.mts --check
```

Run both break mutations in a disposable copy and retain the failing test names/assertions, then restore the candidate and rerun those tests green. Run `git diff --check` and verify the final diff contains only the implementation, its real-path tests, and the lesson files named above.

For pre-land scheduled-shape proof, invoke the real watchdog script from an isolated fixture under `env -i` with `PATH=/usr/bin:/bin`, absolute Bash/Node/tsx paths, temporary `HERMES_HOME`, temporary lock, temporary scheduled-tree path, and no interactive profile. The fixture must show both a normal complete-tree pass and an incomplete-tree refusal while proving the fake doctor did not run for the refusal.

After the implementation lands and `/tmp/rick-loop-scheduled` points at that main commit, run one controlled scheduled pass with the real watchdog environment and bare PATH. Record the scheduled-tree commit and these proof lines in the doctor log or equivalent receipt: a complete case has `DOCTOR_TREE=origin/main <per-pass-path>` before `STEP_START=doctor`; an incomplete/no-last-good case has `DOCTOR_TREE_INCOMPLETE=refused`, no `STEP_START=doctor`, `HEARTBEAT=FAIL`, and the source checkout path is never reported as the doctor root. Then run the watchdog/tree smokes and all reliability drills from that scheduled tree. A developer-shell pass alone does not satisfy L-044.

## 6. RISKS

- Refusing the repo fallback can stop one pass during a cold start when no last-good tree exists. That is intentional fail-closed behavior; the next pass can recover after Git works, and Michael receives the existing stopped-doctor alert after repeated failures.
- The existing hung-fetch test expects the doctor to run even when worktree creation fails. It must distinguish “fetch failed but a complete last-good tree exists” (run last-good) from “no verified tree exists” (refuse), or availability will be tested at the expense of integrity.
- A check before process start cannot prevent a malicious or unrelated process from deleting a file one nanosecond later. The atomic per-pass tree and test isolation remove the known writers; the final check closes the script's own selection gap. Stronger filesystem immutability would be a separate, larger change.
- Git command failure currently looks like empty output. Capturing status incorrectly through a pipeline or command substitution could preserve that bug; tests must force nonzero `ls-files` and observe refusal.
- Resolving paths incorrectly can reject the valid stable symlink or accept `$REPO`. Compare canonical paths against the configured `LINK` target/per-pass family, not a hardcoded `/tmp` prefix, so tests and non-default repos stay isolated.
- Removing a rejected worktree must remain bounded and must never remove the linked last-good tree or a tree still used by another doctor.
- Narrowing L-023's signature must not hide genuine missing-module failures. Keep the exact scheduled-tree missing-file diagnostic under L-023, while generic `Cannot find module` and the reproduced concurrent-deletion history remain attributable to L-033.

## Evidence index

| Evidence | What it establishes | Checked |
|---|---|---|
| `skills/loop-fix/SKILL.md:3-29` at `2b85714d9dd4ebd082cbc744150d896a380093b2` | Scheduled architecture, fail-closed invariant, real-path and scheduled-proof requirements | 2026-10-18 |
| `scripts/rick-watchdog-pass.sh:71-95, 210-250, 287-309` at the same commit | Completeness check, atomic promotion, repo fallback, doctor invocation, and post-run-only check | 2026-10-18 |
| `src/lib/rick-loop-doctor/watchdog-tree.test.ts:13-72` at the same commit | Real-script fixture proves normal atomic trees but does not inject an incomplete candidate | 2026-10-18 |
| `src/lib/rick-loop-doctor/watchdog-timeouts.test.ts:20-57` at the same commit | Existing test requires the fail-open repo fallback when no worktree exists | 2026-10-18 |
| `src/lib/rick-loop-doctor/tmp-guard.test.ts:91-95` at the same commit | Existing L-023 check is source matching, not a real-path behavior test | 2026-10-18 |
| `lessons/LESSONS.json:293-303, 423-431` at the same commit | Original unproven L-023 theory and later reproduced L-033 deletion race/log timestamps | 2026-10-18 |
| Git commits `4450702006dcff19dcb9688d187f5de82c12022a` and `ad8fef709f61f9747c8012b97d38ec608844fc54` | Original restore-only fix and later atomic-tree root-cause fix | 2026-10-18 |
