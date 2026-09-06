# RICK SYSTEM PLAN — LOCKED CANON

**Status:** LOCKED  
**Locked:** 2026-09-06  
**Source:** Michael + ChatGPT architecture plan  
**Rule:** Execute this plan to the letter. No skipping phases. If Michael strays, flag it and return to the active phase.

---

## Standing operating rules

1. This document is canon for what we build and in what order.
2. Work only on the **active phase**. Do not start later phases early.
3. Do not say "build all of this." Build foundation, then plug capabilities in one at a time.
4. Shared Obsidian (Cloud Rick <-> Local Rick) is a **fundamental architectural requirement**, not a retrofit.
5. Prior book-chapter drafting / Claude handoffs are **paused** unless the active phase explicitly requires them.
6. If a request skips ahead or conflicts with this plan, reply with: **STRAY** + which phase is active + what the plan requires next.

---

## System diagram (target architecture)

```
                         YOU
                          |
                          v
                  +---------------+
                  |      RICK     |
                  |   AI MANAGER  |
                  +-------+-------+
                          |
              Understand what you want
                          |
                          v
                  +---------------+
                  |   RESEARCH    |
                  | MARKET INTEL  |
                  +-------+-------+
                          |
                          v
                  +---------------+
                  |    PLANNER    |
                  | TASK MANAGER  |
                  +-------+-------+
                          |
          +---------------+---------------+
          v               v               v
       BOOKS           VIDEOS           CODING
          |               |               |
          v               v               v
       ETSY          SOCIAL MEDIA       APPS/WEB
          |               |               |
          +---------------+---------------+
                          v
                  +---------------+
                  |   EXECUTION   |
                  | AI + TOOLS    |
                  +-------+-------+
                          v
                  +---------------+
                  | VERIFICATION  |
                  | TEST / REVIEW |
                  +-------+-------+
                          v
                       RESULTS
                          |
                          v
                    OBSIDIAN VAULT
                          |
             +------------+------------+
             v                         v
        CLOUD RICK                 LOCAL RICK
```

---

## Priority tree

```
                 RICK
                  |
          +-------+--------+
          |                |
       CORE            INTELLIGENCE
          |                |
          |          MARKET RESEARCH
          |                |
          +--------+-------+
                   |
              1. BOOKS
                   |
              2. VIDEOS
                   |
              3. CODING
                   |
              4. ETSY
                   |
              5. OPPORTUNITIES
                   |
              6. AI FACTORY
                   |
              CLOUD + LOCAL
                   |
              AUTONOMOUS RICK
```

---

## Phases (build in this order — do not skip)

### PHASE 0 — Rick Core (ACTIVE FIRST)
Foundation that lets Rick become everything else. **Do NOT start with the book generator.**

Rick needs:
- Natural-language conversation
- Intent understanding (brainstorm vs command)
- Context awareness
- Persistent memory
- User preferences
- Project memory
- Task management
- Planning
- Research hooks
- Tool calling
- Skill loading
- Model selection / routing
- File management
- Web research
- Verification
- Error handling
- Approval system
- Progress reporting
- Obsidian integration

**Behavior target:** User can brainstorm in normal language ("I'm thinking maybe we should make a children's story about a little robot...") and Rick treats it as brainstorming, challenges the idea, offers stronger directions — not instant command execution.

### PHASE 1 — Obsidian as persistent brain
Structure the shared vault so Cloud Rick and Local Rick share **state**, not just notes.

```
/RICK
    /Core /Memory /User /Projects /Skills /Research
    /Decisions /Tasks /Experiments /Market Intelligence
    /Models /Agents /Logs

/BOOKS
    /Ideas /Research /Story Bibles /Manuscripts /Publishing

/VIDEOS
    /Channels /Research /Scripts /Characters /Scenes
    /Assets /Projects /Published

/CODING
    /Projects /Specifications /Architecture /Tests /Releases

/ETSY
    /Stores /Products /Research /Listings /Marketing /Analytics

/BUSINESS
    /Opportunities /Experiments /Revenue /Research

/AI_LAB
    /Models /Datasets /Training /Evaluations /Experiments /Deployments
```

### PHASE 2 — Research & Market Intelligence Engine
Question -> sources -> collect -> dedupe -> credibility -> extract -> patterns -> compare -> score -> recommend.

Output example shape: niche scores (demand, competition, cost, RPM, repeatability, IP, merch, book spinoff, long-term score). Not vague "kids videos are popular."

