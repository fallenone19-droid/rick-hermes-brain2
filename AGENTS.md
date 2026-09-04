# Rick Hermes Brain — for Cursor agents

Michael’s Hermes agent is named **Rick**. This repo is the brain.

## Already done on his PC

- Hermes installed
- Ollama Cloud connected
- Prefer model: **qwen3.8 max**

## Your job as Cursor

1. Edit identity/skills/docs/config templates **in this repo**
2. Commit + push
3. Tell him to run on Windows:

```powershell
cd "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
git pull
.\scripts\sync-hermes.ps1
```

## Important paths

- Identity: `rick/SOUL.md` → synced to `~/.hermes/SOUL.md`
- Skills: `.hermes/skills/`
- Windows sync: `scripts/sync-hermes.ps1`
- Setup guide: `START.md`

## Do not

- Commit API keys
- Point him at local Ollama unless he asks
- Rename Rick back to Hermes/Jeeves unless he asks
