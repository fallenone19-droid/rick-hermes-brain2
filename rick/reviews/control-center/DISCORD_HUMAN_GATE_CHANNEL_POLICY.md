# Discord human-gate channel policy (#ricks-approvals)

```
HUMAN_GATE_CHANNEL_NAME=#ricks-approvals
HUMAN_GATE_CHANNEL_VERIFIED=YES
HUMAN_GATE_CHANNEL_ID=1555002829209600060
POLICY_STATUS=VERIFIED_READY
LIVE_GATE_DISPATCH=READY
DUPLICATE_CHANNEL_CREATION=FORBIDDEN
CHANNEL_ID_FABRICATION=FORBIDDEN
FAIL_CLOSED_IF_UNVERIFIED=YES
DISCORD_CURRENT=YES
LIBRARY=src/lib/rick-discord-human-gate/
SLICE_B_LIVE_PATH=YES
```

## Designated interface

Michael designated `#ricks-approvals` (`1555002829209600060`) as the Discord
channel for genuine human-approval gates of the Autonomous Roadmap Execution system.

Per gate, Rick must present controls:

- `[ ALLOW / APPROVE ]`
- `[ DENY ]`
- `[ DETAILS ]`

## Durable authority (Discord message is not the record)

1. CREATE_DURABLE_GATE internally first  
2. BIND_EXACT_ACTION / scope / PR / HEAD / COMPLETE SHA / supervisor review  
3. DISPATCH_TO_VERIFIED_CHANNEL `#ricks-approvals`  
4. RECEIVE_INTERACTION → MAP_INTERACTION_TO_EXACT_GATE  
5. REVALIDATE bound state before execution  
6. APPROVE|DENY|DETAILS (DETAILS never authorizes)  
7. EXECUTE_ONLY_IF_AUTHORIZED → CONSUME_ONCE → DURABLE_RECEIPT  
8. Reject replay, stale approval, wrong gate/channel/message/PR/HEAD/diff/scope/identity  

## Walls (unchanged)

- NO_SECRET_ROTATION
- NO_SECURITY_POLICY_CHANGE
- NO_AUTHORITY_EXPANSION
- BUSINESS_OPERATIONS_GATE=CLOSED
- LIVE_AUTHORITY_DECISION_D=NOT_AUTHORIZED
- NO_SPEND_AUTHORITY
- NO_PUBLISHING_AUTHORITY
- NO_CREDENTIAL_MUTATION
- AUTO_UPDATE=NO
- HOURLY_UNATTENDED_POLLING=OFF

## Task-state note

WAITING_HUMAN is a **task state**, not a global Rick stop. Other independent
safe roadmap work may continue while one gate awaits Michael in `#ricks-approvals`.
