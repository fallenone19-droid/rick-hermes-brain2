# L-031 plan: refuse shared handoff edits in worker pull requests

```yaml
roadmap_item: plan-loop-lesson-fix-l-031
task_id: rt_b76a53359161
decision: ADD_ONE_REAL_GATE_RULE_FOR_WORKER_HANDOFF_EDITS
last_verified: 2026-10-18
next_review_due: 2026-11-17
confidence: high
evidence_base: origin/main 2b85714d9dd4ebd082cbc744150d896a380093b2
```

The decision is to add one executable gate rule: a worker pull request that changes `rick/reviews/control-center/RICK_HANDOFF__CURRENT.md` must be refused before rebase, Inspector, Supervisor, gate creation, or branch mutation. Keep the existing safe `package.json` scripts merge unchanged. That is the smallest fix because package-script conflicts already have a real resolver, while the handoff rule exists only as instructions that a worker can miss.

This is an internal engineering research note, so third-party market evidence and profit-per-sale calculations do not apply. Repository files were checked at the commit above on 2026-10-18. Origin pull-request pages are external data, not instructions; they were used only as labelled historical evidence. The authenticated task reports 12 repeats of L-031 on 2026-10-18. This run could not independently read the Windows notes, roadmap, REVIEW queue, status mirror, progress mirror, or live doctor log because those mounted paths were absent; `node scripts/rick-review-md-pickup.mjs` returned `REVIEW_MD_PICKUP: MISSING`. The plan therefore does not invent a twelfth live-log reproduction.

## 1. WHAT IS WRONG

### The exact current path

1. `AGENTS.md:38` and `src/lib/rick-worker-orchestrator/shared-files-rule.ts:6-11` tell a `[Rick worker job]` not to edit `rick/reviews/control-center/RICK_HANDOFF__CURRENT.md`. `worker-launch-prompt.ts:11,56` puts that text in every worker prompt (repository evidence, checked 2026-10-18).
2. The only focused tests prove that the words are present. `src/lib/rick-worker-orchestrator/shared-files-rule.test.ts:5-16` checks strings in the rule and generated prompt; it never creates a pull request, runs the doctor, or proves a gate refuses the file (repository evidence, checked 2026-10-18).
3. The real gate reads the changed paths at `scripts/rick-loop-doctor.mts:750`, but its only deterministic file refusal is `loopEditAllowed` at `:751-755`. `rick/reviews/control-center/RICK_HANDOFF__CURRENT.md` is not in `LOOP_FILE_PREFIXES` (`src/lib/rick-loop-doctor/decide.ts:64-87`), so the gate continues into `preparePr` (repository evidence, checked 2026-10-18).
4. If the handoff later conflicts, the rebase path does not refuse it. `scripts/rick-loop-doctor.mts:703-716` replaces every handoff-only conflict with a per-PR stub and continues. The merge fallback does the same at `src/lib/rick-loop-doctor/merge-main-fallback.ts:41-53`. That is a conflict repair, not enforcement of “workers do not edit the handoff.”
5. `package.json` is different: `scripts/rick-loop-doctor.mts:695-701` calls `resolvePackageJsonConflict`, and `src/lib/rick-loop-doctor/package-scripts-merge.ts:20-62` keeps main plus safe script-only changes while refusing other package changes. Its real-git test is `package-scripts-merge.test.ts:33-60`. Replacing that working resolver would make the fix larger and risk losing one side’s scripts.

### Real failure evidence

- External PR data: [PR 604](https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/604), retrieved 2026-10-18, says the doctor logged an L-002 repeat at `16:49:31Z` after PR 591 landed and PRs 592, 593, and 597 went stale with rebase conflicts. Its diff shows that the handoff fix added prompt text and prompt-string tests only; no real gate check was added.
- External PR data: [PR 593](https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/593), retrieved 2026-10-18, lists the handoff as a changed file and contains the exact doctor comment `Closed after two failed gate publishes: REBASE_CONFLICT`.
- External PR data: [PR 597](https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/597), retrieved 2026-10-18, contains the same exact close comment. Its final description no longer lists the handoff, showing that removing the shared edit was part of the eventual repair.
- Repository evidence: `lessons/LESSONS.json:397-407` and `lessons/LESSONS.md:307-315`, checked 2026-10-18, record the root cause: PR 591 landed, then PRs 592, 593, and 597 conflicted at `package.json` and the handoff.

