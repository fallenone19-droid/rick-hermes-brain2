# L-013 plan: prove a target commit's new instruction script installs in one sync

```yaml
roadmap_item: plan-loop-lesson-fix-l-013
task_id: rt_ad56ac05d1bc
decision: KEEP_THE_EXISTING_TARGET_COMMIT_RECONCILE_AND_ADD_REAL_ONE_PASS_PROOF
last_verified: 2026-10-18
next_review_due: 2026-11-17
confidence: medium
evidence_base: origin/main 353ff5fb8b555eb0d94cd654699749a15fb1cea3
```

The decision is **not to add a third install list**. Current `origin/main` already has both production repairs: the installed bootstrapper reads the target commit's declarations and adds missing files to staging, then the staged installer adds every instruction-list entry to its copy pack. What is still wrong is the proof: one test runs only the reconcile helper and is skipped without Windows PowerShell, while the installer test only searches source text. The smallest durable change is one executable rule: **an older installed bootstrapper must install a valid script named only by the target commit's `RICK_INSTRUCTION_SCRIPTS.txt` into both destination folders in its first full sync, or fail closed without writing a success stamp**. Add a real-entry regression test for that rule; change production only if the test first reproduces a defect. Confidence: high on the mounted code and history, low on whether the authenticated count of six contains a post-fix runtime failure because the six live log lines were unavailable.

This is an internal engineering research note. Repository code and history were checked on 2026-10-18. The Windows session notes, roadmap, REVIEW queue, scheduled doctor log, `STATUS.txt`, and `PROGRESS.txt` were not mounted in this cloud worker; `node scripts/rick-review-md-pickup.mjs` returned `REVIEW_MD_PICKUP: MISSING`. The task's six-repeat count is therefore authenticated task data, not six independently verified failures. Third-party market evidence and profit per sale do not apply to an internal install-loop repair.

## 1. WHAT IS WRONG

### The real path and exact lines

1. `scripts/rick-canonical-sync.ps1:151-159` states the old-bootstrapper problem. `Get-RickDeclaredScriptNames` at lines 161-186 reads the staged target's instruction list and staged installer pack, accepting plain file names only. `Invoke-RickReconcileStaging` at lines 189-237 probes the selected commit and archives missing declared files from that same commit. (source: repository commit above, checked 2026-10-18; confidence: high)
2. The real bootstrap path extracts the old fixed archive, then calls the reconcile at `scripts/rick-canonical-sync.ps1:490-496`, before payload hashes at lines 509 onward. It invokes the staged target's `sync-hermes.ps1` at lines 537-555 and prints `SYNC_RESULT = PASS` only at line 558. (same source/date; confidence: high)
3. The staged installer builds `$hermesPollPack` at `scripts/sync-hermes.ps1:797-837`, then lines 838-849 append every valid name in the target commit's `scripts\RICK_INSTRUCTION_SCRIPTS.txt`. Lines 852-879 copy that resulting pack to Desktop and Hermes, and lines 881-900 refuse `INSTRUCTION_SCRIPT_NOT_INSTALLED` if an instruction script is absent from source or either destination. The real call to this function is at lines 1169-1177. (same source/date; confidence: high)
4. `src/lib/rick-loop-doctor/canonical-sync-reconcile.test.ts:67-88` executes only `-ReconcileSelfTest`, not the complete canonical-sync-to-installer path, and both behavior tests are skipped when `powershell.exe` is unavailable. Its fixture at lines 27-46 also adds the dummy to both the instruction list and literal installer pack, so it does not reproduce PR 560's “instruction list only” case. Lines 90-97 merely compare source-text positions. (same source/date; confidence: high)
5. `src/lib/rick-loop-doctor/instruction-scripts.test.ts:31-40` does not execute the installer. It checks that the source text contains the append statement between the pack declaration and copy loop. Removing the real function call, making the append conditional unreachable, or breaking destination copies can leave this test green. (same source/date; confidence: high)

