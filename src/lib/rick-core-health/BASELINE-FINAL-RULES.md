# Core Health baseline receipt (final scoring rules)

Measured 2026-10-19T00:09:37.215Z by `npx tsx scripts/rick-core-health.mts --write --baseline` with the scoring rules in this PR, on Rick's real inputs (lessons-status.json, the live ledger, the doctor log, the Windows listener check, the abuse smoke and tests run for real, the break tests run in a throwaway copy, the drills). The suite area reads suite.log from the full run of 2026-10-18T17:21Z on main commit 3162da8a (2469 tests, 12 failing, 9 failing files); it was not run again for this receipt. The first baseline under the earlier rules was 41.5% (security 66.7% because the abuse check looked at file names); it is kept in this PR's history as BASELINE-2026-10-18.md. Sanitized copy of the live baseline.json and the page as written.

## baseline.json
```json
{
 "at": "2026-10-19T00:09:37.215Z",
 "total": 49.8,
 "areas": {
  "guards": 10,
  "breaks": 100,
  "drills": 50,
  "suite": 10,
  "security": 100,
  "errors": 32.7
 },
 "errorsPerDayBaseline": 15.9
}
```

## CORE HEALTH.md as written

# CORE HEALTH

**49.8%** (target 90%), measured 2026-10-19T00:09:37.215Z.

| Area | Weight | Now | Baseline | What it measures |
|---|---|---|---|---|
| Repeat-mistake guards | 25 | 10% | this is the baseline | lessons with 5+ repeats that have a code guard and a test (their loop-lesson-fix task is DONE) |
| Break tests | 20 | 100% | this is the baseline | safety guards where switching the guard off makes a test fail |
| Drills | 15 | 50% | this is the baseline | outage scenarios with a drill that passes (it recovers on its own) |
| Test suite green | 15 | 10% | this is the baseline | green means ZERO failing top-level test files on main: each failing one costs 10 points of this area |
| Security | 15 | 100% | this is the baseline | secret scan works, Command Center not public, abuse tests exist |
| Error rate | 10 | 32.7% | this is the baseline | doctor-log errors in the last 24 hours against the 7-day baseline |

**Weakest (most points to gain): Repeat-mistake guards.** Next pull request goes there.

## Details

### Repeat-mistake guards: 10%
- 1 of 10 lessons are guarded.
- open    L-025 (56 repeats): Card claimed a change to the stop switch that was not there
- open    L-004 (27 repeats): Doctor tried to merge gates that were not approved
- GUARDED L-026 (21 repeats): A parked file was swept into an unrelated PR
- open    L-002 (16 repeats): Gate retried forever on a rebase conflict
- open    L-031 (13 repeats): Every worker pull request edited the same shared files, so each landing conflicted with the rest
- open    L-022 (9 repeats): Progress timer counted a stuck job as progress
- open    L-023 (9 repeats): Scheduled tree missing a file for one pass
- open    L-034 (8 repeats): A rebase gave up on a middle commit although the finished branch merged with main cleanly
- open    L-013 (6 repeats): New install-list entry failed 'one sync late'
- open    L-018 (6 repeats): New control-center folder never reached the PC

### Break tests: 100%
- 6 of 6 guards are caught by a test when switched off.
- CAUGHT  approvals: only an APPROVED gate may be landed
- CAUGHT  merger: never push main, never force-push a merged PR
- CAUGHT  spending cap: no launch once the cap is reached
- CAUGHT  notification rule: only four kinds may push
- CAUGHT  secret scan: a key in a diff is caught
- CAUGHT  kill switch: ON means stopped

### Drills: 50%
- 4 of 8 scenarios have a passing drill.
- DRILLED  WSL crash (the Windows guard climbs: restart the task, then WSL)
- DRILLED  full disk (/tmp at 91%)
- DRILLED  expired Claude login
- DRILLED  stuck job
- no drill rebase conflict
- no drill duplicate gate
- no drill Cursor timeout
- no drill PC sleep and wake

