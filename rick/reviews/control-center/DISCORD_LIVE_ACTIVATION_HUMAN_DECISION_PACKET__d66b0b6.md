# Discord Live Activation — Human Decision Packet (NEW COMMIT)

```
ACTION=ACTIVATE_DISCORD_RICK_CURRENT_VERSION
REQUIRED_AUTHORIZATION=AUTHORIZE_DISCORD_LIVE_ACTIVATION
AUTHORIZED=NO
AUTHORIZED_BY=
AUTHORIZED_AT=
TARGET_COMMIT=d66b0b6c0b66fb940b8afabc6a02ea5e8e0cbe1d
CURRENT_STATE=INSTALLED_PENDING_VERIFICATION
DISCORD_STATE=INSTALLED_PENDING_VERIFICATION
DISCORD_CURRENT=NO
PRIOR_ACTIVATION_COMMIT=0522bba7abad20bbd9e9909f93da36b9d7003b93
PRIOR_ACTIVATION_REUSE=FORBIDDEN
REASON=SYNC_INSTALLED_NEWER_CANONICAL_COMMIT_REQUIRES_FRESH_ACTIVATION
LIVE_ACTIVATION_EXECUTED=NO
HUMAN_GATE_TRANSPORT_PROOF=BLOCKED_UNTIL_DISCORD_CURRENT_AND_SCRIPT_INSTALLED
```

## Authority scope (if Michael authorizes)

ONLY activate Discord Rick CURRENT for the already-installed canonical commit:

`d66b0b6c0b66fb940b8afabc6a02ea5e8e0cbe1d`

Do **not** reuse authorization that applied only to `0522bba7abad20bbd9e9909f93da36b9d7003b93`.

## Not authorization

- Windows sync PASS is not live-activation authorization
- Prior Discord CURRENT at `0522bba7…` is not authorization for `d66b0b6…`
- PR #380 / Slice A Supervisor APPROVE is not Discord activation authorization
- This packet does not authorize execution until Michael replies with an
  exact authorization naming TARGET_COMMIT=`d66b0b6c0b66fb940b8afabc6a02ea5e8e0cbe1d`

## Hard walls

- BUSINESS_OPERATIONS_GATE=CLOSED
- LIVE_AUTHORITY_DECISION_D=NOT_AUTHORIZED
- AUTHORITY_EXPANSION=NO
- NO_SECRET_ROTATION / NO_SPEND / NO_PUBLISH / NO_CREDENTIAL_MUTATION
- HOURLY_UNATTENDED_POLLING=OFF
- AUTO_UPDATE=NO
- PR_380_AUTHORIZATION_REUSE=FORBIDDEN

## Approved command (only after fresh AUTHORIZE for this commit)

```powershell
powershell -ExecutionPolicy Bypass -File "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain\scripts\rick-discord-live-activate.ps1"
```

## Expected success

```
DISCORD_STATUS=CURRENT
ACTIVATION_STATE=CURRENT
VERIFIED_COMMIT=d66b0b6c0b66fb940b8afabc6a02ea5e8e0cbe1d
IS_CURRENT=true
```

Any commit/hash/state difference → FAIL CLOSED; do not promote.

## After Discord CURRENT (separate next step)

Only then run human-gate transport proof (after packaging fix is synced):

```powershell
powershell -ExecutionPolicy Bypass -File "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain\scripts\rick-discord-human-gate-transport-proof.ps1"
```

Channel identity remains verified:

```
HUMAN_GATE_CHANNEL_NAME=#ricks-approvals
HUMAN_GATE_CHANNEL_ID=1555002829209600060
HUMAN_GATE_CHANNEL_VERIFIED=YES
```
