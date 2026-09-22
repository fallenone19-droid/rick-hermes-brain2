# RICK HANDOFF — Control Center runtime payload repair

```
STAGE: rick-windows-desktop-app / runtime-payload-repair
STATUS: READY_FOR_HUMAN_MERGE (exact-tip bind in same run)
HUMAN ATTENTION REQUIRED: YES
NEXT ACTION: Human merge repair PR; Michael rebuilds installer + re-runs real Windows acceptance
```

## Authorization

`APPROVE_RICK_WINDOWS_DESKTOP_APP_RUNTIME_PAYLOAD_REPAIR`

## Defect

Installer launched a stale WSL canonical Control Center (missing modern UI such
as Chat with Rick) while Git source and Desktop sync were current.

## Repair

- Pack CC app files into `resources/control-center-payload` at build time
- Startup deploy to `/home/omni/rick-canonical-runtime/control-center`
- Staging + atomic promote; preserve data/.env/logs/SQLite
- Noop when already current; block overwrite under unknown backends
- No Git/PowerShell required for normal installed use

## Tests

```
desktop:test = PASS (34/34)
control-center npm test = PASS (62/62)
smoke:multi-agent-finalization = PASS
smoke:phase9 = PASS
smoke:rick-control-center-stage1/2/3 = PASS
security:regression = PASS
```

## Walls

```
RICK_WINDOWS_DESKTOP_APP = IN_PROGRESS
WINDOWS_REAL_MACHINE_ACCEPTANCE_REQUIRED = YES
BUSINESS_OPERATIONS_GATE = CLOSED
PERMISSION_BOUNDARY / AI Factory / Stage 2 = NOT STARTED
PR #314/#315 = UNTOUCHED
```