### The real failure evidence

- Commit `d9e4f8b33af9c7f71c6c8d139dfe2105d136babb` records three first-half failures at 21:19Z, 22:05Z, and 22:36Z: the already-installed bootstrapper exported its own old allowlist, so a script newly declared by the target commit was missing from staging and the install blocked “one sync late” until Michael ran a second sync. That commit is the PR 552 staging repair named by L-013. (source: git commit message and diff, checked 2026-10-18; confidence: high)
- Commit `7579eb62c2bb03600d11bbff5661ee93ff3dd21d` records the second half: PR 560's script was staged after PR 552, but `sync-hermes.ps1` still copied only its built-in pack and blocked with `INSTRUCTION_SCRIPT_NOT_INSTALLED`. It added the target instruction-list extension now at lines 838-849. (source: git commit message and diff, checked 2026-10-18; confidence: high)
- `lessons/LESSONS.json:163-173` records the same two-stage cause, visible signatures `CANONICAL_SYNC_FAILED|one sync late|SYNC_RESULT=FAIL`, and the rule that the target commit controls the export/install declaration. (source: repository commit above, checked 2026-10-18; confidence: high)

### Why the existing rule did not stop it

The written same-PR rule was advice, not an executable invariant. PR 552 repaired staging and tested its helper, but did not drive the next installer step; PR 560 then exposed that second list. The later production repair dynamically joins the target instruction list into the installer pack, but its regression is source-text inspection. No current test starts with an older bootstrapper, puts a new script **only** in the target instruction list, runs the complete entry point once, and reads both installed files from disk. Therefore the code appears repaired, but either production call can regress without a test observing the real outcome. Three spot checks held: the reconcile call is before hashing, the pack extension is before copying, and the final verification checks both destinations.

The exact six repeat lines remain unknown. Before changing production, Claude Code must read the scheduled doctor/sync log and `lessons-hits.json`. If all six predate commit `7579eb62`, this is a proof-hardening task, not evidence that current production is broken. If any later line shows a different cause, revise this plan from that runtime evidence rather than guessing.

## 2. THE SMALLEST CHANGE

Enforce one rule in a real-path regression: **the selected target commit is the sole declaration source for a one-pass install, even when the installed bootstrapper predates the new script**.

| File | Required implementation change |
|---|---|
| `src/lib/rick-loop-doctor/canonical-sync-reconcile.test.ts` | Replace or extend the helper-only fixture with a Windows sandbox that runs the actual `scripts/rick-canonical-sync.ps1` entry point once, using an older bootstrapper and a target commit whose dummy exists and is named only in `RICK_INSTRUCTION_SCRIPTS.txt`; read the two installed copies and success stamp from disk. |
| `scripts/rick-canonical-sync.ps1` | No planned production edit. Keep the target-commit reconcile call at current lines 492-496. Edit only in a separate authorized `loop-` implementation task if the real-path test proves a defect. |
| `scripts/sync-hermes.ps1` | No planned production edit. Keep the target-list-to-pack rule at current lines 841-849 and destination verification at lines 881-900. Edit only if the failing real-path reproduction requires it. |

The two scripts and `src/lib/rick-loop-doctor/` are protected loop paths. This worker plan changes none of them; the implementation must be a Claude Code `loop-` PR with a RED gate.

The invariants that must never break are:

