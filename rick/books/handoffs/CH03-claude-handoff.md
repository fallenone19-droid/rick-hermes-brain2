# CH03 — Claude handoff pack (long prose)

**From:** Rick (structure) → **To:** Claude (craft) — carried by Michael  
**Source brief:** `rick/books/CH03-three-brains.md` (canon)  
**Rule:** This pack is self-contained. Claude needs no other files.

---

## 1. Book frame (context for voice and scope)

- **Book:** Untitled production-agent book (working titles: *Rick: Build a Personal AI Agent That Actually Ships* / *Your Second Brain With Hands* / *Director / Craft / Execute*)
- **Premise:** Chat is not a production system. This book shows how to run a named agent on your own PC — identity, skills, model routing, a git-backed brain — so books, video, and code actually ship
- **Audience:** Solo creators and indie builders who write, publish video, and ship code — tired of tool chaos
- **Promise:** One weekend to a standing agent (capability only — never specific earnings)
- **Not this book:** Model-theory deep dives, building a SaaS, prompt-meme collections
- **Chapter position:** Ch 3 of 12, end of Part I. Ch 1 framed the chat-vs-production gap; Ch 2 named the agent and gave it a SOUL. This chapter is the core idea of the whole book

## 2. Chapter assignment

**Title:** Three brains, one operator  
**Goal:** Reader can explain **Director / Craft / Execute** and assign any task to the right brain in ~30 seconds  
**Length:** 2,500–3,500 words  
**Tone:** Direct, dry, practical. No butler/sycophant tone, no hype, no doomer lecture. Author voice is Michael's call later — write clean and direct, don't perform a personality

## 3. Must include

1. Clear definition of each brain: **Cursor** (director — repo, systems, multi-file architecture), **Claude** (craft — long prose, scripts, chapters), **Hermes/Rick** (execute — production ops on the PC, Discord reachability, status, small patches)
2. One table: task types → which brain owns it
3. Example: **long YouTube script → Claude**; Hermes does hooks/titles/packaging, not the 3k-word draft by default
4. Example: **multi-file code architecture → Cursor**; Hermes verifies on PC / small directed ops
5. Example: **Discord reachability / pull-sync / status checks → Hermes**
6. What **never** to ask the execute brain to own: long unattended prose mills, silent money moves, self-granted publish authority
7. Why three specialized brains beat one overloaded chat window

## 4. Must not

- Deep LLM math / architecture papers
- Selling a specific SaaS
- Butler/sycophant tone
- Fake "I made $10k with this stack" claims — no invented metrics, testimonials, or earnings of any kind

## 5. Beat outline (follow this order)

1. The overloaded-chat failure — open on a creator with 40 chat tabs and zero shipped chapters/videos
2. Name the three roles
3. The assignment table
4. Walk three real tasks through the table: long script, code architecture, sync/status
5. Anti-patterns: one brain doing everything; the execute brain as novelist; the director brain as Discord bot
6. Close with the 30-second drill + CTA

## 6. Open / close (locked)

- **Open:** The 40-tabs creator. Zero shipped artifacts despite brilliant answers all week
- **Close CTA:** "Open Hermes and ask: 'Which brain handles a long YouTube script?'" — end on that drill, not a summary

## 7. Continuity notes (keep these true while writing)

- **Assumes Ch 2:** the agent is already named with a short SOUL. You may reference "the agent you named last chapter" — do not re-teach SOUL.md
- **Feeds Ch 8 (book lane), Ch 9 (YouTube lane), Ch 10 (code lane):** the three worked examples are previews of those chapters — keep each example tight enough that the lane chapter can expand it without contradiction
- **Forward pointer, Ch 6:** when the director brain "writes truth," that truth lives in a git repo — one line, tease only, no git teaching
- **Forward seed, Ch 12:** the anti-patterns in beat 5 get full autopsies in the failure-modes chapter — keep them concrete (name the failure, name the cost), don't resolve them
- **Appendix B seed:** the assignment table in beat 3 is the proto-version of the book's brain-routing cheatsheet — keep it clean and self-contained

## 8. Safety rules (non-negotiable)

- No invented metrics, income claims, testimonials, or "guaranteed" anything
- No API keys in prose — if a key must appear, it is `***` and obviously fake
- Stay inside the brief: no new chapters, no tool catalogs, no features not listed above
- If a beat can't hit its word count honestly, end short rather than pad

## 9. Deliverable format

Markdown. Section headings may follow the beats. 2,500–3,500 words. No frontmatter, no notes to the reader about the process — manuscript text only.

---

*Packaged by Rick. Long prose: Claude. Publish: Michael L3. Vault: Michael Copy-Item only.*