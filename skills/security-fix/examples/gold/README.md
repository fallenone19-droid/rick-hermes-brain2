# Gold example: security-fix

## PR 732: rick-sec-approvals fails closed (grade B, by Claude Code, after three Cs)
- **Rule and attacker:** "a gate decision needs a provable audit row" / "a corrupt log must never let an approval through".
- **Enforced where every path passes:** the audit row is written FIRST in `decideDiscordGate`, which both the PC route and the phone route use; refusal leaves the gate file untouched.
- **Whole log:** every line parses, no sequence gap, prev_hash links, entry hashes match; a corrupt middle line, a tampered row and a deleted row are each refused.
- **No shortcut:** the hard-coded michael/owner acceptance was removed from both copies and the integrity check reads the env it is given, so narrowing the allowed list narrows who can approve.
- **Real routes:** `POST /approvals/discord-gate` and `POST /api/app/v1/approvals/<gate>` through the real server: actor 'owner' from the session; a corrupt log answers refusal and the gate stays PENDING.
- **Break test:** hard-coding the actor in `server.js` fails the route test (checked).
- Honest limits stated: `/night-shift/decide` has the same pattern but no route test yet; a land-time check that an APPROVED gate has an audit row is not in this PR.
