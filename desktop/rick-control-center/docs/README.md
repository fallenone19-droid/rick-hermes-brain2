# Rick Windows Desktop App — Stage 1

Authorization: `APPROVE_RICK_WINDOWS_DESKTOP_APP`

## Purpose

Package the **existing** Rick Control Center as an installable Windows desktop
application (Electron shell). Does **not** rewrite Control Center, Multi-AI,
or create a second Rick runtime.

## Product

| Field | Value |
|-------|-------|
| Product | Rick Control Center |
| App ID | `com.omni.rick.controlcenter` |
| Version | `0.1.0` |
| Framework | Electron |
| Backend | Canonical WSL Control Center at `/home/omni/rick-canonical-runtime/control-center` |
| URL | `http://127.0.0.1:8788` |
| Private Node | Linux Node `22.23.2` under `/home/omni/.local/share/rick-control-center/runtime/node/` |

## Commands

```bash
# Unit tests (no GUI)
npm --prefix desktop/rick-control-center test

# Dev (requires Electron + Windows/WSL for full boot)
npm --prefix desktop/rick-control-center run desktop:dev

# Package Windows installer (downloads verified Linux Node tarball; gitignored)
npm --prefix desktop/rick-control-center run desktop:package:win
```

Root aliases:

```bash
npm run desktop:test
npm run desktop:dev
npm run desktop:package:win
```

## Security defaults

- `nodeIntegration=false`, `contextIsolation=true`, `sandbox=true`
- Navigation allowlist: Control Center origin only
- External http(s) → system browser
- No auth bypass; no secrets in renderer
- Single-instance lock
- Never kill unrelated port owners
- Never delete SQLite DB/WAL on lock

## Code signing

`CODE_SIGNING = NOT_CONFIGURED` — unsigned installers may show SmartScreen.

## Updates

`WINDOWS_APP_UPDATE_SYSTEM = DEFERRED`

## Icon

Uses Control Center SVG brand mark + temporary PNG. `OWNER_ICON_REQUIRED = YES`
for final OMNI artwork.

## Real Windows acceptance (required before overall COMPLETE)

See `WINDOWS_REAL_MACHINE_ACCEPTANCE.md`.

## Walls

BOG CLOSED · Decision D NOT_AUTHORIZED · Night Shift parked · Permission Boundary
**not** started · AI Factory **not** started · Multi-Agent remains COMPLETE.
