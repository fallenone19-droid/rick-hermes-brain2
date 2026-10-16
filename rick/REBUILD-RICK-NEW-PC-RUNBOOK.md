# Rebuild Rick on a new PC (from scratch)

**Roadmap item:** `michael-rick-offsite-backup-4fb022`  
**Last updated:** 2026-10-16  
**Confidence:** HIGH for repo steps; MEDIUM until Michael runs the quarterly drill on real hardware.

OneDrive sync is **not** a backup. Treat encrypted `.rickoffsite` archives (plus git) as the recovery path.

---

## What you need before you start

| Item | Where |
|---|---|
| Git clone access | Origin CLI + `michael-hall/rick-hermes-brain2` |
| Encrypted off-site archive | Latest `rick-offsite-*T*-00-00Z.rickoffsite` on USB or cloud you control |
| Passphrase | Password manager (never in chat or email) |
| API keys | Password manager — names listed in backup `hermes/ENV_KEY_NAMES.txt` |
| WSL Ubuntu | Windows feature enabled (see `REPO-SETUP.md`) |

---

## Part A — Fresh Windows + WSL (new machine)

1. Install Windows updates and reboot.
2. Install **Ubuntu** from Microsoft Store; open it once and create the Linux user.
3. In Ubuntu, install Origin CLI and clone the brain repo (`REPO-SETUP.md` steps 4–5).
4. On Windows, clone or sync Desktop brain folder:

```powershell
cd "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
powershell -ExecutionPolicy Bypass -File .\scripts\sync-hermes.ps1
```

5. Run status (no secrets printed):

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\rick-status.ps1
```

---

## Part B — Restore encrypted off-site backup (drill-tested path)

**Never** extract an archive directly over `%LOCALAPPDATA%\hermes`. Restore files **by hand** into the right folders after you understand what is inside.

### B1. Locate the archive

Default creation path (when enabled):

`%LOCALAPPDATA%\Rick\backups\offsite-encrypted\rick-offsite-<stamp>.rickoffsite`

Copy one archive from USB/cloud onto the new PC (any folder outside OneDrive is fine).

### B2. Decrypt and inspect (WSL)

From the repo root in WSL, with passphrase in the environment (session only):

```bash
cd ~/rick-hermes-brain2
export RICK_OFFSITE_BACKUP_PASSPHRASE='(from password manager)'
npx tsx scripts/rick-offsite-restore-inspect.ts --archive /path/to/rick-offsite-....rickoffsite --out /tmp/rick-restore-inspect
```

Inspect `/tmp/rick-restore-inspect/<stamp>/` — expect `hermes/`, `control-center-data/`, `training/`, `MANIFEST.json`.

### B3. Restore Hermes state (no `.env` values in backup)

1. Copy `hermes/*` from the stamp into `%LOCALAPPDATA%\hermes\`, **except** do not copy a plaintext `.env` from backup (nightly backup excludes secret values).
2. Open `hermes/ENV_KEY_NAMES.txt` — recreate `%LOCALAPPDATA%\hermes\.env` with the same key names and **new** values from the password manager.
3. Copy `control-center-data/app.db` (+ `-wal` / `-shm` if present) into the Control Center data dir used on this PC (see `CONTROL_CENTER_DATA_DIR` if set; default is repo `control-center/data` on dev, runtime path on desktop app).

4. Copy `training/rick-learning-system.json` into `%LOCALAPPDATA%\hermes\memory\` if present.

### B4. Re-auth providers

```powershell
cd "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
powershell -ExecutionPolicy Bypass -File .\scripts\verify-ollama.ps1
```

Repeat for Discord/Cursor keys using the existing `set-*-key.ps1` scripts (keys stay local).

### B5. Prove backups again

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\rick-nightly-backup.ps1 -Once
```

Enable off-site when ready (see `rick/offsite-backup/README.md`).

---

## Part C — Quarterly drill (keep this runbook honest)

On the **current** PC, once per quarter:

1. `rick-nightly-backup.ps1 -Once` — must PASS.
2. Set `RICK_OFFSITE_BACKUP_ENABLED=1`, passphrase, and `RICK_OFFSITE_BACKUP_ROOT` to a **non-OneDrive** folder or USB drive letter.
3. `rick-offsite-backup.ps1 -Once` — must print `OFFSITE_BACKUP=PASS` and `RESTORE=PASS`.
4. Copy the `.rickoffsite` file to off-site media; delete the copy on the drill USB if it was only for testing.

Record the date in RickVault `02 Current State` notes.

---

## Failure modes

| Symptom | Likely cause | Fix |
|---|---|---|
| `OFFSITE_BACKUP=SKIP reason=DISABLED` | Expected until enabled | Set `RICK_OFFSITE_BACKUP_ENABLED=1` |
| `DESTINATION_FORBIDDEN` | Path under OneDrive | Use `LOCALAPPDATA\Rick\backups\offsite-encrypted` or USB |
| `NIGHTLY_STAMP_NONE` | No nightly backup yet | Run `rick-nightly-backup.ps1 -Once` first |
| `PASSPHRASE_MISSING` | Env not set | Use passphrase file path env var |

---

## Related docs

- `START.md` — clean Hermes bootstrap
- `REPO-SETUP.md` — Origin + WSL clone
- `rick/offsite-backup/README.md` — enable switches and env vars
- `scripts/rick-nightly-backup.ps1` — local nightly copies (not off-site)
