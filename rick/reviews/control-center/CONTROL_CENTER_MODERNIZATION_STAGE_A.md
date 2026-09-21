# Control Center Modernization — Stage A

**Authorization:** `CONTROL_CENTER_MODERNIZATION_STAGE_A`  
**Branch:** `cursor/control-center-modernization-stage-a-d930`  
**Night Shift merge capability:** remains `PARKED_HUMAN` / `ORIGIN_TOKEN_SCOPE` (not in this PR)

## Audit snapshot

| Field | Value |
| --- | --- |
| CURRENT_MAIN (at branch) | `5f1aa4f6ae7e6aebd9719c0988f49cb11f1896bb` |
| CONTROL_CENTER_FRAMEWORK | Node.js `http` ESM (not Next.js) |
| CONTROL_CENTER_ENTRYPOINT | `control-center/server.js` |
| CURRENT_AUTH | `cc_session` cookie · scrypt password · CSRF · TI-C5 bind |
| CURRENT_CHAT_CAPABILITY (pre) | None |
| CURRENT_FINANCIAL_CAPABILITY (pre) | None (BOG closed) |

## Stage A delivered

- Modern app shell (sidebar groups + top bar + mobile toggle)
- Home dashboard (Money / Rick / Tasks / Night Shift / Approvals / System + Sync card + timeline)
- Navigation destinations: Chat, Tasks hub, Activity, Income, Money Goals, Budget, Ads, System, Sync & Repair, Multi-AI locked
- Preserved all prior routes under System / Advanced links
- Income provider adapter stub · no fake revenue
- Money goals architecture · `GOAL_GRANTS_SPENDING_AUTHORITY=NO`
- Sync & Repair UI · read-only · `SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES=NO`
- External recovery path documented: `C:\Users\falle\AppData\Local\Rick\rick-canonical-sync.ps1`

## Walls

BOG CLOSED · Decision D NOT_AUTHORIZED · Multi-Agent NO · no secret rotation · no Night Shift restart
