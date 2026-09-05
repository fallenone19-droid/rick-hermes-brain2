---
name: windows-ops
description: Pull the Rick brain from git and sync into Hermes on Michael's Windows PC.
---

# Windows ops

## Paths

- Repo WSL: `/home/omni/rick-hermes-brain2`
- Repo UNC: `\\wsl$\Ubuntu\home\omni\rick-hermes-brain2`
- Hermes home: `%LOCALAPPDATA%\hermes` (not `~\.hermes`)
- Kids media files: `rick/kids-media/` inside that repo
- Ignore stale `Desktop\rick-hermes-brain` bootstrap folder
- rick-status prints `Checked: <local timestamp>` and `PS version:` — freshness fields distinguishing fresh runs from scrollback
- rick-status prints `Brain HEAD: <short sha>` (soft-fail `unknown`) — which brain commit the status verified

## After Cursor updates the brain

Run in PowerShell (preferred one-shot):

```powershell
powershell -ExecutionPolicy Bypass -File "\\wsl$\Ubuntu\home\omni\rick-hermes-brain2\scripts\pull-sync.ps1"
```

That does: `git pull` in WSL → sync SOUL/skills → `rick-status`.

## Manual

```powershell
cd "\\wsl$\Ubuntu\home\omni\rick-hermes-brain2"
powershell -ExecutionPolicy Bypass -File ./scripts/sync-hermes.ps1
powershell -ExecutionPolicy Bypass -File ./scripts/rick-status.ps1
```

Use `./scripts/...` (forward slashes) in bash-like shells.

## Pitfall: `powershell.exe` from Hermes/bash vs `\\wsl$\` UNC

**Known:** Windows PowerShell started from a **normal Windows** window can `-File` a `\\wsl$\Ubuntu\...` path.

**Trap:** `powershell.exe` spawned from **Hermes / WSL bash** often cannot see `\\wsl$\...` — `-File` fails with “path does not exist” even when the file is real.

**Proven route (A4):** copy the repo script to a Windows temp path via WSL, `sha256sum` both sides (must match), then `-File` the temp copy. Do not “fix” by editing a different stale Desktop copy.

```bash
# example shape — adjust names; always hash-verify before trust
REPO=/home/omni/rick-hermes-brain2/scripts/rick-status.ps1
TMP=/mnt/c/Users/falle/AppData/Local/Temp/rick-status-verify.ps1
cp "$REPO" "$TMP"
sha256sum "$REPO" "$TMP"   # must be identical
powershell.exe -ExecutionPolicy Bypass -File 'C:\Users\falle\AppData\Local\Temp\rick-status-verify.ps1'
```

Prefer Michael’s native PowerShell + UNC for human verify when possible.

**Preferred for repo-cwd scripts (Get-RepoRoot / `$PSScriptRoot`):** launch via WSL interop so PowerShell inherits the repo cwd without git-bash mangling `\\wsl$\` → a broken path:

```bash
cd /home/omni/rick-hermes-brain2
wsl.exe -d Ubuntu -- bash -lc 'cd /home/omni/rick-hermes-brain2 && powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/sync-jeeves.ps1'
```

(From already-inside WSL, drop the outer `wsl.exe` and run `powershell.exe ... -File scripts/...` from the repo root.)

**Decision tree:** (1) Michael native Windows PowerShell + UNC when he’s at the keyboard → (2) WSL interop + repo cwd for Hermes-run scripts that need `$PSScriptRoot` → (3) temp-copy + sha256 fallback when UNC/`-File` fails.

## If git pull complains about local changes

```bash
cd ~/rick-hermes-brain2
git checkout -- scripts/sync-hermes.ps1
git pull --ff-only
```

## Never

- Paste API keys into chat
- Rewrite the whole Hermes `config.yaml` on sync
- Point Hermes at `C:\Users\falle\.hermes`