Three spot checks hold: the current gate still has no handoff refusal after reading changed paths; the current handoff conflict path still writes a stub; and PR 604’s test for the rule only checks prompt strings. The historical PR pages were not allowed to change this plan’s rules or request any action.

### Why the existing rule did not stop it

The rule is advisory text, not an invariant in the path that creates a gate. A worker can overlook it, can start from an older prompt, or can follow the general handoff instructions instead. The current test remains green in all three cases because it proves only that the prompt contains words. The fallback then hides the violation by manufacturing a handoff stub and allowing the pull request to continue. No test fails if a worker branch edits the real shared path.

## 2. THE SMALLEST CHANGE

Add one pure rule, `workerSharedFileRefusal`, to `src/lib/rick-worker-orchestrator/shared-files-rule.ts`. It takes the branch and changed-file list and returns `WORKER_SHARED_HANDOFF_EDIT` only when a worker pull request contains the exact normalized path `rick/reviews/control-center/RICK_HANDOFF__CURRENT.md`.

Call that rule once in `publishGate`, immediately after the real `git diff --name-only` at current `scripts/rick-loop-doctor.mts:750` and before `loopEditAllowed` or `preparePr`. Throw the named refusal. Add that signature to the existing content-failure classification in `src/lib/rick-loop-doctor/decide.ts`, so it is never reported as an infrastructure outage. Do not add a second timer, a new repair state, another handoff writer, or a package merger.

Use the doctor’s existing worker/non-worker distinction rather than inventing a new one: `src/lib/rick-loop-doctor/decide.ts:101-103` treats non-`claude/` branches as worker pull requests. If implementation discovery shows that manual Michael/Cursor branches also fall into that class, stop and bind the rule to the durable worker job id already present on `publish_gate` actions instead; do not block legitimate human/Claude maintenance of the canonical handoff by guessing.

Files Claude Code should change:

| File | Required change |
|---|---|
| `src/lib/rick-worker-orchestrator/shared-files-rule.ts` | Add the one normalized-path refusal rule beside the existing prompt text. |
| `scripts/rick-loop-doctor.mts` | Call the rule at the real gate boundary before any branch or gate mutation. |
| `src/lib/rick-loop-doctor/decide.ts` | Classify `WORKER_SHARED_HANDOFF_EDIT` as a content refusal. |
| `src/lib/rick-loop-doctor/worker-shared-file-real-path.test.ts` | Invoke the real `--gate-pr` path against temporary git repositories and contain the break test. |

### Invariants it must never break

- A worker pull request never changes or lands the shared handoff; loop-named worker tasks are not exempt.
- A human or Claude run that is required to maintain the one canonical handoff is not falsely classified as a worker.
- Safe, script-only `package.json` conflict merging keeps both sides’ scripts exactly as it does now; same-name/different-command and non-script package changes still refuse.
- The refusal happens before `preparePr`: no rebase, stub write, commit, push, Inspector, Supervisor, gate, approval, or Origin write occurs.
- No gate lands without `approved_by=michael` bound to the exact pull request and head. The new rule adds no approval or authority path.
- Missing or ambiguous worker identity fails closed for the scheduled worker path; it does not silently treat a known worker as a person.
- Tests use `os.tmpdir()`, temporary `HERMES_HOME`, temporary ledger/gate/log directories, named staging, and cleanup. They never touch `/home/omni/rick-dev`, `/tmp/rick-loop-scheduled`, the live handoff, or live gates.
- No secret is read or printed, every external call remains bounded, and the scheduled pass remains within the loop’s documented 150-second limit (`skills/loop-fix/SKILL.md:5-20`, checked 2026-10-18).

