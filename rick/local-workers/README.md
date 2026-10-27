# Local workers (pilot step 3a: the runner, ships OFF)

A coding agent (Aider by default, mini-swe-agent as the second; set `"agent"` in the settings or pass `--agent`) on this PC, thinking with GPT-OSS-20B on rick-3090, does one small task and hands the Inspector a pull request. Michael approved the pilot on 2026-10-26. **Nothing here runs unless `RICK_LOCAL_WORKERS.json` in the Hermes folder says `"enabled": true`.** Nothing launches it yet: the worker adapter that lets the doctor start it is step 3b (core, Inspector and RED gate).

**Needs:** `bwrap` (bubblewrap) on PATH, or the runner refuses every job (`NO_BOX`); and the venv of the agent you use: Aider (the default) at `~/.rick-toolkit/venvs/code`, or mini-swe-agent at `~/.rick-toolkit/venvs/code-mini`. Install commands for both are in `rick/toolkit/README.md` (`uv venv` plus `uv pip install -r rick/toolkit/code/requirements.txt` for Aider; `python3.12 -m venv` plus `pip install -r rick/toolkit/code-mini/requirements.txt` for mini-swe-agent).

```bash
npx tsx scripts/rick-local-worker-run.mts --task-id <id> --item <roadmap item> --title "<task text>"
```
Exit 0 = pull request opened, 1 = failed or handed to Claude Code, 3 = refused or paused.

## What one job does
1. Checks the walls: switched on, no Stop button, and no Pause unless `RICK_PAUSE.json` names the lane (`"allow": ["local-agent"]`; Cursor and Claude Code never start while paused), inside the day window (07:15 to 21:10; the data factory has the 3090 from 22:00 to 07:00, so no job starts after 21:10 and a running job is stopped at 22:00 and not counted as a failure), under 6 launches today, a job time limit of 45 minutes at most (a start at 21:10 is over before 22:00), one job at a time, the task is tagged `demo-site` or `test-first`, fewer than 2 failures in a row.
2. Copies the repo into a folder of its own (its own tiny git repo, no remote) and starts the agent **in a box** (bubblewrap): `/home`, `/mnt` (the Windows drives and the Hermes folder), `/root`, `/tmp`, `/run`, `/srv`, `/opt`, `/var` and `/media` are empty inside, only its work folder and its own home are writable, the environment is built from scratch (no key, token or login), and **there is no network at all**: the model address inside the box is a relay that leads to the model server and nowhere else, so the agent cannot call a service on this PC (the Command Center, say) or anything else.
3. Takes the agent's changes back as a patch. Refuses protected files (loop, Inspector, Supervisor, gates, installers, instructions), more than 400 added lines, and for a `test-first` task a change without a test or without a code change.
4. Applies the patch to a new `local/...` branch in a real worktree, runs the pre-check (`npm run precheck`'s checks, lane `local`), and gives the agent the failures to fix, at most 2 rounds. **The pre-check's tests and its break test run in a box too** (folder read-only, no network, nothing inherited): the tests are code the agent wrote. With no box available nothing runs. Git hooks are switched off for the runner's commit, so a hook in the tree cannot run either.
5. Only then does this code (never the agent) commit, push and open the pull request. The pull request text is made from the real difference; the agent's own account is not used (in the first live trial it wrote that it had changed a file it had not).

Two failures in a row on one task: the task is handed to Claude Code, no more local tries, and the hand-off shows in `npx tsx scripts/rick-first-try-report.mts`.

## Files (in the Hermes folder, outside the repo)
`RICK_LOCAL_WORKERS.json` (settings, see `RICK_LOCAL_WORKERS.example.json`), `rick-local-workers/jobs.jsonl`, `escalations.jsonl`, `results/<job>.json`, `running.lock.json`.

## When the 3090 is busy or unreachable
Training, evals and server tests may take the model server on rick-3090 away. Before a job starts, the scheduler asks the local lane whether the model server answers and lists the model (`readiness`). If not, it **waits**: no job is made, nothing counts as a failed try, and Cursor or Claude Code are not tried instead. If the server goes away in the middle of a job, a run that got nothing done ends as `WAITING` (the job is cancelled and the task goes back to READY), not `FAILED`; it does not count toward the two-failures-in-a-row rule or the daily launch cap.
