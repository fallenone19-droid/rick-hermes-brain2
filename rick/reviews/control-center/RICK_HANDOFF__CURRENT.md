# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-09T20:05:00Z
CURRENT_STAGE=DISCORD_ACTIVATE_INSTALLED_COMMIT
BRANCH=cursor/discord-installed-commit-heal-693d
PR=457
HEAD=branch tip containing this handoff
BASE=main
BASE_SHA=d587fe0057a38d78549edb828fdbaf0a0aadc144
WALLS=BOG_CLOSED Decision_D=NOT_AUTHORIZED HOURLY_UNATTENDED_POLLING=OFF
LAND_WITHOUT_APPROVED_GATE=FORBIDDEN
MERGE_AUTHORIZED=NO
```

# Current Status

Discord on this PC is `ACTIVE_VERIFIED_CURRENT` at the PR456 merge commit `d587fe0057a38d78549edb828fdbaf0a0aadc144` (re-activated before this branch).

PR456 auto-sync queued `merge_commit=null` and passed `bound_head` `501b0603` into live-activate. Identity was already the merge commit, so activation fail-closed `COMMIT_MISMATCH` and left Discord `INSTALLED_PENDING_VERIFICATION`.

This branch:

1. After canonical sync, activation and wake verify use `RICK_INSTALLED_COMMIT` (the merge commit that sync installed). A caller `bound_head` that differs is ignored (`EXPECTED_COMMIT_IGNORED_NOT_INSTALLED`).
2. Wake drain no longer falls back to `bound_head`. The merge result now includes `merge_commit` (`origin/main` when the CLI omits it).
3. Self-heal: if identity is `INSTALLED_PENDING_VERIFICATION`, re-activate with the installed commit and post once. Poll and auto-dispatch run it before a gate post.
4. Discord reports: `RICK LANDED` / `RICK FAILED` (with why) on auto-sync, and one `RICK DAILY` per UTC day (landed, failed, healed, open PENDING gates).

# PC proof (this machine)

- Live precheck `-ExpectedCommit 501b0603` → `COMMIT_MISMATCH` installed=`d587fe00`. Identity stayed `ACTIVE_VERIFIED_CURRENT`.
- Live precheck `-ExpectedCommit d587fe00` → commit check passed, then `IDENTITY_NOT_PENDING` because Discord is already current.
- Live `-ResolveOnly -ExpectedCommit 501b0603` → `ACTIVATION_COMMIT=d587fe00` from `RICK_INSTALLED_COMMIT.txt`.
- Live self-heal → `SELF_HEAL=NOT_NEEDED` at `d587fe00`.
- Live daily summary `-DryRun` → Discord `ACTIVE_VERIFIED_CURRENT`, open PENDING gates 0. Not posted.
- Smokes: `rick-discord-status-heal`, `rick-post-approve-auto-sync`, `rick-gates-poll-dispatch-packaging`, `rick-discord-gate-identity-current`.

Full canonical sync was not re-run. It fetches `/home/omni/rick-hermes-brain2`, which is 271 commits behind, and that checkout stays untouched.

# Authorization Status

PR 457 is open. WAITING_FREEZE → WAITING_SUPERVISOR → WAITING_HUMAN.

Michael's action on the gate is Approve in #ricks-approvals. No PowerShell.

# Next Exact Action

Push this branch, open the PR, freeze COMPLETE with `--binary --full-index` on committed BASE..HEAD, Supervisor, publish `refs/rick-gates/<id>`. Rick's poll posts it. Michael Approves only.
