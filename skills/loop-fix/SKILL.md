# Skill: loop-fix (the core machinery manual)

Item types: `loop-*`, `loop-repair-*`, `loop-lesson-fix-*`, and anything that changes Rick's own machinery. Core files: `scripts/rick-loop-doctor.mts`, `scripts/rick-watchdog-pass.sh`, `src/lib/rick-loop-doctor/`, `src/lib/rick-worker-orchestrator/`, `src/lib/rick-inspector/`, `src/lib/rick-discord-human-gate/` (the gates, the merger), the sync and install scripts, `scripts/outside-guard/`. These tasks run on Claude (Claude Code), never on a Cursor worker. Read this whole page before you touch a line: the hidden rules below were learned from outages.

## 1. How the parts connect (the map)
1. RETIRED 2026-12-22: the Windows tasks RickPermanentWatchdog, RickSentinel, RickGatesRefPoll, RickOutsideGuard and RickControllerWake_* are disabled; the doctor no longer runs on a schedule. Live: RickControlCenterKeepalive (restarts Rick on port 8788), RickNightlyBackup, RickSurviveReboots.
2. The pass builds a **snapshot of origin/main in `/tmp/rick-loop-scheduled`** and runs the **doctor** (`rick-loop-doctor.mts`) from it, with a hard 150 s limit. So a change goes live only when it LANDS on main, not when it is in `rick-dev`. A syntax check keeps the last good copy if the new one does not parse.
3. The doctor reads and writes the **ledger** (`rick-hermes-brain2/.hermes/development/ROADMAP_TASKS.json` and `worker-jobs/`; without the watchdog env it reads rick-dev's stale copy) and Michael's files in `%LOCALAPPDATA%\hermes\` (`RICK_PAUSE.json`, `RICK_NIGHT_SHIFT.json`, `RICK_INSPECTOR.json`, `rick-income-manager-launcher/STATE.json` = worker limit, daily cap, spend cap, 24 h hold).
4. Order inside a pass: **reap stuck jobs first** (deadline on every job record) -> release reservations -> compute clashes -> launch (one worker; Cursor job, type and estimated cost recorded). Loop and security tasks are parked for Claude and never launched on Cursor.
5. RETIRED 2026-12-22 (Rick lands like Morty): a worker's job is merged into `main` by `mainPublisher` (src/lib/rick-local-worker/publish.ts) and checked by the **self-edit guard** (syntax, tests, startup smoke; a failure reverts) and the **Inspector** (Claude Code headless, a background job, a real login probe and a circuit breaker; nothing passes uninspected), then the **Supervisor** (OpenAI, needs `bash -ic`), then the doctor publishes a **gate** (`rick-discord-human-gates/dhg_*.json`). A finished job waiting for the Inspector is parked (AWAITING_INSPECTION), holds no worker slot, and its task is DONE only when its gate exists.
6. RETIRED 2026-12-22: no gate, no approval click, no merger, no post-land sync. B or better from the Inspector is pushed to GitHub main and, for a critical file, Rick restarts to load it; below B is reverted and the chat is told why.
7. **The Windows outside guard** (`RickOutsideGuard.ps1`, pinned by SHA-256) restarts a dead doctor and sends the 8 AM "alive" line. Rick never edits it.

## 2. Invariants that can never break
- Nothing runs live before the Inspector graded it B or better (the self-edit guard reverts anything worse). Never force-push or rewrite `main`; never push code that failed its tests.
- **Fail closed.** A check that cannot run means "no", never "pass". A silent PASS on failure is an automatic FAIL (L-001).
- **Reaper first.** Every job carries a deadline on its own record; waiting for approval or inspection is not running.
- Protected loop files are `critical` to the self-edit guard: syntax, tests and a startup smoke before the Inspector sees them.
- Move, never delete. Never read or print `hermes\.env` or any key. No tool or file the loop needs may be assumed from your own shell (L-044).
- Nothing publishes, spends, sends or logs in while a switch says OFF.

## 3. Steps (small, separately testable)
1. **Read the task and the Inspector's notes (if a redo).** List every thing it asks. One invariant or one function per PR; if the task is bigger, split it and say how.
2. **Worktree off origin/main** (`git worktree add`), repo-local git identity (`git -c user.name=... -c user.email=...`: WSL has none), never work in the doctor's own tree.
3. **Write the failing test first** from the real path (the real route, the real ledger in a temp folder, the real file format), then the code. A test that calls a helper directly does not prove the wiring (L-040).
4. **Break test (mandatory):** in a scratch copy remove or neutralise the key line and confirm a test FAILS. Record which. If none fails, your tests cannot fail: fix them first.
5. **Run the loop's own smokes** for every loop file you changed (`rick-loop-doctor-smoke`, `tsx --test src/lib/rick-loop-doctor/*.test.ts`, the orchestrator tests, the drills: `npx tsx scripts/rick-reliability-drills.mts --all`). A smoke that fails on your change is yours (L-036); one that already fails on main must be named in the PR.
6. **Prove it in the SCHEDULED environment (L-044):** bare PATH, no interactive profile, `/tmp/rick-loop-scheduled`, the watchdog env. Show the doctor log line, not a hand run.
7. **New script a loop file imports -> install list** (L-001/L-013). New env, path or state file -> say where it lives and that a missing one fails closed.
8. **PR body:** what and why in plain words; a `## Files in this PR` table with every new file named (the Supervisor's scope check escalates unnamed new files); any scope explanation under its OWN `##` heading; `fixed_in` is the PR number; claim only what the diff shows and name known failing smokes.
9. **Land it:** commit on `main`, `git push origin main`, pull into `/home/omni/rick-canonical-runtime`, `cc-graceful-restart.sh`, check `/api/health`. (Pull requests, `origin pr create` and `--gate-pr` are retired.)
10. **Memory line + lesson** when the mistake is new (the third repeat becomes a RUBRIC line).

## 4. Gotchas (each is a real outage or a repeat)
- The scheduled tree is main, not your branch: your change is not live until it lands. A syntax error on main stops every pass (673: 35 minutes; the last-good copy now guards it).
- PowerShell 5.1: `2>$null` on a native command under `ErrorActionPreference=Stop` throws; `Start-Process -ArgumentList` joins without quotes; variable names are case-insensitive (`$inbox` overwrote `$Inbox`); a sandbox run of a script that can restart things must be unable to (it once restarted WSL).
- `pkill -f` / `pgrep -f` match your own shell: kill by PID.
- Test runs leak folders in the 7.8 GB `/tmp`; use `scripts/with-test-tmp.mjs`.
- Many control-center tests are flaky under load: re-run a failing file alone before blaming your change; but a failure that is the same on main is not yours.
- Discord is retired: anything that posts to Discord never delivers (743). Alerts go to the app inbox (`rick-app-alerts/inbox.json`).
- A new field on the job record must be preserved by the finishing patches in `worker-job-store.ts` and `result-ingest.ts`, or it is lost.
- The live runtime is a real checkout of `main`: never copy files over it (the copy-sync refuses); `git pull --ff-only` only.

## 5. Do not
- Add another timer without finding why the existing rule did not fire (root cause first).
- Ship a guard no gate calls, a counter no code increments (746), or a test that passes with the guard switched off (744, 746).
- Edit the Windows guard, the doctor's installed copy, or `hermes\.env`.

Rubric: `RUBRIC.md`. Examples: `examples/gold/`, `examples/bad/`.
