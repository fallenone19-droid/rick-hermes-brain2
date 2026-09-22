# Packaging icons (temporary)

Source mark: `control-center/public/icons/icon.svg` (canonical Rick identity —
same geometry as `icon.svg` in this folder). **No redesign.**

| File | Role |
|------|------|
| `icon.svg` | Canonical vector mark (64 viewBox) |
| `icon.png` | 512×512 RGBA raster for packaging / docs (≥256 required by electron-builder) |
| `icon.ico` | Multi-resolution ICO (16–512) used by `build.win.icon` / NSIS |

Regenerate:

```bash
npm run generate-packaging-icons
```

```
OWNER_ICON_REQUIRED = YES
```

Final OMNI owner artwork remains deferred. These files exist so Windows NSIS
packaging does not fail on icon dimensions.
