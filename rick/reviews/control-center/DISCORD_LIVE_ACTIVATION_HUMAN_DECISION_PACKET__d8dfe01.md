# Discord Live Activation — Human Decision Packet (NEW COMMIT AFTER PACKAGING MERGE)

```
ACTION=ACTIVATE_DISCORD_RICK_CURRENT_VERSION
REQUIRED_AUTHORIZATION=AUTHORIZE_DISCORD_LIVE_ACTIVATION
AUTHORIZED=NO
AUTHORIZED_BY=
AUTHORIZED_AT=
TARGET_COMMIT=d8dfe01e64170e3d665f69fae6391525904e9631
CURRENT_STATE=WAITING_WINDOWS_SYNC
DISCORD_STATE=INSTALLED_PENDING_VERIFICATION_UNTIL_SYNC
DISCORD_CURRENT=NO
PRIOR_ACTIVATION_COMMIT=0522bba7abad20bbd9e9909f93da36b9d7003b93
PRIOR_D66B0B6_PACKET=FORBIDDEN_REUSE
PRIOR_ACTIVATION_REUSE=FORBIDDEN
PR_382_MERGE_AUTHORIZATION_REUSE=FORBIDDEN
REASON=PACKAGING_MERGED_PLUS_POSTMERGE_DOCS_REQUIRES_WINDOWS_SYNC_THEN_FRESH_ACTIVATION_AT_TIP
LIVE_ACTIVATION_EXECUTED=NO
HUMAN_GATE_TRANSPORT_PROOF=BLOCKED_UNTIL_DISCORD_CURRENT_AND_SCRIPT_INSTALLED
```

## Packaging merge commit (content)

`ff80d26ee6275b74c6e26faf3664d0aa401d16b3` (PR #382 no-ff merge; contained in tip)

## Authority scope (if Michael authorizes)

ONLY after Windows sync installs this exact commit, activate Discord Rick CURRENT for:

`d8dfe01e64170e3d665f69fae6391525904e9631`

Do **not** activate at `d66b0b6…`. Do **not** reuse prior Discord activation authorizations.

## Not authorization

- PR #382 merge / packaging Supervisor APPROVE is not Discord activation authorization
- AUTHORIZE_MERGE_PR_382 consumed gate is not Discord activation authorization
- Prior Discord CURRENT at `0522bba7…` is not authorization for `ff80d26…`
- This packet does not authorize execution until Michael replies with an
  exact authorization naming TARGET_COMMIT=`d8dfe01e64170e3d665f69fae6391525904e9631`
  after Windows confirms that commit is installed and transport-proof.ps1 exists

## Hard walls

- BUSINESS_OPERATIONS_GATE=CLOSED
- LIVE_AUTHORITY_DECISION_D=NOT_AUTHORIZED
- AUTHORITY_EXPANSION=NO
- NO_SECRET_ROTATION / NO_SPEND / NO_PUBLISH / NO_CREDENTIAL_MUTATION
- HOURLY_UNATTENDED_POLLING=OFF
- AUTO_UPDATE=NO
- PR_382_AUTHORIZATION_REUSE=FORBIDDEN
- DO_NOT_ACTIVATE_DISCORD_AT_D66B0B6=YES

## Sync first (Windows)

```powershell
cd "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
powershell -ExecutionPolicy Bypass -File .\scripts\sync-hermes.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\rick-status.ps1
Test-Path ".\scripts\rick-discord-human-gate-transport-proof.ps1"
```

Expect installed commit = `d8dfe01e64170e3d665f69fae6391525904e9631` and transport-proof present.

## Approved command (only after fresh AUTHORIZE for this commit)

```powershell
powershell -ExecutionPolicy Bypass -File "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain\scripts\rick-discord-live-activate.ps1"
```

Then verify CURRENT, then:

```powershell
powershell -ExecutionPolicy Bypass -File "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain\scripts\rick-discord-human-gate-transport-proof.ps1"
```

Target: `#ricks-approvals` / `1555002829209600060`. Only after PASS: `LIVE_GATE_DISPATCH_STATUS=READY`.