### Test suite green: 10%
- 9 test file(s) failing (2469 tests, 12 failing). (log from 2026-10-18T17:21Z)
- FAILING control-center/test/agent-wake-triggers.test.js
- FAILING control-center/test/morning-summary-watch.test.js
- FAILING control-center/test/rick-chat-ux-lifecycle.test.js
- FAILING control-center/test/roadmap-10-slice2-archive-open.test.js
- FAILING control-center/test/runtime-sync-repair.test.js
- FAILING control-center/test/smoke.test.js
- FAILING control-center/test/stage-a-modernization.test.js
- FAILING control-center/test/stage-b-modernization.test.js
- FAILING control-center/test/stage-c-modernization.test.js

### Security: 100%
- PASS secret scan catches a key added in a diff
- PASS Command Center is not listening on a public address (Windows listeners on 8788: 127.0.0.1; the router has no inbound ports is Michael's to confirm: item rick-sec-network)
- PASS prompt-injection and abuse checks pass (scripts/rick-security-abuse-smoke.mts: passed; src/lib/rick-security/external-content.test.ts + least-privilege.test.ts: 14 passed, 0 failed)

### Error rate: 32.7%
- 12 errors in the last 24 hours; baseline 15.9 per day (the 7 days before the baseline was saved).
- Per day: 10-11=4 10-12=23 10-13=1 10-15=11 10-16=50 10-17=22 10-18=12

## History (after each landed pull request)
- 2026-10-18T17:21:19.961Z: 40% baseline (main at 3162da8a, full suite run 17:21Z)
- 2026-10-18T17:21:52.249Z: 41.5% baseline (main at 3162da8a, full suite run 17:21Z)
- 2026-10-18T17:42:51.715Z: 41.5% after pull request 406, 410, 411, 412, 413, 416, 419, 421, 422, 423, 424, 426, 427, 429, 430, 431, 432, 433, 434, 435, 439, 442, 444, 446, 448, 449, 451, 452, 453, 454, 456, 457, 458, 459, 460, 461, 462, 463, 464, 465, 466, 467, 468, 469, 470, 471, 472, 473, 474, 475, 476, 478, 479, 480, 481, 482, 483, 484, 485, 486, 488, 489, 490, 491, 492, 493, 494, 495, 496, 497, 498, 499, 500, 502, 503, 504, 505, 506, 507, 508, 509, 510, 512, 513, 515, 516, 519, 524, 526, 528, 529, 530, 532, 533, 534, 535, 536, 537, 538, 539, 540, 541, 542, 543, 544, 545, 546, 547, 548, 550, 551, 552, 553, 554, 555, 556, 557, 558, 559, 560, 561, 562, 563, 564, 565, 566, 567, 568, 569, 570, 571, 572, 573, 574, 575, 576, 577, 578, 579, 581, 582, 583, 584, 585, 586, 587, 589, 590, 591, 592, 593, 594, 595, 596, 597, 599, 600, 601, 602, 603, 604, 605, 606, 607, 608, 609, 610, 611, 613, 614, 616, 618, 620, 621, 622, 623, 624, 625, 627, 628, 629, 630, 631, 632, 634, 635, 636, 638, 639, 640, 641, 643, 644, 648, 649, 650, 651, 652, 656, 661, 667, 668, 669, 670, 671, 672, 673, 674, 675, 676, 677, 678, 679, 680, 681, 682, 683, 689, 690, 691, 692, 693, 694, 695, 696, 697, 698, 699, 700, 701, 702, 703, 704, 705, 706, 707, 708, 709, 710, 711, 712, 713, 714, 715, 716, 717, 718, 719, 720, 721, 724, 725, 727, 728, 730, 732, 733, 734, 736, 739, 747, 749, 751, 752, 753, 754, 758, 759, 760, 761, 762, 764, 765, 766, 767, 768, 770, 771, 772, 773, 774, 775, 777, 778, 779, 780, 781, 782, 783, 784, 785, 787, 789, 999520 landed
- 2026-10-19T00:09:37.215Z: 49.8% baseline under the final scoring rules

## How the score is made
Weights: guards 25, breaks 20, drills 15, suite 15, security 15, errors 10. Each area is the fraction of its checks that pass (errors: see below). Re-measure with `npx tsx scripts/rick-core-health.mts --write`.
Error rate: errors in the doctor log per day (counted by the narrow pattern in the script) against the 7-day baseline; at the baseline the area is 0%, at a quarter of it or less 100%.
