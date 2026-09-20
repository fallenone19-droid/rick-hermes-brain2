# CANONICAL_REPO_RUNTIME_INTEGRATION — APPROVED RECEIPT (Slice A)

**Status:** `IMPLEMENTED` (Slice A)  
**Authorization:** `APPROVE_CANONICAL_REPO_RUNTIME_INTEGRATION`  
**Stage:** `canonical-repo-runtime-integration`  
**Date:** 2026-09-20  
**CANONICAL_REPO:** `michael-hall/rick-hermes-brain2`

```
AUTHORIZATION                      = APPROVE_CANONICAL_REPO_RUNTIME_INTEGRATION
STAGE_STARTED                      = YES
SLICE_A_STATUS                     = IMPLEMENTED
DISCORD_AUTO_UPDATE                = NO
DISCORD_E2E_REGRESSION             = DEFERRED
BUSINESS_OPERATIONS_GATE           = CLOSED
LIVE_AUTHORITY_DECISION_D          = NOT_AUTHORIZED
MULTI_AGENT_SYSTEM_COMPLETION_STARTED = NO
AUTHORITY_EXPANSION                = NO
LIVE_SECRET_ROTATION               = NO
TENANT_ISOLATION_VERIFIED          = YES (unchanged; display fixed)
ACCEPT_TENANT_ISOLATION_VERIFIED   = APPROVED (unchanged; not re-issued)
RE_ACCEPT_EXECUTED                 = NO
```

## Delivered (Slice A)

1. `scripts/rick-status.ps1` — parse `**Current:**` (was broken on `**Active`)
2. `scripts/sync-hermes.ps1` — write `RICK_RUNTIME_SYNC_MANIFEST.json` to Windows runtime + Hermes home
3. `control-center/lib/tenant-isolation-cert.js` + status/dev-state/server — read durable GAP-04 / HRS (fail-closed); stop hardcoding NO after ACCEPT
4. `src/lib/rick-canonical-repo-runtime/` — manifest schema + Discord commit/version verify (fail-closed, no auto-update)
5. Smoke `scripts/rick-canonical-repo-runtime-slice-a-smoke.ts`

## Explicitly NOT done

- Discord auto-update / controlled sync push to live gateway
- End-to-end Discord regression against live bot
- BOG open / Decision D / Multi-Agent
- Re-execution of `ACCEPT_TENANT_ISOLATION_VERIFIED`

## Next

Human merge after OpenAI hash bind. After merge, Michael runs Windows:

```powershell
cd "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
powershell -ExecutionPolicy Bypass -File .\scripts\sync-hermes.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\rick-status.ps1
```

Then optionally stamp Discord identity and verify (no auto-update):

```powershell
npx tsx scripts/rick-discord-version-verify.ts --write-identity --identity-root "$env:LOCALAPPDATA\hermes" --commit <brain-HEAD>
npx tsx scripts/rick-discord-version-verify.ts --identity-root "$env:LOCALAPPDATA\hermes"
```
