# Permanent repo — rick-hermes-brain2

Browse: https://cursor.com/codebase/michael-hall/rick-hermes-brain2  
Visibility: **Private** (change in settings on that page)

## Clone on Windows (via WSL)

Origin CLI works in WSL, not native PowerShell.

```bash
# Run in WSL (Origin CLI is not available in PowerShell)
# Install the Origin CLI
curl -fsSL https://downloads.cursor.com/origin/install.sh | sh

# Sign in (also sets up git credentials)
origin auth login

# Clone the repository
origin repo clone michael-hall/rick-hermes-brain2
```

If `origin` is not found after install:

```bash
echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.bashrc
source ~/.bashrc
```

Docs: https://cursor.com/docs/origin/cli

## After clone — sync into Hermes (PowerShell)

From the cloned folder (or the Windows path to that clone):

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\sync-hermes.ps1
```

That copies `rick/SOUL.md` and `.hermes/skills/*` into `%LOCALAPPDATA%\hermes`.
