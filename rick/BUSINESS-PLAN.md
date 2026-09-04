# Rick Hermes Agent — Business Plan & Brain Stack

Owner: Michael Hall  
Runtime: Hermes Agent on Windows (`%LOCALAPPDATA%\hermes`)  
Date: 2026-09-04

---

## 1. What you’re building

**Product:** A personal production agent named **Rick**, running on Hermes, that ships work across three lanes:

1. **Books** — outlines, chapters, edits, series continuity  
2. **YouTube** — hooks, scripts, packaging, upload checklists  
3. **Major coding** — architecture, implementation, refactors, tooling  

**Not building (yet):** a public SaaS, marketplace, or multi-tenant agent platform.  
**First milestone:** Rick reliably runs on your PC with a clear brain chain and one working chat path.

---

## 2. Your subscriptions (inputs)

| Sub | Role |
|-----|------|
| **Cursor** (this chat) | Architect + implementer. Edits the brain repo, writes scripts, walks you through PowerShell. |
| **Claude** | Deep writing / reasoning fallback. Long chapters, hard analysis, second opinion when Cursor isn’t the right cut. |
| **Hermes** | Always-on PC agent runtime. Tools, local files, chat loop, skills, SOUL identity. |
| **Ollama Cloud** | Models Hermes calls for on-PC inference (pick ones your plan actually unlocks). |

---

## 3. Brain hierarchy (decision)

### Priority brain (in charge of the system)

**#1 Cursor** — *priority brain / director*

- Owns architecture, repo, PowerShell steps, Hermes config, skills, and “what to do next”
- Best at code + system setup
- You talk to Cursor when building or fixing the agent

### Fallback 1

**#2 Claude** — *craft brain*

- Owns long-form book/YouTube drafts when you want max prose quality
- Second opinion on strategy and editing passes
- Used when Cursor says “take this brief to Claude” or when you’re writing offline from setup work

### Fallback 2

**#3 Hermes + Ollama model** — *execution brain on your PC*

- Owns day-to-day chat on the machine, tool use, memory/skills loop
- Runs when Cursor/Claude tabs are closed
- Model inside Hermes is **not** the director; it’s the worker Rick speaks through

### Model picks *inside* Hermes (separate from Cursor/Claude)

Until Ollama billing unlocks premium IDs, use whatever returns **OK** on your key:

| Slot | Recommendation | Notes |
|------|----------------|-------|
| Hermes daily | First model that passes a 5-token probe (not 402) | e.g. try `qwen3.5:397b`, `glm-5.3-flash`, `deepseek-v4-flash` |
| Hermes fast | Smaller/flash variant from the same list | Drafts, quick Q&A |
| Hermes code | Coding-oriented id from your picker if available | e.g. `kimi-k2.7-code` if not 402 |

`glm-5.3` stays **aspirational** until your Ollama plan stops returning HTTP 402 for it.

---

## 4. Who is in charge of each process

| Process | Lead brain | Fallback | Why |
|---------|------------|----------|-----|
| Business plan & priorities | **Cursor** | Claude | System design + sequencing |
| Hermes install / `.env` / PowerShell | **Cursor** → you run cmds | — | Cursor directs; you execute |
| SOUL / skills / sync scripts | **Cursor** | Hermes applies via sync | Repo is source of truth |
| Daily “hey Rick” chat on PC | **Hermes** | Cursor | Local runtime |
| Book chapter draft (long) | **Claude** | Hermes | Prose depth |
| Book outline / structure | **Cursor** or Claude | Hermes | Structure first |
| YouTube script (full) | **Claude** | Hermes | Retention writing |
| YouTube titles/hooks (batch) | **Hermes** | Claude | Fast iteration on PC |
| Major coding / repo changes | **Cursor** | Claude (review) | Best in IDE/agent |
| Debugging Hermes 401/402 | **Cursor** | — | Ops |
| Memory / continuity notes | **Hermes** skills + repo | Cursor | Lives with agent |
| “Ship this week” task list | **Cursor** | Claude | Director role |

**Rule of thumb:** Cursor designs and codes the agent. Claude writes the heavy creative. Hermes runs Rick on the machine.

---

## 5. Offer shape (when you sell later — optional)

For now this is **your** production agent. Later productization options:

1. **Setup service** — install Hermes + custom SOUL for creators (books/YouTube/code)  
2. **Brain pack** — skills + SOUL templates sold as a repo  
3. **Done-with-you** — weekly Cursor sessions + Hermes runtime  

Do not productize until Rick works for you for 2 solid weeks.

---

## 6. Success criteria (milestone 1)

- [ ] Ollama auth = HTTP 200  
- [ ] Hermes chat works on a **non-402** model  
- [ ] SOUL answers as **Rick**  
- [ ] Sync script points at `%LOCALAPPDATA%\hermes`  
- [ ] Written rule: Cursor director → Claude craft → Hermes execute  

---

## 7. Step-by-step build (PowerShell, one at a time)

Follow in order. Do **not** skip ahead.

1. **Probe which Ollama models work** (fix 402)  
2. Set Hermes default model to the first OK model  
3. Sync Rick SOUL into Hermes  
4. Chat test: “Who are you?”  
5. Add process-routing skill (when to escalate to Cursor/Claude)  
6. First real work slice (pick one: book outline OR YouTube hook batch OR small code task)

---

## Decision lock (confirm)

Unless you override:

- **Priority brain:** Cursor  
- **Fallback 1:** Claude  
- **Fallback 2:** Hermes (Rick on Ollama Cloud)  
- **Hermes model:** whichever probe returns OK first (not glm-5.3 until 402 is gone)
