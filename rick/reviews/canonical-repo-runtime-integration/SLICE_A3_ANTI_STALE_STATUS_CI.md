# Slice A3 — Anti-stale STATUS + Windows PS5.1 CI

**Authorization:** `APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A3_ANTI_STALE_STATUS_CI`  
**Date:** 2026-09-20  
**CANONICAL_REPO:** `michael-hall/rick-hermes-brain2`

```
SLICE_A3_STARTED = YES
SLICE_A3_SCOPE = ANTI_STALE_STATUS_CI
ANTI_STALE_STATUS_IMPLEMENTED = YES
RICK_STATUS_STALE_RUNTIME_DISPLAY = YES
CONTROL_CENTER_RUNTIME_SYNC_PANEL = YES
WINDOWS_PS51_NATIVE_CI_WORKFLOW = YES
DISCORD_AUTO_UPDATE = NO
LIVE_DISCORD_UPDATE_STARTED = NO
BUSINESS_OPERATIONS_GATE = CLOSED
LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
MULTI_AGENT_SYSTEM_COMPLETION_STARTED = NO
AUTHORITY_EXPANSION = NO
LIVE_SECRET_ROTATION = NO
TENANT_ISOLATION_VERIFIED = YES
```

## Delivered

1. `src/lib/rick-canonical-repo-runtime/anti-stale-status.ts` — derive `RUNTIME_STATUS` from schema v2 manifest + observed origin/main
2. `scripts/rick-status.ps1` — prints `RUNTIME_STATUS` / manifest-backed identities; WSL worktree HEAD informational only; `ACTIVE_PHASE_MANIFEST_FALLBACK`; ASCII / PS5.1-safe
3. `control-center/lib/runtime-sync-status.js` + `/runtime-sync` page — read-only Control Center panel
4. `.github/workflows/rick-canonical-repo-runtime-ps51.yml` — `windows-latest` PS 5.1 native parse CI
5. `scripts/rick-canonical-repo-runtime-ps51-native.ps1` — native Parser::ParseFile probe
6. `scripts/rick-canonical-repo-runtime-slice-a3-smoke.ts` + npm script

## Identity contracts

```
RICK_STATUS_CANONICAL_IDENTITY_SOURCE = RUNTIME_SYNC_MANIFEST
STALE_WSL_WORKTREE_HEAD_CAN_OVERRIDE_MANIFEST = NO
ACTIVE_PHASE_MANIFEST_FALLBACK = YES
RICK_STATUS_ASCII_SAFE = YES
KNOWN_MOJIBAKE_SEQUENCE_REMOVED = YES
CONTROL_CENTER_RUNTIME_SYNC_MUTATION = NO
A2_REAL_WINDOWS_BOOTSTRAP_EXECUTION = PASS
FUTURE_MANUAL_RESEED_AFTER_SUCCESSFUL_A2 = NO
A3_BOOTSTRAPPER_RESEED_REQUIRED_AFTER_MERGE = NO
```

## RUNTIME_STATUS values

| Status | Meaning |
|--------|---------|
| `CURRENT` | Manifest v2 canonicalCommit matches observed origin/main; components not NO |
| `STALE_RUNTIME` | Behind origin/main, component current=NO, or past optional maxAge |
| `MISSING_MANIFEST` | No `RICK_RUNTIME_SYNC_MANIFEST.json` |
| `INVALID_MANIFEST` | Present but not valid schema v2 |
| `UNKNOWN` | Manifest ok but observed origin/main unavailable |

## Explicitly NOT in A3

- Live Discord auto-update / gateway push
- Opening BUSINESS_OPERATIONS_GATE
- LIVE_AUTHORITY_DECISION_D
- Multi-Agent system completion
- Secret rotation / spend / publish / deploy
- Changing A2 bootstrapper transport (already on main as 2.0.4-a2)
- Executing Michael's LocalAppData reseed from this agent

## Walls

Stage 605 certification remains YES / APPROVED / ISSUED. Desktop remains DESTINATION_ONLY.
