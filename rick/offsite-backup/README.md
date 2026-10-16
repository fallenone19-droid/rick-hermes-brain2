# Encrypted off-site backup

**Ships switched OFF** — nothing changes on your PC until you set `RICK_OFFSITE_BACKUP_ENABLED=1`.

## Why this exists

- **Nightly backup** (`rick-nightly-backup.ps1`) keeps local copies + an optional OneDrive **sync** mirror.
- **OneDrive sync is not a backup** (ransomware, accidental delete, account issues).
- **Off-site backup** wraps the latest nightly stamp in a **passphrase-encrypted** `.rickoffsite` file you store on USB or upload yourself.

## Enable (Michael, on Windows)

1. Choose a folder **not** under OneDrive, e.g.  
   `%LOCALAPPDATA%\Rick\backups\offsite-encrypted`  
   or `D:\RickOffsite\` on a USB drive.  
   Optional override: `RICK_OFFSITE_BACKUP_ROOT`.

2. Store a passphrase (12+ characters) in the password manager. On the PC, either:
   - `RICK_OFFSITE_BACKUP_PASSPHRASE` (session only), or
   - `RICK_OFFSITE_BACKUP_PASSPHRASE_FILE` pointing to a file with one line (file ACL: you only).

3. Turn on:

```powershell
setx RICK_OFFSITE_BACKUP_ENABLED "1"
```

Open a **new** PowerShell window after `setx`.

4. Run nightly backup, then off-site:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\rick-nightly-backup.ps1 -Once
powershell -ExecutionPolicy Bypass -File .\scripts\rick-offsite-backup.ps1 -Once
```

5. Copy the newest `rick-offsite-*.rickoffsite` to off-site storage.

Status file (no secrets): `%LOCALAPPDATA%\hermes\rick-offsite-backup\LAST_STATUS.json`

## Rebuild on a new PC

See `rick/REBUILD-RICK-NEW-PC-RUNBOOK.md`.

## CI / smoke

```bash
npm run smoke:offsite-backup
```
