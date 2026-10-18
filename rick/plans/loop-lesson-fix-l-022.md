# L-022 plan: a stale worker event must not stop the no-progress clock

```yaml
roadmap_item: plan-loop-lesson-fix-l-022
task_id: rt_4f8690066c04
decision: REAP_FROM_THE_LAST_REAL_EVENT
last_verified: 2026-10-18
next_review_due: 2026-11-17
confidence: high
evidence_base: origin/main 8cc3b4f6e7c3fa5ca5e83e2d0c1681b1822e5c46
```

The decision is to correct one rule inside `runDisposition`: a job with no pull request must be refused after 60 minutes since its most recent real progress event, or since its start/creation when it has no such event. Current main instead disables the 60-minute rule forever as soon as `lastProgressAt` is non-empty, so one early branch observation can make a later-stuck job look active until the separate 120-minute deadline. This is the smallest change that makes L-022 enforceable without adding another timer. Confidence: high (source lines cited below).

This is an internal engineering research note. Repository code, history, the authenticated task, and Origin pull-request evidence were checked on 2026-10-18. The Windows notes, roadmap, REVIEW queue, live doctor log, `STATUS.txt`, and `PROGRESS.txt` were not mounted in this worker; `node scripts/rick-review-md-pickup.mjs` reported `REVIEW_MD_PICKUP: MISSING`. The task's five-repeat count is therefore identified as authenticated task evidence, not independently reconstructed here. Third-party evidence and the cost question are handled in section 7: the one outside source tried could not be read, so it is marked Unverified and the decision does not rest on it.

## 1. WHAT IS WRONG

### The exact current path

1. The scheduled watchdog runs `scripts/rick-loop-doctor.mts` from `/tmp/rick-loop-scheduled`; reaping is the first action planned in a pass (`skills/loop-fix/SKILL.md:3-17`, checked at the commit above on 2026-10-18).
2. The doctor reads only `QUEUED`, `LAUNCHING`, and `RUNNING` job records at `scripts/rick-loop-doctor.mts:1764-1766`. When the Cursor response first contains a branch or pull request, it writes `last_progress_at` only if that field is empty: the on-disk write-once guard is `scripts/rick-loop-doctor.mts:1792` (`...(job.last_progress_at ? {} : { last_progress_at: ... })`), and line 1794 mirrors it in memory only. Repeated `RUNNING` responses do not move that job timestamp. This write-once behavior is correct.
3. The doctor maps the persisted value to `DoctorJob.lastProgressAt` at `scripts/rick-loop-doctor.mts:1815`, inside the job view built at lines 1806-1819, then passes those job views into `planDoctorPass`.
4. `runDisposition` computes total job age from `startedAt` or `createdAt` at `src/lib/rick-loop-doctor/decide.ts:304`. It applies the hard record deadline and the 120-minute backstop (`DOCTOR_STALL_MS`, `decide.ts:3`) at lines 316-317.
5. The faulty line is `src/lib/rick-loop-doctor/decide.ts:319`: `JOB_NO_PROGRESS` (`DOCTOR_NO_PROGRESS_MS` = 60 minutes, `decide.ts:111`) is returned only when `!job.lastProgressAt` and total age is at least 60 minutes. A timestamp means "the job once progressed", but this condition treats it as "the job can never be idle". It never measures elapsed time from that timestamp.
6. The real action loop processes the resulting `fail_job` at `scripts/rick-loop-doctor.mts:2343-2391`: it confirms the worker ended or stops it, records the failed observation, retries at most once, and frees the slot. Because the faulty condition returns `wait`, this refusal path is skipped for the stale-progress case.

### Failure evidence

