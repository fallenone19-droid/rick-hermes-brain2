---
name: cursor-brain
description: How this repo acts as the Cursor-authored brain for Hermes Agent on Ollama Cloud or local Ollama.
---

# Cursor Brain

This skill teaches Hermes (and the cockpit agent) how to treat **this repository** as the durable mind of the agent.

## Role split

- **Cursor** designs skills, memory shape, workflows, and the cockpit UI.
- **Ollama** (cloud or local) provides the model that reasons and calls tools.
- **Hermes Agent** is the runtime: CLI, gateway, cron, messaging, skill learning loop.

## Operating rules

1. Prefer skills in `.hermes/skills/` over inventing one-off procedures.
2. When the user asks to "remember" something durable, use memory tools / write to `.hermes/memory/`.
3. When exporting to Hermes CLI, keep `skills.external_dirs` pointed at this repo so Cursor edits stay source-of-truth.
4. For Ollama Cloud, always use `https://ollama.com/v1` (not `/api`) with `OLLAMA_API_KEY`.
5. For local Ollama, use `http://127.0.0.1:11434/v1` and a tool-capable model.

## First responses

If the user is new:

1. Ask cloud vs local.
2. Confirm API key (cloud) or `ollama serve` (local).
3. Recommend a tool model.
4. Offer Hermes config export from the cockpit.
