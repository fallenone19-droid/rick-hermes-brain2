# RICK HANDOFF — Payload commit identity repair

```
STAGE: rick-windows-desktop-app / payload-commit-identity-repair
STATUS: READY_FOR_HUMAN_MERGE (exact-tip bind in same run)
HUMAN ATTENTION REQUIRED: YES
NEXT ACTION: Human merge repair PR; Michael rebuilds installer and confirm CONTROL_CENTER_SOURCE_COMMIT is not UNKNOWN
```

## Authorization

`APPROVE_RICK_WINDOWS_DESKTOP_APP_PAYLOAD_COMMIT_IDENTITY_REPAIR`

## Defect

Windows packaging via `\\wsl$\Ubuntu\...` hit Windows Git dubious ownership and emitted `CONTROL_CENTER_SOURCE_COMMIT=UNKNOWN`.

## Fix

- Resolve commit via WSL-native git for UNC-mapped WSL checkouts
- Fail closed if unresolved (no UNKNOWN; no electron-builder)
- Never mutate Windows global git safe.directory
- Installed runtime still requires no Git

## Tests

```
desktop:test = PASS (47/47)
control-center npm test = PASS (62/62)
security:regression = PASS
```