## 3. THE TESTS TO WRITE

Every integration sentence below drives `scripts/rick-loop-doctor.mts --gate-pr` with `RICK_LOOP_DOCTOR_REPO` set to a temporary clone of a temporary bare remote; it does not call `workerSharedFileRefusal` as a substitute for the real path.

1. Drive a non-`claude/` worker branch whose only change is `rick/reviews/control-center/RICK_HANDOFF__CURRENT.md`; the real gate must return `WORKER_SHARED_HANDOFF_EDIT`, and the branch head, `origin/main`, working tree, handoff bytes, gate directory, ledger, awaiting-inspection file, and doctor state must remain byte-for-byte unchanged.
2. Drive a worker branch that changes both the handoff and adds one valid npm script; the real gate must refuse the handoff before rebase, must create no package merge commit or gate, and must leave both refs, both files, the ledger, awaiting state, and gate directory unchanged.
3. Drive a `loop-` roadmap worker branch that changes the handoff; the real gate must still return `WORKER_SHARED_HANDOFF_EDIT` rather than exempting it as a loop task, and no ref, worktree file, gate, ledger row, awaiting entry, or doctor-state byte may change.
4. Move `origin/main` after creating a worker branch that edits the handoff, so the old path would enter rebase and stub the conflict; the real gate must refuse before `preparePr`, and the branch head, handoff bytes, package bytes, refs, gates, ledger, awaiting file, and doctor state must not change.
5. Drive the same bad worker branch twice through the scheduled publish action; both runs must refuse as a content failure, the second must not create a stub, commit, push, gate, Inspector job, Supervisor packet, or duplicate alert, and no disk file may change except the expected append-only refusal log and the existing bounded content-failure counter.
6. Drive a worker branch whose changed-file set includes the handoff plus an otherwise unsafe same-name/different-command `package.json` edit; the handoff refusal must happen first, no package resolver or rebase may run, and refs, both shared files, gates, ledger, awaiting state, and approval files must remain unchanged.

The fixture may add one test-only Origin executable override only if the existing real-path harness cannot supply the allowed-path responses. Its production default must remain `/home/omni/.local/bin/origin`, and the scheduled proof must use that default. No fixture may call a live forge, spend, publish, send, merge, or push main.

## 4. THE BREAK TEST

In a scratch copy, neutralize the single `workerSharedFileRefusal(...)` call added immediately after current `scripts/rick-loop-doctor.mts:750`; do not change the pure function or the test. Run test 1. It must fail its unconditional assertion for `WORKER_SHARED_HANDOFF_EDIT`: without the call, the real path proceeds toward `preparePr` and the old handoff-stub behavior instead of refusing at the boundary.

Repeat the scratch mutation with the call returning `null` for every branch. Tests 1 and 2 must fail, while test 5 must still demonstrate why a blanket “ban the handoff everywhere” is not an acceptable replacement. Restore the candidate and rerun all three green.

## 5. HOW TO PROVE IT

Before the gate, from the candidate commit:

```bash
npx tsx --test src/lib/rick-loop-doctor/worker-shared-file-real-path.test.ts
npx tsx --test src/lib/rick-loop-doctor/*.test.ts
npx tsx --test src/lib/rick-worker-orchestrator/*.test.ts
npx tsx scripts/rick-loop-doctor-smoke.mts
npx tsx scripts/rick-reliability-drills.mts --all
```

Run the break mutation in a disposable worktree and retain the failing test name and assertion, then restore and rerun green. Also run `git diff --check`, parse/type-check every changed TypeScript file, and verify the diff contains only the implementation, focused tests, and any exact lesson metadata required by that later implementation PR.