- L-022 records the visible line `No progress for 60 minutes`, the cause "lastProgressAt moved whenever any job was RUNNING", and the rule "Progress means a land or an approval, not a running process" (`lessons/LESSONS.json:280-290`, checked 2026-10-18). The authenticated task says this mistake has now occurred five times. Confidence: high that this is the named lesson; low on the five underlying live log lines, which were unavailable in this worker (the live doctor log on Michael's PC would fill the gap).
- PR 541's description says a failed launch is not progress, and its diff deliberately avoids changing `lastProgressAt` on failed launch outcomes; it still initializes the clock after a successful launch. PR 538 added gate `approved_at`/`consumed_at` progress. (Origin PRs 541 and 538, retrieved 2026-10-18.) Those changes repaired the global pass clock, not the later job-specific stale-event rule. Confidence: high.
- Commit `1869cb92033107ab4b76f7a0c73792d1337cec36` introduced the current job-specific rule. Its comment says "only real progress resets" the idle clock, but the implementation at current line 319 tests only whether progress ever existed. The same commit added a test where a 70-minute job with progress 30 minutes ago waits, but no test moves that event beyond 60 minutes (`src/lib/rick-loop-doctor/reaper.test.ts:37-41`, checked 2026-10-18). Confidence: high.
- The current suite therefore shows the gap: it covers no progress after 70 minutes and recent progress after 30 minutes, but not stale progress after 60 minutes. It also calls `runDisposition` directly, so the real script-to-ledger wiring is unproved. Confidence: high.

### Why the existing rule did not stop it

The written rule distinguished real events from a merely running process, but the code used a Boolean presence check instead of a clock. Once a branch set `last_progress_at`, the 60-minute path became unreachable for that job; only the hard deadline or 120-minute total-age backstop remained. The existing test checked that recent progress buys more time, but it did not move that same timestamp past the limit and did not drive the scheduled doctor's real job-file path. No break test restored the Boolean check and observed a real-path failure.

## 2. THE SMALLEST CHANGE

Change only `runDisposition` in `src/lib/rick-loop-doctor/decide.ts`: for a job without a pull request, compute the no-progress age from the newest valid `lastProgressAt`, `startedAt`, or `createdAt`, in that order, and return `JOB_NO_PROGRESS` when that age reaches `DOCTOR_NO_PROGRESS_MS`. A missing, malformed, or future `lastProgressAt` must not grant unlimited time; it must fall back to the valid start/creation time or refuse as corrupt input. Do not change the event producer in `scripts/rick-loop-doctor.mts`, add another timer, or move the reaper later in the pass.

Files for the later Claude Code implementation (a `loop-` task; both paths are protected for workers):

| File | Required change |
|---|---|
| `src/lib/rick-loop-doctor/decide.ts` | Replace the Boolean "has ever progressed" condition at line 319 with elapsed time since the latest valid real event. |
| `src/lib/rick-loop-doctor/reaper-real-path.test.ts` | Drive the actual doctor entry point against temporary real ledger/job files and prove stale progress is refused on disk and the event is never refreshed. |

The invariants that must never break are:

- reaping stays first; a stale worker releases its reservation before any launch is planned;
- a branch or pull request is recorded only when really observed, and repeated `RUNNING` status never moves the timestamp (the guard at `rick-loop-doctor.mts:1792` stays);
- recent genuine progress gets the full 60-minute window, but not an endless exemption;
- a finished job with a pull request remains publishable and is never failed merely for age;
- the per-job hard deadline and 120-minute backstop remain effective and take precedence as they do now;
- one failed task is retried at most once, and no retry starts until the old agent is confirmed ended;
- tests use `os.tmpdir()`, temporary `HERMES_HOME`, ledger, job, gate, alert, mirror, and log paths, then remove them; they never touch `/tmp/rick-loop-scheduled` or Michael's live files;
- no approval, exact-head bind, gate, merge, publish, spend, send, secret, or credential behavior changes.

## 3. THE TESTS TO WRITE

Each test below must spawn the real `scripts/rick-loop-doctor.mts` pass with the watchdog-shaped environment, a temporary repository, temporary Hermes home, the real roadmap ledger format, and real worker-job JSON; it must not call `runDisposition` or `planDoctorPass` directly. Every assertion is unconditional: none sits inside an `if` that may not run (L-039).

1. Put a `RUNNING` job and its `RUNNING` task on disk with a future hard deadline, no pull request, a start 90 minutes ago, and `last_progress_at` 61 minutes ago; the real pass must refuse it as `JOB_NO_PROGRESS` (the job file and task row receive the reaper transition and the doctor log has the refusal line), must not treat its `RUNNING` state as progress, and must not change the source repository, main or feature refs, gate files, unrelated jobs, or unrelated ledger rows.
2. Use the same real files with `last_progress_at` 59 minutes ago; the pass must not refuse or retry the job, and the job file, task row, refs, and gates must remain byte-for-byte unchanged apart from normal isolated pass state, log, heartbeat, and mirror output.
3. Give the real path no `last_progress_at` and a start 61 minutes ago; it must refuse `JOB_NO_PROGRESS` and must not change refs, gates, unrelated jobs, or unrelated ledger rows, preserving the existing no-first-progress behavior.
4. Give the real path a malformed `last_progress_at`, then a timestamp later than the pass time, while the valid start is more than 60 minutes old; each input must refuse rather than wait forever, and neither run may change refs, gates, unrelated jobs, or unrelated ledger rows.
5. Give the real path a recent progress event but an expired `deadline_at`; it must refuse for `JOB_OVER_DEADLINE` before the idle rule, must not launch a replacement before the old run is confirmed ended, and must not change refs, gates, or unrelated disk state.
6. Put a `RUNNING` job on disk whose `last_progress_at` is a fixed past timestamp (for example 10 minutes before the pass, so it can never equal the pass's own `new Date()`), and serve a stubbed provider response that again reports the same branch with no pull request. After the pass, read the job file back from disk and assert, unconditionally, that `last_progress_at` is byte-for-byte the seeded value. Then run a second pass at least 1 second later and assert the same. No repository ref, gate, or unrelated file may change. The seeded value and the 1-second gap make sure a refresh shows up as a different string, so this test can actually fail.

For refusal cases, the expected mutations are limited to the targeted job/task retry-or-escalation records and isolated doctor diagnostics. Save bytes and refs before the pass and compare them afterward; path-existence checks alone are not enough.

## 4. THE BREAK TEST

Each mutation is made in a disposable scratch copy and must be caught by the test whose assertion actually observes it:

| Mutation in scratch | What it breaks | Test that must fail, and the assertion that fails |
|---|---|---|
| A. Restore the Boolean exemption at `src/lib/rick-loop-doctor/decide.ts:319` (require `!job.lastProgressAt` before `JOB_NO_PROGRESS`) | the decision rule | Test 1: the stale job stays `RUNNING`, no `JOB_NO_PROGRESS` refusal is logged, and the job/task files lack the reaper transition |
| B. Replace the elapsed-time source with `now` whenever `lastProgressAt` exists (idle age becomes 0) | the decision clock | Test 1: same refusal assertion fails, because the job looks freshly active and is left waiting |
| C. Remove the write-once guard at `scripts/rick-loop-doctor.mts:1792` (always write `last_progress_at: new Date().toISOString()` when a branch is seen) | the event producer | Test 6: the on-disk `last_progress_at` no longer equals the seeded fixed value after the pass |

Test 6 is not expected to catch mutation B: B changes only how `runDisposition` reads the clock, not what is written to disk, so test 6's persisted-timestamp assertion cannot observe it. Test 1 is not expected to catch mutation C, because its job has no branch in the provider response.

Run each mutation alone, keep the failing test name and assertion message as evidence, restore the candidate, and rerun all six tests green. A source grep, a direct `runDisposition` assertion, or an assertion guarded by "if the reaper ran" is not a break test.

## 5. HOW TO PROVE IT

Run from the candidate snapshot:

```bash
npx tsx --test src/lib/rick-loop-doctor/reaper-real-path.test.ts
npx tsx --test src/lib/rick-loop-doctor/reaper.test.ts
npx tsx --test src/lib/rick-loop-doctor/reservations.test.ts
npx tsx --test src/lib/rick-loop-doctor/*.test.ts
npx tsx scripts/rick-loop-doctor-smoke.mts
npx tsx scripts/rick-reliability-drills.mts --all
```

Keep the failing test names and assertions from mutations A, B, and C, restore the implementation, and rerun the same tests green. Run `git diff --check` and verify that the implementation diff contains only the one production function and its real-path test unless runtime evidence proves another file is required.

For scheduled proof, wait until the implementation lands and `/tmp/rick-loop-scheduled` identifies that main commit. From that scheduled tree, use `env -i`, `PATH=/usr/bin:/bin`, absolute Node/tsx paths, no interactive profile, and the watchdog variables, while keeping the test ledger, jobs, gates, logs, alerts, mirror, and `HERMES_HOME` under `os.tmpdir()`. Run the real-path suite, doctor smoke, and all reliability drills there. Record the scheduled-tree commit, bare PATH, stale-event refusal line containing `JOB_NO_PROGRESS`, recent-event wait result, malformed/future timestamp refusals, the unchanged persisted timestamp from test 6, mutation-test failures, smoke result, and drill result in the doctor log or equivalent receipt. Do not inject a fake stale job into Michael's live ledger. A developer-shell run alone does not satisfy L-044.

## 6. RISKS

- Treating any non-empty timestamp as valid would preserve the bug for malformed or future values. Validate the event before it can reset the clock (test 4).
- Measuring only from job start would reap a worker less than 60 minutes after genuine late progress. The clock must use the latest valid event, not total age (test 2).
- Updating `last_progress_at` on every provider poll would recreate L-022 under a different line. The write-once guard at `scripts/rick-loop-doctor.mts:1792` must remain unchanged; test 6 and mutation C prove it.
- Reaping before confirming the old agent ended can start a second paid worker. Preserve the current stop/confirm rule and retry limit (test 5).
- A full-path fixture can damage live state if one environment variable falls back to its default. Assert every writable root is inside the test directory before spawning the doctor, and fail the test before execution if any path resolves to the live Hermes home or `/tmp/rick-loop-scheduled`.
- The real pass writes normal diagnostics even when business state should stay unchanged. Tests must allow only named sandbox outputs and compare protected fixtures byte-for-byte.
- Test 6 needs a stubbed provider response that reports a branch; if the real-path harness cannot stub the Cursor API without touching the network, Claude Code must say so and stop rather than drop test 6.
- The live five-repeat evidence and exact doctor log lines were unavailable in this worker. Claude Code should read them before implementation; if they show a different producer repeatedly moving `last_progress_at`, stop and revise this plan rather than guessing.

## 7. OUTSIDE EVIDENCE AND COST

- Third-party comparison (Unverified, confidence low, not used to decide): the Kubernetes Deployment `progressDeadlineSeconds` setting is the closest well-known example of a deadline measured from the last progress update rather than from "has it ever progressed". Both routes to read it from this worker were refused on 2026-10-18 (`kubernetes.io` is not on the web-fetch allowlist; `raw.githubusercontent.com` failed the TLS connect). Reading https://kubernetes.io/docs/concepts/workloads/controllers/deployment/#progress-deadline-seconds from Michael's PC would confirm or drop this comparison. The decision above rests only on the repository evidence in section 1.
- Profit per sale: not applicable. This plan recommends no product, price, or sale. The relevant cost is worker slot time, worked out from the repo constants: a job stuck right after a branch is held until the 120-minute backstop (`DOCTOR_STALL_MS`) instead of 60 minutes after its last event (`DOCTOR_NO_PROGRESS_MS`). That is up to 60 slot-minutes per stuck job (computed from those two constants). No dollar figure is given: the per-minute price of a Cursor worker was not available here and is UNSOURCED. Confidence: high on the minutes, none on money.

## Evidence index

| Evidence | What it establishes | Checked |
|---|---|---|
| `skills/loop-fix/SKILL.md:3-29` at `8cc3b4f6e7c3fa5ca5e83e2d0c1681b1822e5c46` | Scheduled architecture, reaper-first invariant, real-path tests, break test, and scheduled proof | 2026-10-18 |
| `scripts/rick-loop-doctor.mts:1764-1819, 2343-2391` at the same commit | Real job read path, the write-once guard at 1792, the mapping at 1815, and the on-disk refusal action | 2026-10-18 |
| `src/lib/rick-loop-doctor/decide.ts:3, 111, 301-323` at the same commit | The two timer constants, the Boolean stale-progress exemption at 319, and the existing hard backstops | 2026-10-18 |
| `src/lib/rick-loop-doctor/reaper.test.ts:23-48` at the same commit | Existing boundary coverage lacks a stale progress event and drives a helper | 2026-10-18 |
| `src/lib/rick-worker-orchestrator/types.ts:85-102` and `worker-job-store.ts:45-68` at the same commit | Real persisted `last_progress_at` field and its null initialization | 2026-10-18 |
| `lessons/LESSONS.json:280-290` at the same commit | L-022 title, signature, recorded cause, prior fixes, and rule | 2026-10-18 |
| Commit `1869cb92033107ab4b76f7a0c73792d1337cec36` | Introduction of the current job idle-clock condition and its helper-level tests | 2026-10-18 |
| Origin PRs 538 and 541 | Gate/land global progress and failed-launch handling from the earlier repair | 2026-10-18 |
| Kubernetes Deployment docs (not readable from this worker) | Unverified outside comparison only | 2026-10-18 (fetch refused) |

## Update log

| Date | What changed |
|---|---|
| 2026-10-18 | First version: traced the stale-event exemption from the job file through `rick-loop-doctor.mts` to `decide.ts:319`, defined the one-function change, six real-path tests, break test, scheduled proof, and risks (branch `cursor/rick-plan-loop-lesson-fix-l-022-2893`, graded C). |
| 2026-10-18 | Revision after the Inspector's C: the break test is now a mutation table. Restoring the Boolean exemption (A) and replacing the clock with `now` (B) are both mapped to test 1's refusal assertion; test 6 now targets removal of the producer's write-once guard at `scripts/rick-loop-doctor.mts:1792` (C), with a seeded fixed timestamp, a second pass at least 1 second later, and an unconditional on-disk comparison. Exact line citations were tightened (1792, 1794, 1815; `decide.ts:3, 111, 304, 316-317, 319`). Added section 7: the outside comparison that could not be read, marked Unverified, and slot-minute cost from repo constants in place of a profit-per-sale figure. Added this update log. No other file changed. |
