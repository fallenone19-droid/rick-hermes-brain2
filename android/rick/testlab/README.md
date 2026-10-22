# Rick App Test Lab (Android)

The lab installs the debug build of the Rick phone app on a virtual phone, taps through the main journeys like a person, takes a
picture of every screen, reads the crash log and writes one results file. Plan and reasons: `RickVault/07 Knowledge/Skills/mobile-apps.md` §12.

## Where things run (option B, Michael 2026-10-22)
- The virtual phone (`rick-phone`, Android 14, Pixel 6 shape) and the Android emulator run on **Windows** with hardware acceleration
  (WHPX). Rick's Linux (WSL) has no acceleration, so the emulator is not run there.
- Windows tools live under `%LOCALAPPDATA%\Android` (`Sdk`, `jdk-17`, `maestro`, `avd`). `scripts/rick-app-test-lab.ps1` drives them.
- The runner `scripts/rick-app-test-lab.mts` runs in WSL: it builds the APK, starts the stand-in PC, calls the Windows script, reads
  the report and writes `%LOCALAPPDATA%\hermes\rick-app-test-lab\RESULTS.json` (and a dated folder under `runs\` with the pictures).
- The app's debug build talks to `http://127.0.0.1:8799` on the phone. `adb reverse` maps that to the PC, where `fake-pc.mjs`
  (started by the runner) answers with test data. No real gate, switch or spend file is touched by a flow. The stand-in PC answers
  only this PC's own addresses (loopback and WSL's private 172.16/12 network, where the forwarded phone connections arrive from);
  anything else gets 403. Every app route but sign-in needs its fixed token. It runs only while a run runs.

## Run it by hand
```bash
npx tsx scripts/rick-app-test-lab.mts            # build, boot (or reuse) the phone, run every flow, write RESULTS.json
npx tsx scripts/rick-app-test-lab.mts --skip-build --apk android/rick/app/build/outputs/apk/debug/app-debug.apk
npx tsx scripts/rick-app-test-lab.mts --keep-phone         # leave the virtual phone running after the run (it is shut down otherwise)
```
npx tsx scripts/rick-app-test-lab.mts --dry-run          # no phone: a stand-in APK and a stand-in Windows half that talks to the real stand-in PC
```
(`npm run test:app-lab`, `npm run test:app-lab:dry`.) It prints `APP_TEST_LAB=PASS` or `APP_TEST_LAB=FAIL` with one line per flow,
the request checks and any crash or unexpected error line. Exit 0 PASS, 1 FAIL, 2 the run could not finish. A failing flow is not a
Rick stop and spends nothing.
```

## Flows (`flows/*.yaml`, Maestro, Apache-2.0)
1. `01-sign-in` fresh install, sign-in screen, password, Home.
2. `02-home` Doing now, Needs you, Budget card, Pause and STOP buttons.
3. `03-pause-cancel` Pause sheet opens, Cancel closes it; the stand-in PC must receive no pause request.
4. `04-stop-confirm-only` STOP opens the confirm sheet only; Cancel closes it; no stop request may reach the PC.
5. `05-budget-reading` Budget screen, Update reading on Cursor, type 42, Save; the PC must receive exactly that reading.
6. `06-wrong-password` (error state) a wrong password shows "The password did not match."; the PC must have refused exactly one sign-in.
7. `07-empty-approvals` (empty state) Approvals says "Nothing is waiting for you."
9. `09-restart-keeps-sign-in` (process kill) the app is killed and opened again; the sign-in survives and Home loads.
8. `flows-pc-down/08-pc-down` (no-network state, second phase) while the stand-in PC drops every connection, Home shows "Can't reach Rick right now…" and Refresh keeps the app alive; the PC's log must show dropped requests.

The run is expected to report every flow named in `flows/` and `flows-pc-down/`; one that never reported (a missing report, a
skipped flow) fails the run and is named. RESULTS.json also records the APK size and the cold-start figure (flow 01: a cleared
install opened, signed in and Home shown, in seconds).

After the flows the runner reads the phone's crash buffer and the error-level lines of the main and system logs: a fatal exception,
an ANR or a death of the app, or any error line naming the app that is not on the short harmless list in `results.ts`, fails the run.

Tests that need no phone: `npx tsx --test src/lib/rick-app-test-lab/*.test.ts` (the results builder, the stand-in PC through its real handler, and the whole run with stand-ins).

`last-run/` holds the pictures and RESULTS.json of the last hand run recorded in `LAST-RUN.md`.

The password in the flows ("test-lab") is test data for the stand-in PC, not a secret.
