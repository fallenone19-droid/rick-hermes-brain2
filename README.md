# Rick Hermes Brain

Cursor-operated brain for **Rick** (Hermes Agent on Ollama Cloud).

**Read [`START.md`](START.md) first** — setup from scratch.

## Defaults

- Agent: **Rick** (`rick/SOUL.md`)
- Provider: **Ollama Cloud**
- Model: **qwen3.8 max**
- Work: books, YouTube, major coding

## Quick sync (Windows, after clone)

```powershell
.\scripts\sync-hermes.ps1
hermes model   # confirm qwen3.8 max
hermes chat
```

## Layout

| Path | Purpose |
|------|---------|
| `START.md` | First-time setup |
| `AGENTS.md` | Instructions for Cursor |
| `rick/SOUL.md` | Rick identity |
| `.hermes/skills/` | Hermes skills |
| `scripts/sync-hermes.ps1` | Apply repo → `%USERPROFILE%\.hermes` |
| `hermes/` | Config templates |
| `src/` | Optional cockpit UI |

## Cockpit (optional)

```powershell
npm install
npm run dev
```

http://127.0.0.1:3847
