# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-09T20:30:00Z
CURRENT_STAGE=HERMES_POLL_SCRIPT_PACK
BRANCH=cursor/hermes-poll-script-pack-693d
PR=pending
HEAD=branch tip containing this handoff
BASE=main
BASE_SHA=9d759b4b39cf19b4513dcb05c933124b6e2a824a
WALLS=BOG_CLOSED Decision_D=NOT_AUTHORIZED HOURLY_UNATTENDED_POLLING=OFF
LAND_WITHOUT_APPROVED_GATE=FORBIDDEN
MERGE_AUTHORIZED=NO
```

# Current Status

PR457 landed. Gate `dhg_caf153f738b65168` is CONSUMED. Installed commit is `9d759b4b39cf19b4513dcb05c933124b6e2a824a`.

The post-approve auto-sync that was already loaded still failed `COMMIT_MISMATCH` (expected branch head `9d5c0ff2`, installed merge `9d759b4b`). That was the last bootstrap of the pre-457 code.

The scheduled poll then logged `DISCORD_SELF_HEAL=SKIP_TOOL_MISSING` because `%LOCALAPPDATA%\hermes\scripts` did not contain `rick-discord-live-activate.ps1` and the self-heal pack. Discord was `INSTALLED_PENDING_VERIFICATION`.

Re-activated on this PC through `rick-blocks\discord-activate.ps1`. Identity is `ACTIVE_VERIFIED_CURRENT` at `9d759b4b39cf19b4513dcb05c933124b6e2a824a`.

This branch makes sync install every script the scheduled poll and self-heal call into `hermes\scripts`, and the poll fails closed at startup if any are missing (`HERMES_SCRIPTS_STARTUP_CHECK=FAIL`, exit 2). Live-activate resolves the version verifier from `hermes\scripts` when the Desktop copy is absent.

# PC proof (this machine)

- Identity set to `INSTALLED_PENDING_VERIFICATION` with installed commit `9d759b4b` and verified commit cleared.
- Scheduled launcher: `wscript.exe //B C:\Users\falle\AppData\Local\hermes\rick-gates-ref-poll-launch.vbs`.
- Log `rick-gates-ref-poll-logs\poll-20261009162516.log`: `HERMES_SCRIPTS_STARTUP_CHECK=PASS`, `SELF_HEAL=PASS`, `DISCORD_STATE_AFTER=ACTIVE_VERIFIED_CURRENT`, `verifiedCommit=9d759b4b39cf19b4513dcb05c933124b6e2a824a`, `RICK_GATES_REF_POLL=PASS`.
- Identity after the launcher: `ACTIVE_VERIFIED_CURRENT` at that same commit.
- Smokes: `rick-gates-poll-dispatch-packaging`, `rick-discord-status-heal`.

# Next Exact Action

Open the PR, freeze COMPLETE with `--binary --full-index` on committed BASE..HEAD, Supervisor, publish `refs/rick-gates/<id>`. Rick's poll posts it. Michael Approves only. The land must leave Discord `ACTIVE_VERIFIED_CURRENT` and Rick must post a landed message.
