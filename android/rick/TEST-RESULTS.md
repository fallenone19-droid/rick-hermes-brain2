# Android test results for the phone app pull request

Command (from `android/rick`): `gradle --offline testDebugUnitTest` (JDK 17, Robolectric; no phone or emulator). Recorded 2026-10-22.

```
com.michaelhall.rick.ApprovalTimelineTest tests 4 failures 0 errors 0
com.michaelhall.rick.BudgetScreenshots tests 11 failures 0 errors 0
com.michaelhall.rick.HomeScreenshots tests 10 failures 0 errors 0
com.michaelhall.rick.ProblemsTest tests 5 failures 0 errors 0
TOTAL 30 tests, 0 failing
```

## Break checks
Each line of the code named below was changed in a scratch edit, the whole suite was run, and the edit was reverted (the suite then passes again, 0 failing).

```
BREAK: the sheet sends a wrong service id
30 tests completed, 3 failed
BREAK: no Refresh button after a failed load
30 tests completed, 1 failed
BREAK: the raw HTTP code is shown
30 tests completed, 1 failed
BREAK: a refused save is not explained in the sheet
30 tests completed, 1 failed
BREAK: the Pause confirm button does not ask
30 tests completed, 1 failed
BREAK: Start after Stop sends the wrong switch
30 tests completed, 1 failed
```

The Inspector's machine has no Java, so this file is the record of the run. `junit:junit:4.13.2` (EPL-1.0) was already a test-only dependency on main before this pull request; this pull request adds no new test library apart from Robolectric (MIT) and the Compose test libraries (Apache-2.0).