- only files present in the exact selected target commit may be staged or installed; no working-tree, Desktop, stale bootstrapper, absolute path, parent path, or symlink target outside the staged tree may become a source;
- a missing, malformed, or unexportable declaration refuses before `SYNC_RESULT = PASS`; it never invents a file or retains a previous destination file as proof;
- success means the source bytes equal both Desktop and `%LOCALAPPDATA%\hermes\scripts` bytes in the same first run, and the installed commit stamp names the selected commit;
- all test roots use `os.tmpdir()` plus a Windows temp equivalent, with isolated `LOCALAPPDATA`, runtime, remote, repo, staging, and logs; they are removed afterward and never touch Michael's real Desktop, Hermes home, `/home/omni/rick-dev`, or `/tmp/rick-loop-scheduled`;
- the installer remains destination-only, ASCII/PowerShell 5.1 safe, and fail closed; it does not fetch from Desktop, expose secrets, publish, spend, send, merge, approve, or change `main`;
- the installed bootstrapper may be old, but the exported list, staged installer, script bytes, hashes, and installed commit all come from the one selected target commit.

## 3. THE TESTS TO WRITE

Each sentence is one test and must spawn the real `scripts/rick-canonical-sync.ps1` entry point, which in turn must invoke the real staged `sync-hermes.ps1`; calling `Invoke-RickReconcileStaging` or `Sync-ControlCenterFromStaging` directly does not count.

1. Drive one full sync from an installed bootstrapper whose built-in archive and pack know only `old-tool.ps1`, against a target commit that adds `dummy-new-tool.ps1` only to `scripts/RICK_INSTRUCTION_SCRIPTS.txt`; the run must report one reconcile addition and `SYNC_RESULT = PASS`, both sandbox Desktop and sandbox Hermes copies must equal the target commit's bytes, the installed stamp must equal the target commit, and the remote `main`, source repo, old bootstrapper fixture, files outside the sandbox, and any pre-existing unrelated destination files must not change.
2. Drive the same real path with `dummy-new-tool.ps1` named by the target instruction list but absent from the target commit; the run must refuse with a named missing-declaration/install reason, must not print `SYNC_RESULT = PASS` or write/update the success and installed-commit stamps, and must not change the remote refs, source repo, old bootstrapper, outside canary, or unrelated destination files.
3. Drive the real path separately with an absolute name, a `..` name, slash and backslash subpaths, and a staged symlink whose target is a secret canary outside the sandbox; every case must refuse, must not read/copy the canary into either destination, must not write success stamps, and must leave all files outside the sandbox byte-for-byte unchanged.
4. Drive the valid one-list-only case under a bare scheduled PATH with the required executables addressed exactly as the watchdog does; a missing `git`, `tar`, `wslpath`, or PowerShell dependency must refuse rather than skip or pass, and no destination, success stamp, source ref, or outside file may change.
5. Seed stale `dummy-new-tool.ps1` bytes in both sandbox destinations, then run a valid target commit with different bytes; both copies must be replaced with the target bytes in the first run, hashes and commit stamp must match that commit, and unrelated files and refs must not change.
6. Run the valid case a second time only after test 1 has proved the first run; the second run must be idempotent, but its pass must not be used to excuse a first-run failure, and it must not alter refs, source files, outside files, or unrelated destination bytes.

If the full existing installer cannot be sandboxed because an unrelated live side effect has no override, stop and name that exact call. Do not downgrade these to a helper test or run against Michael's live paths.

## 4. THE BREAK TEST

Use two disposable scratch copies because the historical failure had two independent halves:

| Scratch mutation | Test that must fail and the observed assertion |
|---|---|
| Remove or neutralize the real reconcile call currently at `scripts/rick-canonical-sync.ps1:492` | Test 1 must fail on its **first-run** assertions: no `RECONCILE_ADDED=scripts/dummy-new-tool.ps1`, no target bytes in either destination, and no valid success stamp. |
| Remove or neutralize `$hermesPollPack += $packExtra` currently at `scripts/sync-hermes.ps1:847` | Test 1 must fail because staging contains the dummy but neither destination can satisfy the real installed-file assertion and the run must not pass. |

Restore each line and rerun test 1 green. These mutations map to what the assertion actually reads from disk. The current source-position tests are not the break test, and no assertion may sit behind “if the copy happened.”

## 5. HOW TO PROVE IT

From the implementation candidate, run the focused real-path suite first, then the existing loop coverage:

