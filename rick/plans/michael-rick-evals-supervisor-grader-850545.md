---
title: Level 1 plan — evals supervisor grader (rethink)
type: plan
roadmap_item: plan-michael-rick-evals-supervisor-grader-850545
task_id: rt_3792f84f0ecb
area: rick-evals
last_verified: 2026-10-19
next_review_due: 2026-11-18
confidence: high for the repository design on origin/main 6e88dafaedb4260626d815bb093931d499cd1661; LOW for the unseen live calibration file; LOW for any OpenAI dollar price (the pricing page was not readable)
has_real_results: no
decision: DETERMINISTIC_ONLY_EVALS_SCORE
---

# Do not use the Supervisor or OpenAI Inspector as the evals grader

**Decision:** keep Rick's eval score on the existing deterministic graders in `src/lib/rick-evals/real-tasks.ts`. Do not build an OpenAI Inspector grader, a Development Supervisor grader, or any other LLM judge that writes `rick-evals/latest.json`. Claude Code's later build adds one function, `assertAllowedEvalsGrader`, and calls it from the real CLI (`scripts/rick-evals-run.mts`) before any model or paid call, and from `writeRickEvalReport` before any directory create or byte write. This file is the Level 1 plan `plansReady` looks for (`src/lib/rick-loop-doctor/trust-ladder.ts` lines 118–120, checked 2026-10-19). It is the only file this pull request adds.

This is an internal engineering research note, not a product listing, so there is no sale and no profit-per-sale figure. The money question is avoided OpenAI spend; section 7. Confidence: high on the design from the files cited below. The live calibration file was not mounted, so every conclusion about its rows is confidence **LOW**. Externally unverified prices are confidence **LOW** and are not used to rank.

`RickVault/07 Knowledge/Skills/rick-evals.md` remains the playbook (read 2026-10-19; `last_verified: 2026-10-16`, `next_review_due: 2027-01-14`). This plan does not replace it and does not add `rick-evals-research.md`. Merging the decision into that playbook's sections 2, 10 and Update log is part of the later **code** pull request (this job is one markdown file only).

Windows session notes, `ROADMAP.md`, `REVIEW.md`, `STATUS.txt`, and `PROGRESS.txt` were not mounted here. `node scripts/rick-review-md-pickup.mjs` was not run against a present REVIEW file. Nothing below treats those missing files as evidence.

## What this file is

Item `michael-rick-evals-supervisor-grader-850545` was queued as a code-feature (`skills/index.json` lines 351–352, checked 2026-10-19). Level 1 marked it **NEEDS RETHINK** because the OpenAI Inspector failed calibration against Claude. The original build would have used that Inspector (or the Development Supervisor, which is the same OpenAI key path) as a grader of eval answers. That is the wrong judge for a score that gates model switches.

## 1. WHAT IS WRONG

### The exact current path

Checked on origin/main `6e88dafaedb4260626d815bb093931d499cd1661` on 2026-10-19.

1. A model eval is started by `scripts/rick-evals-run.mts` (lines 36–55). It requires `--model`, builds `hermesCliRunner` or `ollamaRunner`, calls `runModelEvals`, then `writeRickEvalReport`. There is no `--grader` flag today. `--self-test` (lines 29–34) prints `RICK_EVALS_GRADER_SELF_TEST=` and exits before any write.
2. `runModelEvals` (`src/lib/rick-evals/model-run.ts` lines 37–79) first runs `graderSelfTest` (lines 20–34): each `REAL_TASKS` grader must score known-good 100 and known-bad under 60. Then it asks the model for each task and scores only `task.grade(output)` (line 46). The graders are hidden tests, countable outline/script rules, the copy-only buyer review, and a closed research-notes check (`src/lib/rick-evals/real-tasks.ts` lines 23–171). Six tasks are listed at lines 173–215.
3. `writeRickEvalReport` (`src/lib/rick-evals/persist.ts` lines 9–22) saves any report whose `runKind` is `model_run` and that has a `modelId` (the only refuse is line 11, error `rick_evals_only_model_runs_are_saved`). The next statement, line 13, is `fs.mkdirSync`. It does not ask who graded the checks. A supervisor-shaped `model_run` would become Health's score and the model-switch gate (`assertModelSwitchAllowed`, same file lines 105–124).
4. Separately, the OpenAI Inspector is chosen by `chooseInspector` (`src/lib/rick-inspector/openai-select.ts` lines 103–114). The bar is `CALIBRATION_NEEDED_AGREEMENT = 8` (line 18). Calibration is `scripts/rick-inspector-calibrate.mts`: it replays the last N Claude-graded PRs through `inspectBeforeGate(..., dryRun: true)` (line 71) and prints `CALIBRATION RESULT: ${agreed} of ${rows.length} agree (8 needed)` (line 88), then writes `rick-inspections/openai-calibration.json` (line 87) unless `--only` is set (lines 86–87).
5. Agreement is `verdictsAgree` (openai-select.ts lines 70–76): same pass/fail (A/B vs C/D/F) and grades within one letter. B vs C is a disagreement.

