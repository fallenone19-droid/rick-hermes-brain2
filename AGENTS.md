# Rick Hermes Brain — for Cursor agents

Michael’s Hermes agent is named **Rick**. This repo is the brain.

**LOCKED PLAN (canon):** `rick/LOCKED-PLAN.md` + `rick/ACTIVE-PHASE.md`. Phase-by-phase only — no skipping. Active = Phase 9 Opportunity Engine (on Phase 0–8). Flag STRAY if work jumps to Phase 10+, one-shot long videos, factory dumps, random MMO lists, or whole-book dumps. Flag STRAY if work jumps to Phase 9+, one-shot long videos, spam/coding/website/etsy-factory dumps, or whole-book dumps. Flag STRAY if work jumps to Phase 8+, one-shot long videos, spam/coding/website-factory dumps, whole-book dumps, or Etsy factory.

Brain priority (see `rick/BUSINESS-PLAN.md`): **Cursor** (director) → **Claude** (craft) → **Hermes/Rick** (execute on PC).

## Already done on his PC

- Hermes installed
- Ollama Cloud available
- Prefer model: **glm-5.3**
- Hermes home: `%LOCALAPPDATA%\hermes` (not `~\.hermes`)

## Your job as Cursor

1. Edit identity/skills/docs/config templates **in this repo**
2. Commit + push
3. Tell him to run on Windows:

```powershell
cd "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
git pull
powershell -ExecutionPolicy Bypass -File .\scripts\sync-hermes.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\verify-ollama.ps1
```

## Important paths

- Identity: `rick/SOUL.md` → `%LOCALAPPDATA%\hermes\SOUL.md`
- Skills: `.hermes/skills/`
- Windows sync: `scripts/sync-hermes.ps1`
- Auth check: `scripts/verify-ollama.ps1`
- Setup guide: `START.md`

## Do not

- Commit API keys or accept keys pasted in chat
- Point him at local Ollama unless he asks
- Use `qwen3.8-max` (not in his picker) — use **glm-5.3**
- Rename Rick back to Hermes/Jeeves unless he asks
- Write to `~\.hermes` on Windows
