# Routing test sets: how each was made

`routing-cases.ts` was written by hand (Claude Code, 2026-12-18) from how Michael talks to Rick and from the old router's first failures. It was used while building the classifier, so it is in-sample.

`routing-heldout.json` (79 tasks), `routing-blind2.json` (85) and `routing-blind3.json` (90) were each written by a separate subagent started fresh for that one job, given only: who Michael is, the six worker kinds plus "ASK" with a one-line definition each, a request for about ten tasks per kind with varied, informal, typo-ridden wording, a share of deliberately tricky ones (a topic word pointing at the wrong kind), and the instruction "do not read any files, do not run any commands". None of them was shown the classifier, the router or the other sets. The labels are the writing agent's own; they were saved unchanged.

Order of events, so the numbers can be read honestly:
1. Set 1 was scored by the first classifier version before any tuning: 70%. The classifier was then tuned to it.
2. Set 2 was scored after that: 75%. It was then tuned to as well.
3. Set 3 was scored last and never tuned to: 76% before the "ask when two kinds are close" rule, 73% (6 confidently wrong) after it. That rule was chosen by measuring it across all sets, set 3 included, so the 73% is slightly flattered; a fourth fresh set is the next honest check.

Sets 1 and 2 are now regression sets (they show the rules still cover what they found), not an estimate for new wording. When Rick misroutes a real task, add it to `routing-cases.ts` with the right label.
