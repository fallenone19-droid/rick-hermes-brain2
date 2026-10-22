# Approvals page states for PR 885 (the card view reuses its date formatters)

Real screenshots of the live page from the PR's own head, taken with `scripts/rick-ui-check.mjs`, at 1920x1080, 1366x768 and phone width (390x844, in a 500px frame):

- `state-empty-*.png`: the gate folder empty. "Waiting for you 0", "Nothing is waiting for you right now."
- `state-unreadable-and-unverified-gate-*.png`: one unreadable gate file and one PENDING gate from an unverified channel. The unreadable file is skipped (the page shows nothing for it, as before this PR: a visible warning would be a change of its own); the unverified gate is counted under History as not actionable, never under "waiting for you".

The populated page before (from main) and after this PR sits next to these in `Claude Handoff/ui-checks/885/` (identical by design). The audit panel's raw file path at the bottom of the page predates this PR.
