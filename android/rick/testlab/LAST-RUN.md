# Rick App Test Lab: last run by hand

Run at 2026-10-22 14:43Z on this PC (option B: emulator on Windows, runner in WSL). Result: **PASS**, 8 of 8 flows passed, 0 crash(es), 0 unexpected error line(s), 0 request check(s) failed.

- Phone: `emulator-5554`, Android 14, already running (booted by the lab in an earlier run from its snapshot, in about 5 s)
- APK: debug build `android/rick/app/build/outputs/apk/debug/app-debug.apk`, versionName 4, sha256 `5b32d6fb7c3b49a2…`, built just before this run from a clean state with `gradle --offline clean assembleDebug` (JDK 17, offline, in WSL); the end of its build log (`gradle-build.log` in the run folder):
```
BUILD SUCCESSFUL in 12s
40 actionable tasks: 39 executed, 1 up-to-date
```

| Flow | Result | Seconds | Pictures |
|---|---|---|---|
| 01 sign in | PASS | 14.1 | 01-home-after-sign-in.png, 01-sign-in-screen.png |
| 02 home | PASS | 9.2 | 02-home.png |
| 03 pause then cancel | PASS | 14.5 | 03-after-cancel.png, 03-pause-sheet.png |
| 04 stop opens confirm only | PASS | 15.1 | 04-after-cancel.png, 04-stop-sheet.png |
| 05 budget update reading | PASS | 25.5 | 05-after-save.png, 05-budget.png, 05-update-sheet.png |
| 06 wrong password refused | PASS | 14.4 | 06-wrong-password.png |
| 07 empty approvals | PASS | 15.9 | 07-empty-approvals.png |
| 08 pc down | PASS | 8.4 | 08-pc-down-after-refresh.png, 08-pc-down.png |

| Request check (the stand-in PC's log) | Result | Detail |
|---|---|---|
| signed in | OK | 2 accepted sign-in(s) |
| wrong password refused | OK | 1 refused sign-in(s); the wrong-password flow must cause exactly one |
| Pause sent nothing | OK | 0 pause request(s); Cancel must send none |
| STOP sent nothing | OK | 0 stop request(s); the confirm sheet alone must send none |
| Budget reading saved once | OK | 1 reading(s): [{"service":"cursor","values":{"cursor_models_pct":"42","other_models_pct":"100"}}] |
| PC-down phase was real | OK | 3 request(s) dropped while the stand-in PC was down |

Crash lines for the app in the crash and system logs: 0. Unexpected error-level lines naming the app: 0 (the harmless list in `results.ts` names the two system lines seen on this phone and why).

Flows 01 to 07 ran with the stand-in PC answering; flow 08 ran in a second phase while the stand-in PC dropped every connection (the "PC is off" state): Home shows "Can't reach Rick right now…" and Refresh keeps the app alive.

Found on the way, the same day: (1) the Update reading sheet pre-fills the current value, so flow 05 clears the field first (the first run typed 142); (2) clearing the app's state while it was still running left a blank window once, so flow 06 stops the app first and waits up to 60 s for the sign-in screen. A run with the phone already up takes about 2.5 minutes for the eight flows; the lab boots the phone from its snapshot in 5 to 10 s when it is down (64 s on the first cold boot).

The pictures and this run's RESULTS.json are committed next to this file in `android/rick/testlab/last-run/` (a checker needs nothing outside the repo: the Hermes folder, `/mnt/c` and Windows are not reachable from a sandbox and are not needed). The same files are in `RickVault/02 Current State/Claude Handoff/screens-test-lab/run-2026-10-22-first-flows/` for Michael.
