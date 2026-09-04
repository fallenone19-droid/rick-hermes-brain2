# Rick Hermes Brain — agent operating manual

This repository is **Rick's durable brain**. Cursor agents edit this repo; Hermes on Michael's Windows machine loads identity + skills from it.

## Owner goals

- Agent name: **Rick** (not Jeeves, not default Hermes)
- Provider: **Ollama Cloud** (subscription)
- Default model: **qwen3.8 max** (exact id may vary in `hermes model` list)
- Workload: books, YouTube videos, major coding

## What lives where

| Path | Purpose |
|------|---------|
| `rick/SOUL.md` | Rick identity → copy to `~/.hermes/SOUL.md` |
| `.hermes/skills/` | Skills Hermes should load |
| `hermes/config.cloud.yaml.example` | Ollama Cloud + skills path template |
| `hermes/.env.example` | `OLLAMA_API_KEY` + `OLLAMA_BASE_URL` |
| `scripts/sync-hermes.ps1` | Windows: apply this repo into `~/.hermes` |
| `src/` | Optional cockpit UI (`npm run dev`) |

## How Cursor should work

1. Change SOUL, skills, configs, and docs **in this repo**.
2. Commit and push to `main`.
3. Tell Michael to run (or run if on his machine):

```powershell
.\scripts\sync-hermes.ps1
hermes model   # confirm Ollama Cloud + qwen3.8 max
hermes chat
```

4. Do **not** put API keys in git. Keys stay in `~/.hermes/.env` only.

## Model policy

- Daily: `qwen3.8 max`
- Fast drafts: `qwen3.8 flash`
- Fallback: `qwen3.5 397b`
- See `rick/FREE-TIER.md` (model decision doc)

## Do not

- Commit secrets / API keys
- Revert Rick → Hermes default identity without asking
- Point Hermes at local `127.0.0.1:11434` unless Michael asks for local
