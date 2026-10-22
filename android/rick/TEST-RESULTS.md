# Android test results for the phone app pull request

Command (from `android/rick`): `gradle --offline testDebugUnitTest` (JDK 17, Robolectric; no phone or emulator). Recorded 2026-10-22.

```
com.michaelhall.rick.ApprovalTimelineTest tests 4 failures 0 errors 0
com.michaelhall.rick.BudgetScreenshots tests 12 failures 0 errors 0
com.michaelhall.rick.FingerprintTest tests 2 failures 0 errors 0
com.michaelhall.rick.HomeScreenshots tests 16 failures 0 errors 0
com.michaelhall.rick.ProblemsTest tests 5 failures 0 errors 0
TOTAL 39 tests, 0 failing
```

## Break checks
Each line of the code named below was changed in a scratch edit, the whole suite was run, and the edit was reverted (the suite then passes again, 0 failing).

```
BREAK: USE_BIOMETRIC taken out of the manifest
39 tests completed, 1 failed
BREAK: the fingerprint check throws instead of answering not confirmed
39 tests completed, 1 failed
BREAK: the update boxes start empty instead of at the current numbers
39 tests completed, 3 failed
BREAK: STOP flips the switch without the fingerprint check
39 tests completed, 2 failed
BREAK: Start after Stop flips the pause switch instead
39 tests completed, 1 failed
BREAK: the Pause confirm button does not ask
39 tests completed, 2 failed
BREAK: the sheet sends a wrong service id
39 tests completed, 3 failed
BREAK: no Refresh button after a failed load
39 tests completed, 1 failed
BREAK: a refused save is not explained in the sheet
39 tests completed, 1 failed
```

The real Home screen is driven by tests through two small interfaces: `HomeActions` (the PC's home, update, pause and stop calls) and `StopConfirmer` (the phone's fingerprint, face or screen-lock check). The real `Fingerprint` object is tested on a virtual phone with no lock enrolled (it answers "not confirmed" with a plain sentence and never throws), and a test reads the app's declared permissions for `USE_BIOMETRIC`. Every exact-text lookup in the tests asserts the text is on screen (`Helpers.kt`), so a missing text fails the test.

The Inspector's machine has no Java, so this file is the record of the run. `junit:junit:4.13.2` (EPL-1.0) was already a test-only dependency on main before this pull request; this pull request adds no new test library apart from Robolectric (MIT) and the Compose test libraries (Apache-2.0).
