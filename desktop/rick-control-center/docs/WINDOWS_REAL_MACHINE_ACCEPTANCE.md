# Windows real-machine acceptance (Stage 1)

Overall `RICK_WINDOWS_DESKTOP_APP` stays **IN_PROGRESS** until this passes on
Michael’s PC. Automated CI does not replace it.

## Prerequisites

- WSL2 + Ubuntu
- Canonical runtime: `/home/omni/rick-canonical-runtime/control-center`
- Installer artifact: `Rick-Control-Center-Setup-0.1.0.exe`

## Procedure

1. Install `.exe` (per-user, no admin).
2. Launch from Desktop **Rick Control Center** icon.
3. Verify **no** PowerShell/cmd/WSL terminal window stays visible.
4. Verify startup screen phases appear.
5. Verify Control Center loads in the app window (`127.0.0.1:8788`).
6. Verify login/setup auth still required (no bypass).
7. Open **Multi-AI** — status should show COMPLETE.
8. Close the app.
9. Reopen from Start Menu — no duplicate backend / no SQLite wipe.
10. Confirm database files under Control Center `data/` remain intact (no delete/recreate).
11. Optional: uninstall + reinstall from Add/Remove Programs.

## Record

```
WINDOWS_REAL_MACHINE_ACCEPTANCE = PASS|FAIL
INSTALLER_VERSION =
NOTES =
```
