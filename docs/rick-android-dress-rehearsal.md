# Android dress rehearsal (2026-12-20)

One recorded run of the whole chat path for an Android app, using the code of PRs 1246 (launch check), 1247 (release) and 1248 (lint) merged in a scratch copy. Model: `deepseek-v4.1-flash` for every stage. Nothing here touches the live Rick; the job folder and token log were scratch.

## What was asked
Idea: "Build me an Android app: a focus timer for studying, with work and break sessions."
Rick asked 7 questions (features, look, layout, users and adjustable lengths, background timing, saved data, what it must not do). The answer: yes to the features plus a daily streak, dark and calm with a teal accent, three bottom tabs (Timer, History, Settings), no internet, and "make a signed release build ready for the Play Store".

## What happened (run 2, all three PRs in)
| Step | Result |
|---|---|
| Questions | 7, 2 s |
| Plan | 4 steps |
| Build | 34 files, 27 min total (includes repair and review), 1 repair turn |
| Lint | The first build had 2 lint errors; they went to the repair loop and the final app is clean (3 warnings). First time a real generated app was repaired from a Lint failure. |
| Review | Reviewer found 1 real problem; it was fixed (3 review-fix calls) |
| Launch check | `passed`: opened on the virtual phone and survived 250 random taps and swipes |
| Release | Signed release 1.0.1 (code 1): APK, App Bundle, Play checklist. Own key made for this app. |
| APK size | 9.9 MB |

Run 1 (same request, before the PC restart, so no phone): 21 min, 36 files, 1 repair, review found nothing, lint clean, release 1.0.1. The launch check answered "not checked" because the phone could not boot, and did not blame the app.

## Tokens (run 2, DeepSeek v4.1 flash; Ollama reports no cached tokens in this log's price column, no price is on file)
| Stage | Calls | Prompt | Completion |
|---|---|---|---|
| build | 12 | 137k | 154k |
| repair | 3 | 13k | 8k |
| review | 1 | 14k | 20k |
| review-fix | 3 | 42k | 51k |
| plan, questions | 2 | 1k | 4k |
| Total | 21 | 207k | 238k |

From Michael's Ollama usage screenshot, DeepSeek cost about $0.0036 per request, so this whole run is roughly 8 cents.

## What it shows and what it does not
- The chain works end to end in one run: questions, plan, build, compile and tests, lint repair, review, launch check, signed release.
- The release cannot go to Google Play as made: starter apps target API 34 and Play wants 35 for new apps. The checklist says NOT MET.
- Not run: a real person's tap-through of the design, iOS, publishing (nothing is ever uploaded).
- A scratch release key for `com.rickapp.focustimer` was created in the Hermes `rick-release-keys` folder by this run; it is a test key and can be deleted.

Source of the numbers: scratch run logs and `scripts/rick-usage-report.mts`; they are not stored in the repo.
