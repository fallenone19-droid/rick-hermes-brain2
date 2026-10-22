# Rick App Test Lab: last run by hand

Run at 2026-10-22 14:53Z on this PC (option B: emulator on Windows, runner in WSL), started with `npx tsx scripts/rick-app-test-lab.mts` (nothing skipped). Result: **PASS**, 9 of 9 flows passed, 0 crash(es), 0 unexpected error line(s), 0 request check(s) failed.

- Phone: `emulator-5554`, Android 14, already running (booted by the lab from its snapshot in an earlier run of the day, in 5 s; the first cold boot took 64 s); WHPX acceleration on Windows.
- APK: debug build `android/rick/app/build/outputs/apk/debug/app-debug.apk`, versionName 4, 23.9 MB, sha256 `53af8320047cb054…`, built by the runner itself from a clean state (`gradle --offline clean assembleDebug`, JDK 17, in WSL). The whole build log is next to this file (`last-run/gradle-build.log`); its end:
```
BUILD SUCCESSFUL in 10s
40 actionable tasks: 39 executed, 1 up-to-date
```
- Cold start: a cleared install opened, signed in and Home shown in 15.0 s (flow 01, on the emulator with software graphics).

| Flow | Result | Seconds | Pictures |
|---|---|---|---|
| 01 sign in | PASS | 15.0 | 01-home-after-sign-in.png, 01-sign-in-screen.png |
| 02 home | PASS | 9.1 | 02-home.png |
| 03 pause then cancel | PASS | 14.8 | 03-after-cancel.png, 03-pause-sheet.png |
| 04 stop opens confirm only | PASS | 15.0 | 04-after-cancel.png, 04-stop-sheet.png |
| 05 budget update reading | PASS | 26.2 | 05-after-save.png, 05-budget.png, 05-update-sheet.png |
| 06 wrong password refused | PASS | 15.3 | 06-wrong-password.png |
| 07 empty approvals | PASS | 16.7 | 07-empty-approvals.png |
| 09 restart keeps sign-in | PASS | 13.3 | 09-after-restart.png |
| 08 pc down | PASS | 8.8 | 08-pc-down-after-refresh.png, 08-pc-down.png |

