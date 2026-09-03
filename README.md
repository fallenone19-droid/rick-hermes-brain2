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

## Already have Hermes on your computer?

Do this on **your machine** (where `hermes` is installed), with a local clone of this brain repo:

```bash
# 1. From this repo root — links ~/.hermes to these skills (skips install if Hermes exists)
npm run setup:hermes
# or: bash scripts/setup-hermes.sh local

# 2. Ollama Cloud key
#    Create at https://ollama.com/settings/keys
#    Then edit ~/.hermes/.env:
#      OLLAMA_API_KEY=your_key
#      OLLAMA_BASE_URL=https://ollama.com/v1

# 3. Pick provider + model
hermes model
#    → Ollama Cloud → paste key if prompted → choose e.g. qwen3.5:cloud

# 4. Chat
hermes chat
```

**Fast path (no brain skills yet):** just run `hermes model`, pick **Ollama Cloud**, paste your key, then `hermes chat`. Wire this repo later with `npm run setup:hermes` when you want Cursor-authored skills.

**Local models instead of cloud:**

```bash
ollama serve
ollama pull gemma4:31b
bash scripts/setup-hermes.sh local
hermes chat
```

Official Ollama helper: `ollama launch hermes`  
Docs: [Ollama × Hermes](https://docs.ollama.com/integrations/hermes) · [local Ollama](https://hermes-agent.nousresearch.com/docs/guides/local-ollama-setup)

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
