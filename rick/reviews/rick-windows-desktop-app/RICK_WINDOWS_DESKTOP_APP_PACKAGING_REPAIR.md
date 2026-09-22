# RICK_WINDOWS_DESKTOP_APP_PACKAGING_REPAIR

Authorization: `APPROVE_RICK_WINDOWS_DESKTOP_APP_PACKAGING_REPAIR`

## Problem

Real Windows NSIS packaging of merged PR #329 reached electron-builder but
failed:

```
image desktop/rick-control-center/resources/icons/icon.png must be at least 256x256
```

(Previous asset was 64×64.)

## Fix

- Rasterize the **existing** canonical Rick mark
  (`control-center/public/icons/icon.svg`) to `icon.png` **512×512**
- Produce multi-resolution `icon.ico` (16–512)
- Point `build.win.icon` / NSIS installer icons at `icon.ico`
- Add deterministic packaging-icon validation tests
- Keep `OWNER_ICON_REQUIRED = YES` (final owner artwork deferred)

No Control Center rewrite. No brand redesign. No Permission Boundary / AI
Factory / Stage 2 / Night Shift.

## Status

```
RICK_WINDOWS_DESKTOP_APP = IN_PROGRESS
WINDOWS_REAL_MACHINE_ACCEPTANCE_REQUIRED = YES
PR_329 = MERGED (preserved)
```