| Request check (the stand-in PC's log) | Result | Detail |
|---|---|---|
| signed in | OK | 2 accepted sign-in(s) |
| wrong password refused | OK | 1 refused sign-in(s); the wrong-password flow must cause exactly one |
| Pause sent nothing | OK | 0 pause request(s); Cancel must send none |
| STOP sent nothing | OK | 0 stop request(s); the confirm sheet alone must send none |
| Budget reading saved once | OK | 1 reading(s): [{"service":"cursor","values":{"cursor_models_pct":"42","other_models_pct":"100"}}] |
| PC-down phase was real | OK | 3 request(s) dropped while the stand-in PC was down |

Flows never reported: 0. Crash lines for the app in the crash and system logs: 0. Unexpected error-level lines naming the app: 0 (the harmless list in `results.ts` has two entries, FrameTracker and libprocessgroup, each with its reason).

Flows 01 to 07 and 09 ran with the stand-in PC answering; flow 08 ran in a second phase while the stand-in PC dropped every connection (the "PC is off" state): Home shows "Can't reach Rick right now…" and Refresh keeps the app alive.

## Found on the way (same day)
- The Update reading sheet pre-fills the current value, so flow 05 clears the field first (the first run typed 142).
- Clearing the app's state under a running app left a blank window once, so flow 06 stops the app first and waits up to 60 s.
- A Windows child started with output redirection keeps the WSL caller waiting; the emulator and the adb server are started detached.
- Timing: about 3 minutes for the nine flows with the phone up; the clean build adds about 15 s.

## What was flagged in the two inspections and what changed
1. No error, empty or no-network flow: flows 06 (wrong password), 07 (empty Approvals), 08 (PC off, second phase) and 09 (process kill) added, each with pictures and request checks proving the refused sign-in and the dropped requests were real.
2. Only the crash buffer was read, ANRs unlikely to be caught, the errors log unread: the main and system error log is saved in full; `crashLines` runs on both (ANR and death lines live in the system log); `unexpectedErrors` fails the run on any error line naming the app outside the two-entry harmless list. Tests cover an ANR line and an unexpected error line.
3. The runner had no test and no sandbox-reachable entry point: `runLab` in `runner.ts` with four tests through the real stand-in PC, and `--dry-run` (`npm run test:app-lab:dry`).
4. No build output: the runner builds from a clean state every run and keeps the log; the whole log of this run is committed next to this file.
5. The "Pause sent nothing" rule and the other request rules had no bad case: each rule now has a failing input in `results.test.ts` (a pause request, a stop request, a second reading, a wrong value, two refusals, nothing dropped).
6. A run with a missing flow report could PASS: the expected flows come from the flow files; one never reported fails the run and is named (tested in `runner.test.ts`).
7. The stand-in PC listened on every interface with no limit: it still must (Windows' localhost forwarding into WSL does not reach a loopback-only listener) but it now refuses every address that is not this PC's (loopback or WSL's private 172.16/12 network) with 403, logged and tested.
8. Not done, said plainly: no rotation or font-size flow (Maestro has no orientation command in this version; a font-size run needs an adb settings step the lab does not script yet), no accessibility pass. These are listed for step 2 or later.

## What a reviewer would flag, and the answer
- The harmless-error list could hide a real error if it grows carelessly: two entries, each with its reason, and anything else fails the run.
- The dry run proves the plumbing, not the app: this file and the pictures are the app proof.
- `/lab/*` control routes need no token: test data only, this PC only, logged as `lab` entries excluded from the request checks.
- The password in the flows is test data for the stand-in PC; it is replaced by "(hidden)" in the request log (a test checks that).

## Risks checked (OWASP style)
Reach: this PC only (see 7 above); every app route but sign-in needs the fixed token; the stand-in PC runs only while a run runs and is killed afterwards. Injection: the Windows script runs fixed commands with its own parameters; the runner executes nothing from the results or the logs. Secrets: none read, printed or logged; `scripts/rick-pr-secret-scan.mts` on the diff: PASS. Permissions and privacy: no app code changes in this PR; the debug APK is built from the app as it is on main.

## Scans and tests (outputs from this PC)
```
npx tsx --test src/lib/rick-app-test-lab/*.test.ts            -> # pass 13 / # fail 0
npx tsx --test src/lib/rick-references/references.test.ts      -> # pass 2 / # fail 0 (after the ledger edit)
npx tsx scripts/rick-app-test-lab.mts --dry-run                -> APP_TEST_LAB=PASS 9 of 9 flows passed ... exit 0
npx eslint src/lib/rick-app-test-lab scripts/rick-app-test-lab.mts android/rick/testlab/fake-pc.mjs   -> exit 0, no problems
npx tsx scripts/rick-pr-secret-scan.mts --base origin/main --head HEAD   -> RICK_PR_SECRET_SCAN=PASS
```
Break test, by hand: replacing the `ok` line in `buildResults` with `const ok = true;` fails `results.test.ts` and `runner.test.ts`; restored afterwards. Wired in: `scripts/rick-app-test-lab.mts` calls `runLab`, which calls `buildResults` and `renderLines`; `runner.test.ts` fails if that call or an exit code is removed.

The pictures, this run's RESULTS.json and the build log are committed next to this file in `android/rick/testlab/last-run/` (a checker needs nothing outside the repo: the Hermes folder, `/mnt/c` and Windows are not reachable from a sandbox and are not needed). The same files are in `RickVault/02 Current State/Claude Handoff/screens-test-lab/run-2026-10-22-first-flows/` for Michael.
