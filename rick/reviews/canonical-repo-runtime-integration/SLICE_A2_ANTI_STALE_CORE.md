# Slice A2 — Anti-stale core

**Authorization:** `APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A2_ANTI_STALE_CORE`  
**Date:** 2026-09-20  
**CANONICAL_REPO:** `michael-hall/rick-hermes-brain2`

```
ANTI_STALE_CORE_IMPLEMENTED = YES
CANONICAL_SOURCE_OF_TRUTH = origin/main
CONFIGURED_CANONICAL_REPO = /home/omni/rick-hermes-brain2
WINDOWS_RUNTIME_ROLE = DESTINATION_ONLY
DIRECT_WSL_UNC_REQUIRED = NO
PERMANENT_BOOTSTRAPPER = %LOCALAPPDATA%\Rick\rick-canonical-sync.ps1
MANUAL_ONE_FILE_BOOTSTRAP_REQUIRED_AFTER_A2 = NO
ATOMIC_STAGING = git archive exact SHA -> hash verify -> install -> manifest v2 LAST
DISCORD_AUTO_UPDATE = NO
BUSINESS_OPERATIONS_GATE = CLOSED
LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
MULTI_AGENT_SYSTEM_COMPLETION_STARTED = NO
SLICE_A3_STARTED = NO
```

## Delivered

1. `scripts/rick-canonical-sync.ps1` — permanent bootstrapper (fetch/verify/archive/stage/invoke)
2. `scripts/sync-hermes.ps1` — staging-only installer; delegates to bootstrapper; Desktop cannot be source
3. `rick/runtime/RICK_CANONICAL_SYNC.defaults.json`
4. Manifest schema v2 (`canonicalCommit`, component statuses, payloadHashes, walls)
5. `src/lib/rick-canonical-repo-runtime/anti-stale-core.ts` + smoke T1–T10, T15–T17, T18–T24

## Explicitly NOT in A2

- Control Center stale UI panel (A3)
- rick-status STALE_RUNTIME display model (A3)
- Windows PS 5.1 native CI job (A3)
- Live Discord update

## First-time bootstrap install (after merge)

```powershell
New-Item -ItemType Directory -Force -Path "$env:LOCALAPPDATA\Rick" | Out-Null
# Export bootstrapper from verified origin/main (one-time seed of the permanent entrypoint):
wsl -d Ubuntu -e bash -lc 'cd /home/omni/rick-hermes-brain2; git fetch origin main; git show origin/main:scripts/rick-canonical-sync.ps1' | Set-Content -Encoding ASCII "$env:LOCALAPPDATA\Rick\rick-canonical-sync.ps1"
powershell -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\Rick\rick-canonical-sync.ps1"
```

Thereafter Michael only runs the stable LocalAppData bootstrapper — no manual Desktop `sync-hermes.ps1` replace after merges.
