---
name: ollama-ops
description: Connect Hermes to Ollama Cloud or local Ollama, pick models, and fix common endpoint mistakes.
---

# Ollama Ops

## Windows Hermes home

Config and `.env` live in `%LOCALAPPDATA%\hermes` (not `~\.hermes`).

## Cloud

In `%LOCALAPPDATA%\hermes\.env`:

```
OLLAMA_API_KEY=your_key
OLLAMA_BASE_URL=https://ollama.com/v1
```

Hermes config:

```yaml
model:
  provider: ollama-cloud
  default: "glm-5.3"
```

Rick’s daily driver on Michael’s account: **glm-5.3** (from the live Hermes picker).

Get a key: https://ollama.com/settings/keys  
Never store keys in this repo or paste them into Cursor chat.

Verify before chatting:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\verify-ollama.ps1
```

## Local (optional)

```bash
ollama serve
ollama pull gemma4:31b
```

- Base URL: `http://127.0.0.1:11434/v1`
- API key: blank / `no-key`

## Common failures

- Wrong Hermes folder on Windows → use `%LOCALAPPDATA%\hermes`
- HTTP 401 → rotate key at ollama.com/settings/keys; put full secret in `.env` only
- Wrong cloud base URL (`/api` instead of `/v1`) → `OLLAMA_BASE_URL=https://ollama.com/v1`
- Model id not in picker (e.g. `qwen3.8-max`) → use `glm-5.3` or another listed id
- Slow responses → `HERMES_API_TIMEOUT=300` (or higher) in Hermes `.env`
