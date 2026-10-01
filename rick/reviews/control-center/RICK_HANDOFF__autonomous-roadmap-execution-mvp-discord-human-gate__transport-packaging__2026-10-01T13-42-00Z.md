# RICK HANDOFF — Transport-proof missing from Windows sync (packaging fix)

```
STAGE_ID=autonomous-roadmap-execution-mvp-discord-human-gate
RUN_ID=human-gate-transport-proof-packaging
TIMESTAMP=2026-10-01T13-42-00Z
RESULT=WAITING_HUMAN
MODE=PACKAGING_ROOT_CAUSE_PLUS_FIX
HUMAN_ATTENTION_REQUIRED=YES
CANONICAL_ORIGIN_MAIN=d66b0b6c0b66fb940b8afabc6a02ea5e8e0cbe1d
WINDOWS_SYNC_RESULT=PASS
DISCORD_STATE=INSTALLED_PENDING_VERIFICATION
DISCORD_CURRENT=NO
PRIOR_ACTIVATION_REUSE=FORBIDDEN
TRANSPORT_PROOF_SCRIPT_IN_CANONICAL_SOURCE=NO
TRANSPORT_PROOF_SCRIPT_IN_SYNC_COPY_LIST=NO
TRANSPORT_PROOF_SCRIPT_EXPECTED_WINDOWS_PATH=C:\\Users\\falle\\OneDrive\\Desktop\\rick-hermes-brain\\scripts\\rick-discord-human-gate-transport-proof.ps1
ROOT_CAUSE=Unmerged feature-branch-only script + not in A2 control-center/lib packaging / sync-hermes install list
PRODUCTION_FIX_REQUIRED=YES
FIX_BRANCH=cursor/human-gate-transport-proof-packaging-627b
PACKAGING_SMOKE=PASS
HUMAN_GATE_CHANNEL_VERIFIED=YES
CHANNEL_ID=1555002829209600060
DISCORD_TRANSPORT_TEST=BLOCKED
LIVE_GATE_DISPATCH_STATUS=BLOCKED
LIVE_AUTHORITY_EXECUTED=NO
SLICE_2_STARTED=NO
ROADMAP_ITEM_11_STARTED=NO
AUTHORITY_EXPANSION=NO
BUSINESS_OPERATIONS_GATE=CLOSED
LIVE_AUTHORITY_DECISION_D=NOT_AUTHORIZED
HOURLY_UNATTENDED_POLLING=OFF
```

## Evidence

- `origin/main` tip `d66b0b6` does **not** contain `scripts/rick-discord-human-gate-transport-proof.ps1`
- Script existed only on `cursor/mvp-discord-channel-verify-transport-627b` @ `9e455e8`
- `sync-hermes.ps1` previously special-cased only Discord verifier + live-activate from `control-center/lib`
- A2 archive allowlist includes `control-center/lib`, not arbitrary `scripts/*.ps1`

## Fix on this branch

- Byte-identical `scripts/` + `control-center/lib/rick-discord-human-gate-transport-proof.ps1`
- `sync-hermes.ps1` fail-closed install + post-sync existence check
- Packaging smoke PASS

## Discord activation

Fresh decision packet bound to TARGET_COMMIT=`d66b0b6c0b66fb940b8afabc6a02ea5e8e0cbe1d`.
Do not reuse `0522bba7…` activation authorization.
Do not run transport proof while Discord is PENDING.
