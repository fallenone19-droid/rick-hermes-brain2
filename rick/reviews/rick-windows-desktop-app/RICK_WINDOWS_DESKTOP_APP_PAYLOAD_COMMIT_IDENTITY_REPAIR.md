# RICK_WINDOWS_DESKTOP_APP_PAYLOAD_COMMIT_IDENTITY_REPAIR

Authorization: `APPROVE_RICK_WINDOWS_DESKTOP_APP_PAYLOAD_COMMIT_IDENTITY_REPAIR`

## Problem

Windows packaging via `\\wsl$\Ubuntu\home\omni\rick-hermes-brain2` caused
Windows Git "dubious ownership", and the pack script continued with
`CONTROL_CENTER_SOURCE_COMMIT = UNKNOWN`.

## Fix (build-time only)

- Resolve source commit via **WSL-native git** for UNC-mapped WSL checkouts
- Fail closed if commit cannot be established (no UNKNOWN; no electron-builder)
- Do **not** mutate Windows `git config --global safe.directory`
- Installed app still requires no Git/PowerShell

## Status

```
RICK_WINDOWS_DESKTOP_APP = IN_PROGRESS
WINDOWS_REAL_MACHINE_ACCEPTANCE_REQUIRED = YES
```
