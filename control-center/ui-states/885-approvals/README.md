# Approvals page states for PR 885 (the card view reuses its date formatters)

Real screenshots of the live page at 1920x1080 from the PR's own head, taken with `scripts/rick-ui-check.mjs`:

- `state-empty.png`: the gate folder empty. "Waiting for you 0", "Nothing is waiting for you right now."
- `state-unreadable-and-unverified-gate.png`: one unreadable gate file (skipped, nothing shown for it) and one PENDING gate from an unverified channel (counted under History as not actionable, never under "waiting for you").

The populated page before (from main) and after this PR sits next to these in `Claude Handoff/ui-checks/885/` (identical by design).
