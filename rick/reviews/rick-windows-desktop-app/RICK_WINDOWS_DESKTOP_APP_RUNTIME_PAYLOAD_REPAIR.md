# RICK_WINDOWS_DESKTOP_APP_RUNTIME_PAYLOAD_REPAIR

Authorization: `APPROVE_RICK_WINDOWS_DESKTOP_APP_RUNTIME_PAYLOAD_REPAIR`

## Problem

After PR #329/#330, the Windows installer built and launched, but the app
started a **stale** Control Center at `/home/omni/rick-canonical-runtime`
that lacked modern Stage A+ UI (e.g. Chat with Rick). Source Git and Desktop
sync were current; the WSL canonical runtime was not.

## Fix

1. **Package** current `control-center` application files into Electron
   `resources/control-center-payload` at build time (manifest + hash).
2. **Deploy** on startup to `/home/omni/rick-canonical-runtime/control-center`
   via staging + atomic rename, preserving `data/`, `.env`, logs, SQLite.
3. **Noop** when deployed hash already matches packaged hash.
4. **Never** depend on `/home/omni/rick-hermes-brain2` for normal use.
5. **Never** use Windows Node against WSL SQLite.

## Status

```
RICK_WINDOWS_DESKTOP_APP = IN_PROGRESS
WINDOWS_REAL_MACHINE_ACCEPTANCE_REQUIRED = YES
CONTROL_CENTER_RUNTIME_FRESHNESS_REPAIR = PASS (tests)
```
