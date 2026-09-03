# Hermes Brain

Cursor-authored mind for a **Hermes Agent** that runs on **Ollama Cloud** or **local Ollama**.

This repo is the durable brain: skills, memory, exportable Hermes config, and a cockpit UI so you can wire the model and chat before (or instead of) using the Hermes CLI.

## What you get

- **Cockpit** at `http://127.0.0.1:3847` — connect Demo / Cloud / Local, pick a model, chat with tools
- **Skills** under `.hermes/skills/` — `cursor-brain`, `ollama-ops`, `hermes-gateway`, `project-memory`
- **Hermes export** — generates `config.yaml` + `.env` snippets that point Hermes at this brain
- **Setup script** — `npm run setup:hermes` installs Hermes (if needed) and links configs

## Quick start (cockpit)

```bash
npm install
npm run dev
```

Open [http://127.0.0.1:3847](http://127.0.0.1:3847).

1. Stay on **Demo** to explore skills with no API key  
2. Or switch to **Cloud**, paste an [Ollama Cloud API key](https://ollama.com/settings/keys), pick e.g. `qwen3.5:cloud`  
3. Or switch to **Local** with Ollama running at `127.0.0.1:11434` and a tool model like `gemma4:31b`

Optional: put `OLLAMA_API_KEY` in `.env.local` so the server can use it without pasting each time.

## Recommended Qwen (Ollama Cloud)

For **books + YouTube + major coding** (fast and accurate):

| Use | Model | Why |
|-----|--------|-----|
| **Daily driver (Rick default)** | `qwen3.5:cloud` | Best all-rounder: reasoning, writing, coding, tools, vision |
| Heavy coding only | `qwen3-coder:480b-cloud` (if listed) | Coding specialist, long context |
| Ideation / outlines | stay on `qwen3.5:cloud` | Fast enough on cloud; no need to downshift |

```bash
hermes model
# → Ollama Cloud → qwen3.5:cloud
```

## Install Rick (was Jeeves)

Rick is the Hermes identity in this repo (`rick/SOUL.md`).

**Windows PowerShell** — see `rick/INSTALL.windows.md`

**macOS / Linux / WSL:**

```bash
bash scripts/install-rick.sh
hermes model   # Ollama Cloud → qwen3.5:cloud
hermes chat
```

Ask: `Who are you?` — should answer as Rick.

## Architecture

```text
You ──► Hermes Brain cockpit (this app)
           │
           ├─ Ollama Cloud  https://ollama.com/v1
           └─ Local Ollama  http://127.0.0.1:11434/v1

You ──► Hermes CLI / gateway
           │
           └─ skills.external_dirs → .hermes/skills (this repo)
```

**Cursor** authors the brain (skills + cockpit). **Ollama** is the model. **Hermes** is the full agent runtime (tools, messaging, learning loop).

## Env

| Variable | Where | Purpose |
|----------|--------|---------|
| `OLLAMA_API_KEY` | `.env.local` or `~/.hermes/.env` | Ollama Cloud auth |
| `OLLAMA_BASE_URL` | `~/.hermes/.env` | Must be `https://ollama.com/v1` for cloud |

## Scripts

| Command | What it does |
|---------|----------------|
| `npm run dev` | Cockpit on port **3847** |
| `npm run build` | Production build |
| `npm run setup:hermes` | Install/link Hermes to this brain |

## Notes

- Cloud tool-calling quality varies by model; prefer the recommended agentic cloud models in the cockpit.
- Local models need tool support and enough context (`num_ctx` ≥ 64k for serious Hermes sessions).
- API keys stay in localStorage (cockpit) or env files — never commit them.