The loop-fix map (`skills/loop-fix/SKILL.md` lines 3–20, same commit) is the reference for what must not move: the scheduled watchdog builds `/tmp/rick-loop-scheduled` from origin/main and runs the doctor from that tree with `$REPO/node_modules/.bin/tsx` (`scripts/rick-watchdog-pass.sh` lines 2, 73, 243–250). Evals are not a doctor step. This plan does not add one.

### Failure evidence

- **Authenticated task text, not a file reading (2026-10-19).** The Level 1 title for `rt_3792f84f0ecb` says: "NEEDS RETHINK (the OpenAI Inspector failed calibration, 2 of 10 agree with Claude: decide the grader's design before building)." Confidence **high** that the task text contains that sentence. That sentence is not a copy of `openai-calibration.json`.
- **Unseen calibration rows. Confidence LOW.** The live file named by `openai-select.ts` lines 10 and 58 (`%LOCALAPPDATA%\hermes\rick-inspections\openai-calibration.json`, and the same path under `HERMES_HOME`) was not mounted. Looked under `/mnt/c/Users/falle/AppData/Local/hermes/rick-inspections/`, `/home/ubuntu/.hermes/`, and this repo: no file. The ten PR rows, the `at` timestamp, `passed`, `costUsd`, and whether `of` was 10 are unknown. Do not fill them in. **Route that raises this above LOW:** Michael opens that JSON, or the doctor log line `CALIBRATION RESULT:` from `rick-inspector-calibrate.mts` line 88, and the rows are pasted into the later code PR. Until then this conclusion stays **LOW** and is not used as a measured cost.
- **The product already treats "2 agree, not passed" as failed calibration, and the 24-hour test still picks OpenAI.** `src/lib/rick-inspector/openai-select.test.ts` line 104 (checked 2026-10-19) uses `calibration: { ...good, passed: false, agreed: 2 }` with `duringTest: true` and expects `brain: "openai"`. That fixture is not the live run. Confidence **high** that the code does this.
- **An LLM judge of model text repeats the failure that made evals a D.** The playbook says the first version graded its own sample answers and scored 100 for any model (`RickVault/07 Knowledge/Skills/rick-evals.md` line 22, checked 2026-10-19). This task's report card names PR 627 (D) as "self-graded fixtures, no model tested." Confidence **high** for the playbook sentence. The PR 627 diff was not re-opened in this worker; the report-card line is authenticated task evidence.
- **Inspector default is OFF.** `INSPECTOR_DEFAULTS.enabled` is `false` (`src/lib/rick-inspector/types.ts` line 66). `inspectBeforeGate` returns `{ kind: "off" }` at `src/lib/rick-inspector/gate.ts` line 101 when the flag is not exactly true. A calibration row with no verdict is `match: false` (`rick-inspector-calibrate.mts` lines 74–77). A result of 0 of 10 would fit "Inspector off." The task text says 2 of 10, which would mean some verdicts existed, but that reading of the live file is still **LOW** until the JSON is opened. Live `RICK_INSPECTOR.json` was not mounted.

### Why the existing rule did not stop it

The 8-of-10 rule lives only inside `chooseInspector` (openai-select.ts line 110). Three holes:

