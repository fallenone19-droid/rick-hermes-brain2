# Rick — free-tier model decision

Workload: books + YouTube + major coding on Hermes.
Constraint: free now; upgrade later.

## Decision (free — updated)

**`qwen3.8 max` is Pro — do not use it on free.**

### Primary (free): `qwen3.5 397b`

Best accuracy among your free options for books, scripts, and serious coding.

### Secondary (free): `qwen3.8 flash`

Use for fast outlines, titles, brainstorms — stretches free quota.

```text
hermes model
→ Ollama Cloud
→ qwen3.5 397b   (exact id as shown — may be qwen3.5:397b or qwen3.5:397b-cloud)
```

## Also try (free Hermes lanes)

If Ollama free feels weak or rate-limited:

1. **OpenCode Free** — `hermes model` → OpenCode Free (no API key)
2. Scroll Ollama Cloud for other free tags (often light/medium usage): e.g. `gemma4:31b`, `gpt-oss:120b`, `gpt-oss:20b` if they appear without a Pro lock
3. OpenRouter `:free` models (needs OpenRouter key; catalog rotates)

## When you subscribe (Pro+)

Then switch up:

1. **qwen3.8 max** — your preferred daily if you like that family
2. **deepseek-v4-flash** — best paid daily coding/agent value
3. **glm-5.2 / 5.3** — max coding accuracy
4. **kimi-k2.7-code / kimi-k3** — coding specialist / multimodal
