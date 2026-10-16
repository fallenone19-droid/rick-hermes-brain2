# Rick — model decision

Workload: books + YouTube + major coding on Hermes (Ollama Cloud).

## Decision (locked from Hermes model list)

**Managers: `deepseek-v4-pro:0813` (fallback `gpt-oss:120b`)** since 2026-10-16. Chosen by the rick-evals model test (6 fixed tasks x 3 runs through Hermes: deepseek 95.7 average, gpt-oss 95.0, glm-5.3 93.3 with one timeout and about 3x slower). Details: `RickVault/03 Lessons/audit-2026-10-16/model-evals.md`.

**Hermes chat default: `glm-5.3`** (unchanged).

`qwen3.8-max` is **not** in the Ollama Cloud picker Hermes shows — it 404s. Do not use it.

```text
hermes model → Ollama Cloud → glm-5.3
```

| Model | Role |
|--------|------|
| **glm-5.3** | Daily driver — books, YouTube, major coding |
| glm-5.3-flash | Faster / lighter |
| kimi-k2.7-code | Coding-specialist sessions |
| deepseek-v4-flash | Fast efficient agent/coding |
| kimi-k3 | Multimodal / vision |
| qwen3.5:397b | Qwen fallback |

## Notes

Michael's live Hermes picker (subscription) includes glm-5.3, kimi-*, deepseek-v4-*, etc.
Always pick an id from that list — never invent model names.
