# Decision: a real merge conflict is left alone and told once, not rebuilt automatically (L-002)

- **Asked** (Claude Code's report to Michael, 2026-10-19, question 2): on a real merge conflict should Rick (a) leave it alone and tell Michael once, or (b) also rebuild the change on a fresh branch and open a replacement pull request by itself (the design in `rick/plans/loop-lesson-fix-l-002.md`)?
- **Answered:** (a), by Michael, in his reply to that report (relayed to Claude Code in the 2026-10-20 session; recorded here by Claude Code on 2026-10-20 because the reply itself lives in his chat and the Handoff folder, not in this repository).
- **What it means for the code:** the first real conflict is recorded under the pull request and its head (never main's head), the pull request stays open and is not retried while it has that head, no failure is counted, Michael gets one alert. Only a new commit on the branch earns one new try. The plan's "NEEDS_HUMAN, refuse every later attempt" alternative is what is built; the rebuild by Rick himself is not.
- **To change it:** Michael says so; the replacement-pull-request design in the plan is still the place to start.
