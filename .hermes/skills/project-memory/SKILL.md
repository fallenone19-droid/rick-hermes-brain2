---
name: project-memory
description: How to store user preferences and project facts in the Hermes Brain memory store.
---

# Project Memory

Memory file: `.hermes/memory/brain.json`

Shape:

```json
{
  "preferred_model": {
    "value": "qwen3.5:cloud",
    "updatedAt": "2026-09-03T00:00:00.000Z"
  }
}
```

## What to remember

- Preferred provider (cloud vs local)
- Default model id
- Messaging platforms in use
- Project paths the agent should treat as home
- Hard constraints (privacy: local-only, never push, etc.)

## What not to remember

- API keys or tokens (those belong in env / secret stores)
- One-off chat trivia

When the user states a durable preference, call `remember`. Before assuming defaults, call `recall`.