1. **Evals never call it.** `rick-evals-run.mts` and `runModelEvals` do not import `readCalibration` or `chooseInspector`. A supervisor grader wired into `task.grade` or into the CLI would spend and write scores with no 8-of-10 check.
2. **The 24-hour test overrides a failed calibration.** openai-select.ts lines 107–108 return OpenAI while `duringTest && testActive`, before line 110. Evals must not inherit that override.
3. **`writeRickEvalReport` only rejects the old keyword self-check** (`persist.ts` line 11). It does not reject an LLM judge. The playbook sentence "Graders are deterministic" (`rick-evals.md` line 34) is documentation, not a refuse. There is no test that passes a valid `model_run` whose grader is `supervisor` and then checks the bytes on disk.

The Development Supervisor (`src/lib/rick-development-supervisor/supervisor.ts`) is a protected-path PR reviewer. It is not an eval grader. Hooking evals through it would be a loop-file change this worker must not make.

## 2. THE SMALLEST CHANGE

One function, `assertAllowedEvalsGrader`, in `src/lib/rick-evals/persist.ts` (next to the only production writer). It accepts only the grader id `deterministic` (missing or empty counts as that, so existing `latest.json` files keep working). Any other id, including `supervisor`, `openai`, `openai-inspector`, `inspector`, `claude-inspector`, and `llm`, throws an error whose message is exactly `RICK_EVALS_REFUSED_GRADER=<id>` and writes nothing.

Call it from two places, both in the later **code** PR (not this docs PR):

| File | Required change |
|---|---|
| `scripts/rick-evals-run.mts` | Parse `--grader` (default `deterministic`). Call `assertAllowedEvalsGrader` **before** the `--model` requirement and **before** `hermesCliRunner` / `ollamaRunner`. On throw: print the `RICK_EVALS_REFUSED_GRADER=` line, exit **2** (not 1 — 1 is already used for a missing model and a failed model run), write no files. |
| `src/lib/rick-evals/persist.ts` | `writeRickEvalReport` calls the same function on `report.graderKind ?? "deterministic"` **before** line 13 `mkdirSync` and before either `writeFileSync`. A throw must leave the filesystem untouched. |
| `src/lib/rick-evals/types.ts` | Optional `graderKind?: "deterministic"` on `RickEvalReport`. |
| `src/lib/rick-evals/model-run.ts` | Stamp `graderKind: "deterministic"` on every `runModelEvals` report. Do not add a supervisor branch. Do not skip `graderSelfTest`. |
| `src/lib/rick-evals/supervisor-grader-refuse.test.ts` | New tests. CLI cases spawn `scripts/rick-evals-run.mts`. The writer case calls `writeRickEvalReport` from `persist.ts` (the real writer), never `assertAllowedEvalsGrader` by itself, and never searches the source text for a name. |
| `RickVault/07 Knowledge/Skills/rick-evals.md` | Merge: graders stay deterministic; Update-log row. Not in this plan PR. |

Do **not** import `openaiInspectorRunner`, `inspectBeforeGate`, `chooseInspector`, `reviewWithSupervisor`, or `loadSupervisorKey`. Do **not** edit protected inspector, supervisor, or loop files. Do **not** add a "when calibration passes, turn the LLM grader on" flag. Recalibrating the Inspector is a separate inspector task after a new 8-of-10 run; it does not unlock evals scoring.

The invariants that must never break (loop-fix pack, `skills/loop-fix/SKILL.md` lines 14–20, plus the evals callers already on main):

- fail closed: a bad grader id, a missing score file, a failed model call, or a broken `graderSelfTest` is a refuse, never a 100;
- eval scores on disk come only from `REAL_TASKS[].grade` on the model's own text;
- `writeRickEvalReport` still rejects `runKind !== "model_run"` with `rick_evals_only_model_runs_are_saved`, and still accepts a `model_run` whose grader is `deterministic` or omitted;
- `graderSelfTest` still runs before any model score (`model-run.ts` lines 39–41);
- no approval, gate, merge, publish, send, or Inspector brain choice changes;
- no secret is read or printed (the Supervisor key is never loaded);
- tests use `os.tmpdir()`, set `HERMES_HOME` to that folder, and delete it; they never touch `/tmp/rick-loop-scheduled` or the live Hermes home;
- no new npm dependency; no paid call in the refuse tests;
- nothing lands except through an APPROVED gate bound to the PR and commit. This plan does not merge.

