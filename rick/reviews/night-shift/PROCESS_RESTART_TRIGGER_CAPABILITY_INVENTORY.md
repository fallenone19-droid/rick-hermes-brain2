# Night Shift — Process Restart Trigger Capability Inventory

**Date:** 2026-09-19  
**Main tip at prep:** post-#205 (`a6cf186`+)  
**HOURLY_POLLING:** OFF  

See also: `NS_P71_PROCESS_RESTART_TRIGGER_HUMAN_DECISION_PACKET.md`  
Code mirror: `RESTART_TRIGGER_CAPABILITY_INVENTORY` in `src/lib/rick-night-shift/continuation-trigger.ts`

## Verdict

```
BEST_EXISTING_TRIGGER = cursor_subscribe_timer
CURRENTLY_IMPLEMENTED_TRIGGER = NONE (production)
CURRENTLY_AUTHORIZED_TRIGGER = NONE
NEW_INFRA_REQUIRED = NO (to call MCP timer) / YES (daemon|CI|spawn-API)
HUMAN_REQUIRED = YES (to arm)
NIGHT_SHIFT_READY_FOR_UNATTENDED_10H_RUN = NO
```

Persisted `ACTIVE` session state does not execute code. `bootResumeNightShiftFromDurableState`
only runs inside an already-started process.