### PHASE 3 — Book Intelligence (#1 priority skill)
Dedicated BOOK INTELLIGENCE ENGINE + workflow:
1. Discovery (adaptive questions)
2. Market research
3. Opportunity analysis (scored concepts)
4. Brainstorm / challenge user
5. Book blueprint
6. Story Bible (persistent)
7. Write chapter by chapter
8. Editorial system
9. Publishing package
10. Publishing compliance (e.g. KDP AI disclosure checklist)

Patterns only — original work, no copying authors.

### PHASE 4 — Video Intelligence + Production (#2)
Video factory pipeline: research -> niches -> channels -> formats -> concepts -> script -> characters -> scenes -> storyboard -> assets -> short clips -> voice/music/SFX -> edit -> QC -> long + shorts.

**Critical:** Do not generate a 30-min video in one shot. Break into many short scenes, regenerate individually, assemble. Compliance layer from the start (YPP / kids content rules).

### PHASE 5 — Content Repurposing Engine
One long video -> shorts, TikToks, FB, quotes, blog, email, Pinterest package.

### PHASE 6 — Coding Engine (#3)
Full software manager loop: idea -> requirements -> market -> competitors -> spec -> UX -> architecture -> DB -> backend -> frontend -> AI layer -> test -> security -> deploy -> monitor.

Must: write -> run -> test -> inspect -> fix -> retest.

### PHASE 7 — Website Factory
Landing, SaaS, ecommerce, blogs, portfolios, web apps, dashboards, APIs, auth, payments, admin — and maintain them.

### PHASE 8 — Etsy Business Engine (#4)
Research -> evaluate -> design -> create -> mockups -> listing -> SEO -> marketing -> publish -> monitor -> improve. Human approval first; autonomy only after proven.

### PHASE 9 — Passive-Income Discovery Engine (#5)
Continuous opportunity search with scored dashboard. Not random "make money online" lists.

### PHASE 10 — AI Lab (#6)
AI factory: research -> problem -> requirements -> model -> data -> RAG/finetune/train -> test -> deploy -> monitor. Eventually sell AI systems to businesses.

### PHASE 11 — Model Manager
Rick Model Router across cloud + local model types. Never permanently tied to one model.

### PHASE 12 — Cloud / Local Hybrid
Task classifier routes private/cheap/offline vs powerful/specialized cloud. Results land in shared vault.

### PHASE 13 — Autonomy System
Levels 0 Advisor -> 1 Assisted -> 2 Execute -> 3 Supervised -> 4 Bounded -> 5 Autonomous business operator (escalate important decisions).

### PHASE 14 — Learn from results
AI -> action -> result -> measure -> learn -> update strategy -> next action. Apply to Etsy, YouTube, books, apps, businesses.

### PHASE 15 — Rick Command Center
Dashboard: active projects, market intelligence, Rick recommends.

---

## Cursor build stages (give to Cursor — map to phases)

| Stage | Name | Maps to |
|-------|------|---------|
| 1 | Rick Core | Phase 0 |
| 2 | Research Engine | Phase 2 |
| 3 | Book Intelligence | Phase 3 |
| 4 | Video Factory | Phase 4 (+5) |
| 5 | Coding Factory | Phase 6 (+7) |
| 6 | Etsy Factory | Phase 8 |
| 7 | Opportunity Engine | Phase 9 |
| 8 | AI Factory | Phase 10 |
| 9 | Local Rick | Phase 11–12 |
| 10 | Autonomous Rick | Phase 13–14 (+15) |

**Note:** Phase 1 (Obsidian structure) is part of Core foundation — do it with / immediately after Stage 1 Core, before Stage 2 Research.

---

## Active progress

| Item | Status |
|------|--------|
| **Active phase** | **PHASE 0 — Rick Core** |
| Active Cursor stage | Stage 1 — Rick Core |
| Phase 1 vault structure | Not started |
| Phase 2+ | Blocked until Phase 0 (+ Phase 1 structure) complete |
| Book / video / Etsy factories | Blocked — do not start |
| Prior CH03/CH06 book drafting | **PAUSED** — not the active phase |

---

## One thing we will NOT do

Do not tell Cursor "build all of this."  
Build foundation first. Plug capabilities into Rick one at a time.

---

## End goal (north star — not current work)

One system where Michael can say "Rick, I want to make money with this idea" and Rick understands intent, researches, challenges, plans, routes workers, executes, verifies, remembers, and improves — eventually including "build me an AI company."