## 3. THE TESTS TO WRITE

CLI tests spawn the real `scripts/rick-evals-run.mts` or the real `scripts/rick-evals-smoke.ts` with an absolute path, `HERMES_HOME` under `os.tmpdir()`, and a finite timeout. The writer test calls the real `writeRickEvalReport`. Do not import `assertAllowedEvalsGrader` as the thing under test. Do not assert that a file's text contains the function name: deleting the call and leaving the definition would still pass. Assertions are unconditional (L-039).

1. Spawn `scripts/rick-evals-run.mts --grader supervisor` with `HERMES_HOME` a new temp dir and no `--model`. It must exit **2**, stdout or stderr must contain the exact token `RICK_EVALS_REFUSED_GRADER=supervisor`, and it must not contain `FAIL: pass --model`. After the process ends, `HERMES_HOME/rick-evals` must not exist and `HERMES_HOME/rick-inspections/openai-usage.jsonl` must not exist. No file under that `HERMES_HOME` may have been created. (If the CLI call is removed, today's script prints `FAIL: pass --model` and exits 1.)
2. Same spawn with `--grader openai-inspector`, and separately `--grader inspector` and `--grader llm`. Each must exit 2, print `RICK_EVALS_REFUSED_GRADER=` with that id, and leave `rick-evals` absent.
3. Spawn `scripts/rick-evals-run.mts --self-test` with a temp `HERMES_HOME`. It must exit 0, print `RICK_EVALS_GRADER_SELF_TEST=PASS`, and must not create `rick-evals`.
4. Spawn `scripts/rick-evals-run.mts --grader deterministic --self-test`. Same as test 3: exit 0, self-test PASS, no `latest.json`.
5. Spawn `scripts/rick-evals-smoke.ts` (it makes its own temp dir at `scripts/rick-evals-smoke.ts` line 31 and does not need `HERMES_HOME`). It must print `=== rick-evals smoke PASS ===`. That is the legal deterministic write still working (good model 100, bad model under 40, Health names the model). If `writeRickEvalReport` started refusing `deterministic`, this smoke fails.
6. **Writer boundary (replaces the old whole-file name check).** In `supervisor-grader-refuse.test.ts`, call `writeRickEvalReport` from `src/lib/rick-evals/persist.ts`. Build the report with `runModelEvals` and `tableRunner` (no network), so it is a real `model_run` with a `modelId` that today's line 11 would accept, then set `graderKind: "supervisor"`. Use an isolated temp home from `os.tmpdir()`. The call must throw `RICK_EVALS_REFUSED_GRADER=supervisor` **before** creating any directory and **before** changing any byte. Cover both shapes, and both assertions are unconditional:
   - Empty home: after the throw, `path.join(home, "rick-evals")` does not exist (no `mkdirSync`).
   - Seeded home: write `rick-evals/latest.json` and `rick-evals/history/<fixed-name>.json` yourself with known bytes **before** the call. After the throw, both files are byte-for-byte the same, and the directory listing has no new file.
   - **Positive control, same test, a third temp home:** the same `runModelEvals` report with `graderKind: "deterministic"` must be written; `latest.json` and one history file exist and contain that `modelId`. Then call `writeRickEvalReport` again on that same home with `graderKind: "supervisor"`. It must throw `RICK_EVALS_REFUSED_GRADER=supervisor`, and the `latest.json` and history bytes from the deterministic write must be unchanged.
   Removing only the call inside `writeRickEvalReport`, while leaving `function assertAllowedEvalsGrader` in the file, must fail this test. A search of the file text for the name must not be used.

No test may start Ollama, Hermes, or OpenAI. No test may write to the real Hermes home or to `/tmp/rick-loop-scheduled`. Delete temp dirs in `after()` or `finally`.

## 4. THE BREAK TEST

Each mutation is made alone in a disposable scratch copy of the later code PR. The test named is the one whose assertion actually sees that mutation (L-039). M6 stays as the Inspector already verified it.

| Mutation in scratch | What it breaks | Test that must fail, and the assertion that fails |
|---|---|---|
| M1. Delete the `assertAllowedEvalsGrader(...)` call from `scripts/rick-evals-run.mts` (leave the function in persist.ts) | CLI refuse | Test 1: exit code is no longer 2; output matches `FAIL: pass --model` instead of `RICK_EVALS_REFUSED_GRADER=supervisor` |
| M2. Change `assertAllowedEvalsGrader` to `return` for every id (including `supervisor`) | the rule | Test 1: same as M1 — the CLI reaches the missing-model branch. Test 6 will also fail; test 1 is the mapped observation for M2 |
| M3. Delete only the `assertAllowedEvalsGrader(...)` call inside `writeRickEvalReport`. Leave the function definition in `persist.ts` | the disk boundary | Test 6: the rejection assertion fails (`writeRickEvalReport` does not throw `RICK_EVALS_REFUSED_GRADER=supervisor` for the valid `model_run` with `graderKind: "supervisor"`), and the disk-preservation assertion fails (a directory is created or `latest.json` / a history file changes bytes). A whole-file search for the identifier is not this test and would still pass |
| M4. Make `--grader supervisor` an alias of `deterministic` | the id list | Test 1: `RICK_EVALS_REFUSED_GRADER=supervisor` is missing; exit is 1 |
| M5. Change the refused exit code to 1 | distinguishable refuse | Test 1: `status === 2` fails |
| M6. Skip `graderSelfTest` inside `runModelEvals` (do not change this mapping) | "graders can fail" | Existing `model-run.test.ts` case "when the graders are broken the run gives no score" (`src/lib/rick-evals/model-run.test.ts` lines 63–74) fails. If that test were weakened, stop — do not land |

This docs PR has no code to mutate. The code PR runs M3 and M6 in scratch, records the failing assertion text, restores the file, and reruns green. M3's scratch edit must not delete the function definition.

## 5. HOW TO PROVE IT

The doctor does not run evals (`scripts/rick-watchdog-pass.sh` runs only `rick-loop-doctor.mts`). Do not add a doctor step in this change (protected files). L-044 proof is a post-landing run on the tree the scheduler actually built, with the scheduler's installed runner, under a bare PATH, with no package install. A throwaway worktree and `/usr/bin/npx --yes` are not that proof: the watchdog's header comment is "No npx" (`scripts/rick-watchdog-pass.sh` line 2), and its runner is `TSX="$REPO/node_modules/.bin/tsx"` (line 73).

### After the code has landed on main

1. Record the resolved tree and the commit. On the PC, `LINK` is `/tmp/rick-loop-scheduled` when `RICK_LOOP_DOCTOR_REPO` is unset or is `/home/omni/rick-dev` (`rick-watchdog-pass.sh` lines 81–84). `TREE=$(readlink -f /tmp/rick-loop-scheduled)`. `SHA=$(git -C "$TREE" rev-parse HEAD)`. Write both down. Continue only when `SHA` is the landed main commit. If the link is missing or the SHA is older, stop and say the scheduled tree is stale; do not substitute a hand-made worktree.
2. Resolve the runner the same way the watchdog does. `REPO=${RICK_LOOP_DOCTOR_REPO:-/home/omni/rick-dev}` and `TSX="$REPO/node_modules/.bin/tsx"`. The binary must already be executable. If it is missing, the verdict is `MISSING_DEP=tsx` (watchdog lines 310–313). Do not run `npx`, `npm install`, or `npx --yes`.
3. Isolate output. `TMP=$(mktemp -d)` and export `HERMES_HOME="$TMP"` for the eval commands only. Do not point `HERMES_HOME` at the live Hermes home. Do not write inside `$TREE`.
4. Bare PATH, no interactive profile, no package install. Save exit codes and output:

```bash
REPO="${RICK_LOOP_DOCTOR_REPO:-/home/omni/rick-dev}"
TREE="$(readlink -f /tmp/rick-loop-scheduled)"
SHA="$(git -C "$TREE" rev-parse HEAD)"
TSX="$REPO/node_modules/.bin/tsx"
TMP="$(mktemp -d)"
test -x "$TSX" || { echo "MISSING_DEP=tsx"; exit 1; }
printf 'TREE=%s\nSHA=%s\n' "$TREE" "$SHA" | tee "$TMP/proof.txt"
set +e
env -i PATH="/usr/bin:/bin" HOME="${HOME}" HERMES_HOME="$TMP" \
  "$TSX" --tsconfig "$TREE/tsconfig.json" "$TREE/scripts/rick-evals-run.mts" --grader supervisor \
  >"$TMP/refuse.out" 2>"$TMP/refuse.err"
echo "REFUSE_EXIT=$?" | tee -a "$TMP/proof.txt"
env -i PATH="/usr/bin:/bin" HOME="${HOME}" HERMES_HOME="$TMP" \
  "$TSX" --tsconfig "$TREE/tsconfig.json" "$TREE/scripts/rick-evals-run.mts" --self-test \
  >"$TMP/selftest.out" 2>"$TMP/selftest.err"
echo "SELFTEST_EXIT=$?" | tee -a "$TMP/proof.txt"
set -e
```

5. Retain, in `$TMP/proof.txt` plus the two output files: `TREE`, `SHA`, `REFUSE_EXIT` (must be 2), a line from `refuse.out` or `refuse.err` containing `RICK_EVALS_REFUSED_GRADER=supervisor`, `SELFTEST_EXIT` (must be 0), a line containing `RICK_EVALS_GRADER_SELF_TEST=PASS`, and a disk result. Disk result: `test ! -e "$TMP/rick-evals"` and record `DISK=unchanged` or `DISK=CHANGED`. Keep those files until they are quoted in the code PR. Then `rm -rf "$TMP"`.
6. From the same `TREE` and the same `TSX`, still with `env -i PATH="/usr/bin:/bin"` and a temp `HERMES_HOME`, and with no paid call, run:
   - `"$TSX" --tsconfig "$TREE/tsconfig.json" "$TREE/scripts/rick-evals-smoke.ts"` (eval smoke; expect `=== rick-evals smoke PASS ===`)
   - `"$TSX" --tsconfig "$TREE/tsconfig.json" --test "$TREE/src/lib/rick-evals/supervisor-grader-refuse.test.ts"` (refusal tests, including test 6)
   - `"$TSX" --tsconfig "$TREE/tsconfig.json" --test "$TREE/src/lib/rick-evals/model-run.test.ts"` (model-run tests, including the broken-graders case)
   - `PATH="/usr/bin:/bin" node --test "$TREE/control-center/test/rick-evals-health.test.js"` (Health tests)
7. Append one doctor-log line in the watchdog's format (`rick-watchdog-pass.sh` lines 20–22), and only that line, to the live `rick-loop-doctor/LOG.txt`: the UTC timestamp, then `EVALS_GRADER_REFUSE_PROOF tree=<TREE> sha=<SHA> refuse_exit=<n> selftest_exit=<n> disk=<unchanged|CHANGED>`. Do not start the doctor, do not edit loop files, and do not put secrets in the line.

`rick-loop-doctor-smoke` and `scripts/rick-reliability-drills.mts --all` are not required: no loop, Inspector, reaper, or guard file is edited. If the code PR touches a protected file, stop and split a `loop-` task.

This plan PR is docs only. `plansReady` becomes true when `rick/plans/michael-rick-evals-supervisor-grader-850545.md` is on main. That is not the L-044 proof of the refuse.

## 6. RISKS

- **Live calibration rows unseen (LOW).** The task text says 2 of 10. The JSON might be 2 of 2, or 2 of 9 with skips, or a different run. The design (do not grade evals with that judge) does not depend on the unread rows. Do not spend another calibration to "confirm" while building this refuse. The route to raise confidence is in section 1.
- **A third writer of `latest.json`.** Test 6 watches `writeRickEvalReport` only. Keep evals writers to `rick-evals-run.mts` plus that function. A new file that calls `fs.writeFileSync` on `latest.json` directly would bypass both calls.
- **Old `latest.json` has no `graderKind`.** Missing must mean deterministic. Treating missing as refuse would brick Health until every machine re-runs evals. Test 6's positive control covers an explicit `deterministic` id; the code PR should also write one report with the field omitted and show it still saves.
- **Inspector `duringTest` override stays.** Out of scope. Failed calibration still does not stop OpenAI inspecting PRs while the 24-hour test is on. That is an inspector/loop item.
- **People edit `src/lib/rick-development-supervisor/`.** Protected. This plan forbids it.
- **Paid shadow grading "just for logs".** Not in this change. A log that calls OpenAI is still spend. The first experiment is the refuse tests at $0.
- **Scheduled proof falls back to npx.** If `node_modules/.bin/tsx` is missing, record `MISSING_DEP=tsx` and stop. Installing a runner would not prove the scheduler's binary.
- **`env -i` hides `node`.** `tsx` is a `#!/usr/bin/env node` script. PATH is only `/usr/bin:/bin`, so resolution is `/usr/bin/node` if the machine has it. If that node is missing, record the failure. Do not add `/usr/local/bin` or a profile to make it pass.
- **Test 6's seeded files are created by the test, then the writer must not touch them.** If the assertion only checks "the directory exists", a writer that rewrites `latest.json` in place still passes. Compare bytes.

## 7. OUTSIDE EVIDENCE AND COST

No listing is recommended. Price, platform fee, cost to make, and profit per sale are not a product worksheet. The recommended option's judge cost is $0. The rejected option's OpenAI price was not readable, so no profit dollar is invented.

### Third-party method evidence (read on 2026-10-19)

Fetched and read: AWS Deep Dive Days, session SES104, "Evaluating Large Language Models: Practical Considerations and Open Challenges", Johannes Langer and Lukas Wenzel, © 2024 Amazon Web Services. URL opened: `https://d1ybtq23qyanx7.cloudfront.net/_assets/local/slides/GenAIDeepDive2024_SES104_Evaluating-Large-Language-Models.pdf`.

What that deck states, as a fact about the document (confidence **high** that these words are in the file; confidence **LOW** that a © 2024 vendor deck is current field consensus, because it is one source and older than a year):

- It lists evaluation methods that include exact matching, functional correctness (its example is a query checked against a reference answer), semantic similarity, human judgment, and LLM-as-a-judge. The cost-versus-meaningfulness chart is labelled "not drawn to scale", so it supplies no number.
- Its bias table, attributed on the slide to "Judging LLM-as-a-Judge with MT-Bench and Chatbot Arena", names position bias (mitigation: switch answer positions), verbosity bias (mitigation: similar length), and self-enhancement bias (mitigation: "Use different LLMs for generation and validation").

How this is used: Rick's code area already grades by running the function (`real-tasks.ts` hidden tests), which is the functional-correctness method on that slide, at $0. Using the OpenAI Inspector or the Supervisor as the eval grader would be the LLM-as-a-judge method, including the self-enhancement case the slide says to avoid when the same family both writes and grades. This plan goes further and uses no LLM grader, because the candidate judge is the one the task says failed agreement with Claude. The decision does not rest on a leaderboard score. The deck has no dollar figure and is not used as a price.

### Sources that were not readable (not used to rank)

- `https://arxiv.org/abs/2306.05685` (the paper the AWS slide names): WebFetch rejected, domain not on the allowlist, 2026-10-19. No agreement percentage from that paper is stated here. Confidence **LOW** on any claim that needs the paper. Route: open the arXiv abstract on a machine that can reach it.
- `https://platform.openai.com/docs/pricing` and `https://openai.com/api/pricing`: WebFetch rejected, 2026-10-19. `github.com`, `huggingface.co`, and `www.databricks.com` were also rejected. Confidence **LOW** on every external token price, including gpt-6.1-sol. Route: Michael opens the pricing page for the model id in `RICK_OPENAI_INSPECTOR.json` and records the three rates. Until then the repo table below is a code constant, not a verified bill.
- A Sacra PDF dated updated 2026-04-07 (`https://d17th0s7i8wl11.cloudfront.net/Open_AI_Sacra_Disclosure_Page_4_8_26_1_e99fea8e53.pdf`, fetched 2026-10-19) says API prices are "on the order of $0.03 per 1K tokens for GPT-4 and $0.002 per 1K tokens for GPT-3.5". That is not gpt-6.1-sol, it is an order-of-magnitude from a secondary disclosure, and it is **not used**.

### Figures that are in the repo (not external prices)

| Input | Figure | Source | Date | Confidence |
|---|---|---|---|---|
| Agreement bar | 8 of 10 | `openai-select.ts` line 18 | 2026-10-19 | high |
| Task text says the live result was 2 of 10 | the sentence in section 1 | authenticated task `rt_3792f84f0ecb` | 2026-10-19 | high that the task says it; **LOW** that the unseen JSON matches |
| Test cap default | $60 | `DEFAULT_OPENAI_SPEND_CAP_USD`, openai-select.ts line 19 | 2026-10-19 | high as a code default, not a measured spend |
| Calibration CLI budget default | $15 | `rick-inspector-calibrate.mts` line 24 | 2026-10-19 | high as a ceiling. It is not a measured bill |
| Code constant labelled as gpt-6.1-sol rates | 2 / 0.1 / 10 per 1M tokens | `openai-runner.ts` lines 23–26, comment "OpenAI's launch page" | 2026-10-19 | **LOW** as a price. The page was not readable. Not used to rank |
| Inspector tool budget | up to 90 turns | `openai-runner.ts` line 34 `MAX_TURNS` | 2026-10-19 | high as a limit in code |
| Deterministic eval judge cost | $0 | `real-tasks.ts` graders; no OpenAI client | 2026-10-19 | high |
| Tasks per eval run | 6 | `REAL_TASKS` in `real-tasks.ts` lines 173–215 | 2026-10-19 | high |

**Kill rule (the number 8 is the repo constant, not a market estimate):** do not spend OpenAI on judging eval answers while agreement is below `CALIBRATION_NEEDED_AGREEMENT`. The task text puts the named run below that bar. Confidence **LOW** on the unread rows does not raise the run up to 8. The refuse costs $0.

**First experiment:** land the refuse and tests 1–6, then the section 5 scheduled proof. Cost $0. No paid call. A later LLM shadow grader would be a new plan after a new calibration file with `passed: true` and `agreed >= 8`, plus a spend gate. This plan does not leave that switch in the tree.

**Profit worksheet for the recommended option:** sale price n/a, platform fee n/a, cost to judge one eval run $0 (deterministic graders, source above), profit per sale n/a. The rejected LLM grader has an unread price (confidence **LOW**); it is not given a made-up margin.

## 8. Spot-check (three claims opened in the files)

1. `CALIBRATION_NEEDED_AGREEMENT = 8` at `src/lib/rick-inspector/openai-select.ts:18` — opened 2026-10-19, holds.
2. `if (config.duringTest && opts.testActive) return { brain: "openai", ...}` at openai-select.ts:108 — opened 2026-10-19, holds; line 110 is after it.
3. `if (report.runKind !== "model_run" || !report.modelId) throw new Error("rick_evals_only_model_runs_are_saved")` at persist.ts:11, and `fs.mkdirSync` at line 13 — opened 2026-10-19, holds; no grader-id check before the mkdir.

## Update log

| Date | Who | Change | Why |
|---|---|---|---|
| 2026-10-19 | Cursor worker rt_3792f84f0ecb | Initial research note (Origin PR 818, graded C): deterministic-only eval scores; refuse supervisor/OpenAI graders | Task text: calibration 2 of 10; do not build that grader |
| 2026-10-19 | Cursor worker rt_3792f84f0ecb | Correction after the Inspector's C on PR 818. Test 6 is a behavioural `writeRickEvalReport` refusal of a valid `model_run` with `graderKind: "supervisor"`, on an isolated temp home, throwing `RICK_EVALS_REFUSED_GRADER=supervisor` before any directory or byte change, including seeded `latest.json` and history, plus a deterministic positive control. M3 names that rejection and disk-preservation assertion, not a file-name search. M6 is unchanged. Section 5 now records the resolved `/tmp/rick-loop-scheduled` tree and SHA after landing, runs the watchdog's installed `node_modules/.bin/tsx` under `PATH=/usr/bin:/bin` with no package install, isolates `HERMES_HOME`, and keeps exit codes, refusal output, self-test output, and disk results. Unseen calibration rows and unread OpenAI prices are labelled LOW, with the route to Michael's JSON or the `CALIBRATION RESULT` log line. Section 7 adds the AWS SES104 deck read the same day; the arXiv paper and the OpenAI pricing page stay unread and unused for ranking. | Inspector misses: test 6 could not see M3; the writer was never given a forbidden report; scheduled proof was a throwaway worktree plus `npx --yes`; unavailable data was not labelled LOW; section 7 had no verified outside source |
