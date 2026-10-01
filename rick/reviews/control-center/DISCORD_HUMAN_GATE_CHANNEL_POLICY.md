# Discord human-gate channel policy (#ricks-approvals)

```
HUMAN_GATE_CHANNEL_NAME=#ricks-approvals
HUMAN_GATE_CHANNEL_VERIFIED=NO
HUMAN_GATE_CHANNEL_ID=UNRESOLVED
POLICY_STATUS=DESIGNATED_PENDING_ID_VERIFICATION
LIVE_GATE_DISPATCH=WAITING_EXTERNAL_DEPENDENCY
DUPLICATE_CHANNEL_CREATION=FORBIDDEN
CHANNEL_ID_FABRICATION=FORBIDDEN
FAIL_CLOSED_IF_UNVERIFIED=YES
DISCORD_CURRENT=YES
DISCORD_VERIFIED_COMMIT=0522bba7abad20bbd9e9909f93da36b9d7003b93
LIBRARY=src/lib/rick-discord-human-gate/
```

## Designated interface

Michael designated `#ricks-approvals` as the Discord channel for genuine
human-approval gates of the Autonomous Roadmap Execution system.

Per gate, Rick must present controls equivalent to:

- `[ ALLOW / APPROVE ]`
- `[ DENY ]`
- `[ DETAILS ]`

## Durable authority (Discord message is not the record)

1. Create durable human gate internally first  
2. Bind exact action/scope  
3. Send corresponding gate to `#ricks-approvals`  
4. Map Michael's Discord interaction back to that exact durable gate  
5. Revalidate bound state before execution  
6. Consume approval exactly once  
7. Reject replay, stale approval, wrong gate, wrong PR, wrong HEAD, wrong diff hash, or changed scope  
8. Record durable execution receipt  

## Channel ID rules

- If a stable Discord channel ID exists for `#ricks-approvals`, verify name→ID
  and persist/use that verified ID for routing.
- Do **not** create a duplicate `#ricks-approvals` if one already exists.
- Do **not** guess or invent a channel ID.
- If the existing channel cannot be verified, **fail closed** and report the
  exact blocker — do not route approval gates elsewhere.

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

## Task-state note

WAITING_HUMAN is a **task state**, not a global Rick stop. Other independent
safe roadmap work may continue while one gate awaits Michael in `#ricks-approvals`.
