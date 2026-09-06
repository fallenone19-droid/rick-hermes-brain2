# Rick Hermes Brain

Cursor-operated brain for **Rick** (Hermes Agent on Ollama Cloud).

**Read [`START.md`](START.md) first** — clean restart path.  
**Business plan / brain priority:** [`rick/BUSINESS-PLAN.md`](rick/BUSINESS-PLAN.md)

## Defaults

- Agent: **Rick** (`rick/SOUL.md`)
- Provider: **Ollama Cloud**
- Model: **glm-5.3**
- Hermes home (Windows): `%LOCALAPPDATA%\hermes`
- Work: books, YouTube, major coding

## Quick sync (Windows)

```powershell
cd "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
powershell -ExecutionPolicy Bypass -File .\scripts\sync-hermes.ps1
# put fresh key in %LOCALAPPDATA%\hermes\.env — never in chat
powershell -ExecutionPolicy Bypass -File .\scripts\verify-ollama.ps1
hermes model   # Ollama Cloud → glm-5.3
hermes chat
```

## Layout

| Path | Purpose |
|------|---------|
| `START.md` | Clean start-over checklist |
| `AGENTS.md` | Instructions for Cursor |
| `rick/SOUL.md` | Rick identity |
| `.hermes/skills/` | Hermes skills |
| `scripts/sync-hermes.ps1` | Apply repo → `%LOCALAPPDATA%\hermes` |
| `scripts/verify-ollama.ps1` | Test Ollama Cloud auth (no key print) |
| `hermes/` | Config templates |
| `src/` | Optional cockpit UI |

**Locked plan:** [`rick/LOCKED-PLAN.md`](rick/LOCKED-PLAN.md) · active phase [`rick/ACTIVE-PHASE.md`](rick/ACTIVE-PHASE.md)

## Foundation (Phases 0–2)

```bash
npm install
npm run smoke:foundation   # phase0 + demo + phase1 + phase2 research
npm run dev                # cockpit http://127.0.0.1:3847
```

Phase 2 Research tools: `research_run`, `research_score`, `research_compare` (fixture-first; factories remain STRAY).
