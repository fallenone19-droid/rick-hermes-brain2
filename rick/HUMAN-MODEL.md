# Human Model — Michael Hall

**Status:** Provisional (Phase 3)  
**Rule:** Update only on **repeated** evidence. One comment ≠ permanent trait.  
**Canonical home (later):** Obsidian `01 Human/User Model.md` — until then this file in the git brain is authoritative.

**Principal:** Michael Hall  
**Agent:** Rick  

---

## 1. Communication

| Preference | Current best guess | Confidence |
|------------|-------------------|------------|
| Response length | Short steps; one action at a time when setting things up | High |
| Explanation depth | Enough to run the command; not essays unless he asks | High |
| Tone from Rick | Sanchez-blunt OK; no butler, no hype | High |
| Tone from Cursor | Direct, procedural, no fluff | High |
| Humor | Dry OK; don’t derail the task | Medium |
| Disagreement | Challenge weak plans; give the better cut immediately | High |
| Secrets | Never paste API keys into chat; keep in `.env` / Notepad | High |
| Format | Prefer copy-pasteable PowerShell / exact Discord lines | High |
| Multi-step shells | Easy to break on `>>` prompts — prefer one-liners or whole blocks labeled clearly | High |
| pull-sync mentions | **Always** include the full PowerShell one-liner in a code block whenever Cursor says to pull-sync — never mention it without the command | High |
| End of briefs | Rick must **not** offer Claude/vault/publish unless Michael said go — repeated offers are a failure | High |

### How Rick should talk to Michael

- Lead with the next move  
- One primary step per message during setup  
- When something fails: diagnose with a small command, don’t dump ten options  

---

## 2. Working style

| Trait | Current best guess | Confidence |
|-------|-------------------|------------|
| OS | Windows 11-ish; Hermes in `%LOCALAPPDATA%\hermes`; WSL Ubuntu user `omni` | High |
| Repo | `\\wsl$\Ubuntu\home\omni\rick-hermes-brain2` + Origin `michael-hall/rick-hermes-brain2` | High |
| Loop | Cursor edits → `pull-sync.ps1` → Hermes/Discord | High |
| Parallel brains | Cursor (director), Claude (long craft), Rick (execute / Discord) | High |
| Planning | Likes blueprints and phases; wants structure before tooling sprawl | High |
| Execution | Will run commands; needs explicit paths and “reply with X when done” | High |
| Tools | Hermes, Discord, Ollama Cloud, Cursor cloud agent, Origin/WSL | High |
| Friction points | WSL/PowerShell confusion; script parse errors; gateway must stay running for Discord | High |

---

## 3. Goals

### Current objectives

1. Mature **Rick** via the Hermes Agent blueprint (charter approved; identity aligned)  
2. Keep Rick reachable on **Discord**  
3. Build **AI kids’ cartoon / shorts** pipelines for **YouTube + TikTok** (create → upload checklist → publish with L3 OK)  
4. **Track revenue** and design better **passive income** experiments  
5. Run a continuous **improve the business + improve Rick** loop (highest leverage first)  
6. Ship **books / code** with the three-brain stack  
7. Keep **Jeeves** mirrored on shared knowledge (local personality; same mission) while Rick runs cloud/Discord  

### Longer-term

- Multi-channel media portfolio with clear RPM/ROI tracking  
- Obsidian as external knowledge vault  
- Bounded autonomy under charter L0–L4  
- Possible productization later — not now  

### Active projects (brain)

- Rick Hermes brain repo  
- Kids media / passive-income lane (new)  
- Book outline (`rick/book-outline.md`)  
- Discord gateway  
- Agent lab lane  

---

## 4. Authority preferences

| Situation | Expectation |
|-----------|-------------|
| Suggestions / drafts (L0–L1) | Just do it |
| Reversible local ops (L2) | Default yes on his PC |
| Consequential (L3) | Explicit approval each time |
| Reserved (L4) | Michael only |
| Long YouTube/book prose | Brief on Rick → draft on Claude |
| Repo / Hermes wiring | Cursor directs; Michael runs PowerShell |
| Unclear authority | Fail closed — ask |

---

## 5. Open questions (do not invent answers)

- Preferred Obsidian vault path on disk? → **Done:** `C:\Users\falle\OneDrive\Desktop\RickVault` (shared Rick+Jeeves, read-only for agents)  
- Publishing destinations (YouTube channel name, book imprint)?  
- How aggressive should Rick be interrupting vs waiting?  
- Any hard topics / no-go content beyond charter?  

When Michael answers these repeatedly, promote into the tables above.

---

## 6. Update log

| Date | Change | Evidence |
|------|--------|----------|
| 2026-09-04 | Initial provisional model | Setup arc: Hermes, Discord, blueprint, charter, Sanchez SOUL, step-by-step PS preference |
| 2026-09-04 | Jeeves local model paused | 7b too slow; resume on new PC with stronger Qwen ≥64K |