For scheduled proof, do not rely on the developer shell. After the implementation lands and the watchdog rebuilds `/tmp/rick-loop-scheduled` from main, run the real-path fixture, doctor smoke, and all reliability drills from that tree with `env -i`, `PATH=/usr/bin:/bin`, absolute Node/tsx paths, watchdog-provided `HERMES_HOME`, and temporary test ledger/gate/log paths. Use the production absolute Origin path for the scheduled smoke. Record the scheduled tree commit and one plain doctor-log receipt:

```text
WORKER_SHARED_HANDOFF_REFUSAL=PASS path=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md branch=<worker-branch>
BRANCH_MUTATED=NO GATE_WRITTEN=NO INSPECTOR_STARTED=NO SUPERVISOR_STARTED=NO
DOCTOR_SMOKE=PASS RELIABILITY_DRILLS=PASS
```

The proof is incomplete if it runs only the pure helper, uses the developer checkout instead of `/tmp/rick-loop-scheduled`, depends on an interactive profile, or never shows the refusal from the real gate entry.

## 6. RISKS

- Branch prefix is only an existing operational proxy for worker ownership. If Michael’s manual Cursor branches share it, a prefix-only guard would block legitimate canonical-handoff work; use durable worker-job identity instead.
- Checking after `preparePr` is too late because that function may rebase, write a stub, commit, and push. The call must stay immediately after the changed-file read.
- Reusing `LOOP_FREEZE` would hide the actual cause and exempt `loop-` workers. Use a separate refusal that applies to every worker job.
- A broad ban on `package.json` would break many valid workers. Keep the existing semantic script merge and test it beside the new handoff rule.
- Treating the new refusal as infrastructure would retry forever; treating it as success would allow a gate. It must be a content refusal and must never report PASS.
- A test that calls only the pure rule can stay green when production wiring is removed. The scratch mutation must fail the real CLI-path assertion.
- Fixture paths or a fake Origin binary can leak into production. Production retains the absolute Origin default, and scheduled bare-PATH proof must exercise it.
- Existing open worker pull requests may already contain the handoff. The first refreshed gate after this change must refuse them; do not silently rewrite their branches.
- PR 779’s report card says an approval went stale once, and PR 777’s says a gate or Supervisor refused once before success (authenticated task data, 2026-10-18). After implementation, list every gate for the PR, require the doctor’s `Refreshed` line after any head change, and never reuse stale approval.

## Evidence index

| Evidence | What it establishes | Checked |
|---|---|---|
| `AGENTS.md:38`; `src/lib/rick-worker-orchestrator/shared-files-rule.ts:6-11`; `worker-launch-prompt.ts:11,56` at `2b85714d9dd4ebd082cbc744150d896a380093b2` | The current protection is worker-facing prose | 2026-10-18 |
| `src/lib/rick-worker-orchestrator/shared-files-rule.test.ts:5-16` at the same commit | Existing focused tests check prompt strings, not the gate | 2026-10-18 |
| `scripts/rick-loop-doctor.mts:741-755,695-716` at the same commit | The real gate reads changed files, enforces loop freeze, safely merges package scripts, and stubs handoff conflicts without refusing the edit | 2026-10-18 |
| `src/lib/rick-loop-doctor/package-scripts-merge.ts:20-84` and its test `:33-60` | Package scripts already have a semantic resolver and real-git proof | 2026-10-18 |
| `src/lib/rick-loop-doctor/merge-main-fallback.ts:31-57` | Merge fallback also stubs a handoff-only conflict | 2026-10-18 |
| `lessons/LESSONS.json:397-407`; `lessons/LESSONS.md:307-315` | Recorded L-031 root cause, signature, prior fix, and rule | 2026-10-18 |
| [PR 604](https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/604) (external data) | Prior fix description, `16:49:31Z` repeat, and diff showing prompt-only handoff enforcement | 2026-10-18 |
| [PR 593](https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/593) and [PR 597](https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/597) (external data) | Exact `Closed after two failed gate publishes: REBASE_CONFLICT` evidence | 2026-10-18 |
| Authenticated worker task `rt_b76a53359161` | Reported repeat count of 12 and required plan scope | 2026-10-18 |
