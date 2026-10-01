# Discord Live Activation — Human Decision Packet (post PR #382 packaging)

```
ACTION=ACTIVATE_DISCORD_RICK_CURRENT_VERSION
REQUIRED_AUTHORIZATION=AUTHORIZE_DISCORD_LIVE_ACTIVATION
AUTHORIZED=NO
AUTHORIZED_BY=
AUTHORIZED_AT=
PACKAGING_MERGE_COMMIT=ff80d26ee6275b74c6e26faf3664d0aa401d16b3
ORIGIN_MAIN_AT_PACKET_WRITE=86161dc06b15bae1be9d1725a38aa9909de403c3
TARGET_COMMIT=PENDING_WINDOWS_SYNC_INSTALL
CURRENT_STATE=WAITING_WINDOWS_SYNC
DISCORD_STATE=INSTALLED_PENDING_VERIFICATION_UNTIL_SYNC
DISCORD_CURRENT=NO
PRIOR_ACTIVATION_COMMIT=0522bba7abad20bbd9e9909f93da36b9d7003b93
PRIOR_D66B0B6_PACKET=FORBIDDEN_REUSE
PRIOR_ACTIVATION_REUSE=FORBIDDEN
PR_382_MERGE_AUTHORIZATION_REUSE=FORBIDDEN
REASON=PACKAGING_MERGED_REQUIRES_WINDOWS_SYNC_THEN_FRESH_ACTIVATION_AT_INSTALLED_TIP
LIVE_ACTIVATION_EXECUTED=NO
HUMAN_GATE_TRANSPORT_PROOF=BLOCKED_UNTIL_DISCORD_CURRENT_AND_SCRIPT_INSTALLED
```

## Authority scope (if Michael authorizes)

1. Sync Windows to current `origin/main` tip (must contain packaging merge `ff80d26ee6275b74c6e26faf3664d0aa401d16b3`).
2. Confirm `scripts\rick-discord-human-gate-transport-proof.ps1` exists.
3. Record exact installed commit SHA from Windows.
4. Authorize Discord activation for **that exact installed SHA only**.

Do **not** activate at `d66b0b6…`. Do **not** reuse prior Discord activation authorizations. Do **not** reuse PR #382 merge authorization.

## Not authorization

- PR #382 merge / packaging Supervisor APPROVE is not Discord activation authorization
- Consumed gate `dhg_e1f56a170a118b3c` is not Discord activation authorization
- This packet is AUTHORIZED=NO until Michael names the exact Windows-installed commit

## Hard walls

- BUSINESS_OPERATIONS_GATE=CLOSED
- LIVE_AUTHORITY_DECISION_D=NOT_AUTHORIZED
- AUTHORITY_EXPANSION=NO
- HOURLY_UNATTENDED_POLLING=OFF
- DO_NOT_ACTIVATE_DISCORD_AT_D66B0B6=YES

## Sync first (Windows)

```powershell
cd "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
powershell -ExecutionPolicy Bypass -File .\scripts\sync-hermes.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\rick-status.ps1
Test-Path ".\scripts\rick-discord-human-gate-transport-proof.ps1"
```

Then report the exact installed commit. Fresh AUTHORIZE must name that SHA.