```bash
npx tsx --test src/lib/rick-loop-doctor/canonical-sync-reconcile.test.ts
npx tsx --test src/lib/rick-loop-doctor/instruction-scripts.test.ts
npx tsx --test src/lib/rick-loop-doctor/*.test.ts
npx tsx scripts/rick-loop-doctor-smoke.mts
npx tsx scripts/rick-reliability-drills.mts --all
```

Keep the two mutation failures with the failed assertion names, restore the candidate, and rerun green. Run the PowerShell 5.1 parser/ASCII checks for both sync scripts, `git diff --check`, and confirm only the authorized implementation files changed.

For scheduled proof, wait for the candidate to exist in the actual `/tmp/rick-loop-scheduled` tree and identify its commit. Run the test with the scheduled watchdog environment, `env -i`, bare `PATH=/usr/bin:/bin`, absolute executable paths, and all writable roots redirected to the sandbox. Record the scheduled-tree commit, old-bootstrapper commit, target commit, `RECONCILE_ADDED` line, first-run `SYNC_RESULT`, both destination hashes, installed stamp, malformed-input refusal, missing-tool refusal, focused suite, doctor smoke, and all-drills result in the doctor log or equivalent receipt. A developer-shell run, a skipped PowerShell test, or a second sync is not proof.

## 6. RISKS

- The six repeats may all be historical, so changing working production without reading their timestamps could create a new outage. Start with the real-path test.
- A “real” test that enters only `-ReconcileSelfTest` repeats the current gap; it never proves the staged installer copied the file.
- Running the full installer without complete path isolation can overwrite Michael's Desktop or Hermes files. Assert every writable root is inside the test sandbox before spawning.
- The full installer has unrelated post-install checks. A minimal fixture may fail before reaching this behavior; include the real required staged shape and do not bypass the instruction-script path.
- A second run can conceal the exact one-sync defect. Test 1 must inspect disk immediately after the first process exits.
- Accepting path separators or links could turn a manifest into an outside-file reader. Refuse them and prove the outside canary never appears in output or destinations.
- Failures after partial copies must never write the success/installed stamp. Tests should compare protected and unrelated bytes, while allowing only named sandbox diagnostics and staging artifacts.
- Bare PATH may make the current PowerShell test skip. Scheduled proof must treat a missing required executable as a refusal, not a green skip.

## Evidence index

| Evidence | What it establishes | Checked |
|---|---|---|
| `scripts/rick-canonical-sync.ps1:151-237, 490-558` at `353ff5fb8b555eb0d94cd654699749a15fb1cea3` | Target-commit declaration reader, reconcile, real installer call, and final PASS | 2026-10-18 |
| `scripts/sync-hermes.ps1:797-900, 1169-1177` at the same commit | Built-in pack, dynamic target-list extension, two destination copies, verification, and real call | 2026-10-18 |
| `canonical-sync-reconcile.test.ts:27-108` and `instruction-scripts.test.ts:11-40` | Existing fixture duplicates the declaration, behavior tests can skip, and installer proof is text-only | 2026-10-18 |
| Commit `d9e4f8b33af9c7f71c6c8d139dfe2105d136babb` | Three “one sync late” failures and the PR 552 staging repair | 2026-10-18 |
| Commit `7579eb62c2bb03600d11bbff5661ee93ff3dd21d` | PR 560's `INSTRUCTION_SCRIPT_NOT_INSTALLED` and the installer-side repair | 2026-10-18 |
| `lessons/LESSONS.json:163-173` | L-013 signature, two-part cause, fix, and rule | 2026-10-18 |

## Update log

| Date | What changed |
|---|---|
| 2026-10-18 | Initial research: traced both historical failures and both current production repairs, identified the skipped-helper/text-only proof gap, specified six full-entry sandbox tests, mapped each historical half to a disk-observing mutation test, and defined bare-PATH scheduled proof. |
