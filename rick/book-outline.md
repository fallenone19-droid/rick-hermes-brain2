# Book outline — Working Title

**Title options**
1. *Rick: Build a Personal AI Agent That Actually Ships*
2. *Your Second Brain With Hands: Hermes, Models, and Real Work*
3. *Director / Craft / Execute: Running a Three-Brain Creative Stack*

**Premise**  
Most “AI assistant” advice stops at chat. This book shows how to run a **production agent** on your own PC — identity, skills, model routing, and a git-backed brain — so books, YouTube, and code actually move.

**Audience**  
Solo creators and indie builders who write, publish video, and ship code — and are tired of tool chaos.

**Promise**  
In one weekend you can stand up a named agent (like Rick), wire cloud models, sync a durable brain from git, and know which brain does which job.

**Not this book**  
Model-theory deep dives, building a SaaS platform, or prompt-meme collections.

---

## Structure (12 chapters + appendix)

### Part I — Why most agents fail
1. **Chat is not a production system** — the gap between answers and shipped artifacts  
2. **Name the agent** — SOUL.md, voice, and why “helpful assistant” dies in week two  
3. **Three brains, one operator** — Director (Cursor) / Craft (Claude) / Execute (Hermes)

### Part II — Build the runtime
4. **Hermes on your machine** — install, home folder reality (`AppData` vs `~/.hermes`)  
5. **Models without drama** — Ollama Cloud, auth, 401 vs 402, picking a daily driver  
6. **The git brain** — repo as source of truth; clone, pull, sync  
7. **Skills that earn their keep** — routing, producer loop, windows-ops (not skill hoarding)

### Part III — Run the work
8. **Book lane** — outline → chapter brief → Claude draft → Rick packaging  
9. **YouTube lane** — hooks/titles on Hermes → long script on Claude → edit pass  
10. **Code lane** — Cursor owns the repo; Hermes verifies on the PC  
11. **The weekly loop** — one pull-sync, one shipped artifact, one memory note  

### Part IV — Keep it alive
12. **Failure modes** — wrong folder, pasted keys, personality overlays, billing locks  

### Appendix
- A. Windows command card (`pull-sync`, status, chat)  
- B. Brain-routing cheatsheet  
- C. Starter SOUL.md + skill list  
- D. Glossary (Hermes, Origin, WSL, UNC, SOUL)

---

## Series continuity (if this becomes a series)
- Book 1: stand up the agent (this outline)  
- Book 2: YouTube system with the same stack  
- Book 3: multi-project memory and team handoff  

## First drafting order (ship-fast)
1. Ch 3 (three brains) — core idea  
2. Ch 6 (git brain) — concrete  
3. Ch 8 (book lane) — dogfood this outline  
4. Ch 1 + 12 — frame and failures  
5. Fill Part II in install order  

**Optional variant (B11 PASS 2026-09-04):** Ch 3 → Ch 6 → **Ch 12 before Ch 8** — failure-mode insurance drafts cheap from scars; Ch 8 waits until the book lane is dogfooded end-to-end. Same destination, cheaper road.

## Chapter 3 one-page brief (ready for Claude)
**Goal:** Reader can explain Director / Craft / Execute and assign any task in 30 seconds.  
**Must include:** Cursor vs Claude vs Hermes table; “long YouTube script → Claude” example; what never to ask Hermes to own.  
**Tone:** Direct, dry, no butler cosplay.  
**Length target:** 2,500–3,500 words.  
**CTA:** Open Hermes and ask: “Which brain handles a long YouTube script?”

---

## Decision needed from you

**Training mode active (2026-09-04):** Keep this topic. Packs live under `rick/books/` (bible, doctrine, drills, CH01/CH03/CH06).  
Publish stays **L3**. Next drills: `rick/books/TRAINING-DRILLS.md` (start B1 → B4 → B5).

Still open later: lock one working title; expand more chapter briefs.
