# Permanent repo — rick-hermes-brain2

Browse: https://cursor.com/codebase/michael-hall/rick-hermes-brain2  
Visibility: **Private** (change in settings on that page)

Agent run: https://cursor.com/agents/bc-83df3fe9-da8f-40ab-a502-2ce14dfa2a0b

---

## Windows setup (saved checklist)

### Already done
- [x] Hermes talking as Rick
- [x] Ollama Cloud auth OK
- [x] `SOUL.md` in `%LOCALAPPDATA%\hermes`
- [x] `brain-routing` skill installed
- [x] Permanent repo created: `michael-hall/rick-hermes-brain2`
- [x] WSL install started (needs **reboot**)

### Do next (after reboot)

1. **Reboot Windows** (required for WSL).
2. Open **Ubuntu** from the Start menu — **not** PowerShell.
3. First launch: create a Linux username/password if asked.
4. In Ubuntu, run:

```bash
# Run in WSL. The repo lives on GitHub (fallenone19-droid/rick-hermes-brain2); Cursor Origin is retired (2026-12-22).
# ssh key: ~/.ssh/id_ed25519_github (ssh config Host github.com). Check: ssh -T git@github.com
git clone git@github.com:fallenone19-droid/rick-hermes-brain2.git
# Landing: commit on main, git push origin main; no pull requests, no gates (see CLAUDE.md).

### After clone — sync into Hermes (PowerShell)

```powershell
cd <path-to-rick-hermes-brain2>
powershell -ExecutionPolicy Bypass -File .\scripts\sync-hermes.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\rick-status.ps1
```

(`rick-status.ps1` may need to be pulled from the repo after clone.)

### Brain priority (locked)
1. Cursor — director  
2. Claude — craft  
3. Hermes/Rick — execute on PC  

See `rick/BUSINESS-PLAN.md`.
