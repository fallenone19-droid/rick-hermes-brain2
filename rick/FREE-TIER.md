# Rick — free-tier model decision

Workload: books + YouTube + major coding on Hermes.
Constraint: free now; upgrade subscription later.

## Decision (do this now)

**Primary model: `qwen3.8 max`** (whatever exact id Hermes shows)

Why:

- Strongest of the free Qwen options you listed for accuracy
- Handles long-form writing (books/scripts) and serious coding in one brain
- Newer 3.8 line beats staying on 3.5 for a daily driver

**Secondary: `qwen3.8 flash`** — outlines, titles, brainstorms, quick edits (saves quota)

**Tertiary: `qwen3.5 397b`** — only if Max fails a hard coding/agent pass

```text
hermes model
→ Ollama Cloud
→ qwen3.8 max
```

## Free lanes Hermes can use (ranked for Rick)

| Rank | Lane | Pick | Notes |
|------|------|------|--------|
| 1 | Ollama Cloud free | **qwen3.8 max** | Your best available now |
| 2 | Ollama Cloud free | qwen3.8 flash | Speed / quota stretching |
| 3 | Hermes **OpenCode Free** | `hermes model` → OpenCode Free | Keyless; catalog rotates |
| 4 | OpenRouter `:free` | tool-capable `:free` coder | Needs `OPENROUTER_API_KEY`; list changes |
| 5 | Nous Portal `:free` | Step / Nemotron free tags | If you use Nous OAuth |

Skip light toys (`gpt-oss:20b`, tiny ministral) as Rick’s main brain — fine for throwaway chat, weak for books + agent coding.

## When you buy a subscription (switch later)

Preferred upgrade order for this workload:

1. **deepseek-v4-flash** — best free→paid daily coding/agent value (medium usage burn)
2. **glm-5.2 / glm-5.3** — top open coding benchmarks when you need max accuracy
3. **kimi-k2.7-code** or **kimi-k3** — coding specialist / multimodal YouTube assets
4. **deepseek-v4-pro** — heavy long agent runs (burns quota fast)

Until then: stay on **qwen3.8 max**.
