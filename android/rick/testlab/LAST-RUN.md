# Rick App Test Lab: last run by hand

Run at 2026-10-22 14:07Z on this PC (option B: emulator on Windows, runner in WSL). Result: **PASS**, 5 of 5 flows passed, 0 crash(es), 0 request check(s) failed.

- Phone: `emulator-5554`, Android 14, booted by the lab in 5 s; WHPX(10.0.26200) is installed and usable.
- APK: debug build `android/rick/app/build/outputs/apk/debug/app-debug.apk`, versionName 4, sha256 `381c43734d4d6654…`

| Flow | Result | Seconds | Pictures |
|---|---|---|---|
| 01 sign in | PASS | 13.9 | 01-home-after-sign-in.png, 01-sign-in-screen.png |
| 02 home | PASS | 9.1 | 02-home.png |
| 03 pause then cancel | PASS | 15.1 | 03-after-cancel.png, 03-pause-sheet.png |
| 04 stop opens confirm only | PASS | 14.9 | 04-after-cancel.png, 04-stop-sheet.png |
| 05 budget update reading | PASS | 26.3 | 05-after-save.png, 05-budget.png, 05-update-sheet.png |

| Request check (the stand-in PC's log) | Result | Detail |
|---|---|---|
| signed in | OK | 1 sign-in request(s) |
| Pause sent nothing | OK | 0 pause request(s); Cancel must send none |
| STOP sent nothing | OK | 0 stop request(s); the confirm sheet alone must send none |
| Budget reading saved once | OK | 1 reading(s): [{"service":"cursor","values":{"cursor_models_pct":"42","other_models_pct":"100"}}] |

Crashes in the phone's crash log for the app: 0.

Earlier the same day: the first run failed flow 05 because the Update reading sheet pre-fills the current value and the flow typed after it (142); the flow now clears the field first. A run with the phone already up took about 1.5 minutes; with the lab booting the phone from its snapshot, under 2 minutes.

The ten pictures and this run's RESULTS.json are committed next to this file in `android/rick/testlab/last-run/` (so a checker needs nothing outside the repo: the Hermes folder, `/mnt/c` and Windows are not reachable from a sandbox and are not needed). The same files are in `RickVault/02 Current State/Claude Handoff/screens-test-lab/run-2026-10-22-first-flows/` for Michael.
