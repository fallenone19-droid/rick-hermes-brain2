---
name: ollama-ops
description: Connect Hermes to Ollama Cloud or local Ollama, pick models, and fix common endpoint mistakes.
---

# Ollama Ops

## Cloud

```bash
export OLLAMA_API_KEY=your_key
export OLLAMA_BASE_URL=https://ollama.com/v1
```

Hermes config:

```yaml
model:
  provider: ollama-cloud
  default: "qwen3.5:cloud"
```

Recommended cloud models for agentic work:

- `qwen3.5:cloud`
- `glm-5.1:cloud`
- `kimi-k2.5:cloud`
- `minimax-m2.7:cloud`

Get a key: https://ollama.com/settings/keys

## Local

```bash
ollama serve
ollama pull gemma4:31b
```

Hermes custom endpoint:

- Base URL: `http://127.0.0.1:11434/v1`
- API key: blank / `no-key`
- Model: `gemma4:31b` (tool calling)

Raise context for agent work (Hermes wants large context):

```text
FROM gemma4:31b
PARAMETER num_ctx 64000
```

```bash
ollama create gemma4-64k -f Modelfile
```

## Common failures

- Wrong cloud base URL (`/api` instead of `/v1`) → set `OLLAMA_BASE_URL=https://ollama.com/v1`
- Local model without tools → chat only; switch to a tool-capable model
- Tiny default Ollama context (2048) → create a Modelfile with `num_ctx 64000`
- Slow CPU local → set `HERMES_API_TIMEOUT=1800` in `~/.hermes/.env`
