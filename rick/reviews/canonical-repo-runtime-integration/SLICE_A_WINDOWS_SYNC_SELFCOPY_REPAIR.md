# Slice A Windows sync self-copy repair — receipt

**Authorization:** `APPROVE_CANONICAL_REPO_RUNTIME_INTEGRATION` (bounded Slice A repair)  
**Date:** 2026-09-20  
**CANONICAL_REPO:** `michael-hall/rick-hermes-brain2`

```
ROOT_CAUSE = Control Center source resolved to Desktop sync folder (same path as RICK_WINDOWS_RUNTIME / default dest), so Copy-Item tried to overwrite server.js with itself and aborted before manifest write.
REPAIR = Same-path fail-safe skip + prefer WSL/RICK_CANONICAL_REPO over Desktop dest when resolving source
DISCORD_AUTO_UPDATE = NO
LIVE_DISCORD_UPDATE_STARTED = NO
TENANT_ACCEPT_REEXECUTED = NO
BUSINESS_OPERATIONS_GATE = CLOSED
LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
MULTI_AGENT_SYSTEM_COMPLETION_STARTED = NO
AUTHORITY_EXPANSION = NO
LIVE_SECRET_ROTATION = NO
```

## Behavior

- Source == dest → `Control Center already in runtime location; copy skipped`; continue; write `RICK_RUNTIME_SYNC_MANIFEST.json`
- Source != dest → existing copy behavior preserved
- `.env` still untouched

## Do not (this repair)

- Merge without OpenAI hash bind
- Ask Michael to rerun Windows sync until merged + postmerge verified
- Live Discord / BOG / Decision D / Multi-Agent / re-ACCEPT
