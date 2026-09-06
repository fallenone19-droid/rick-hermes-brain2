# CH06 - Claude handoff pack (long prose)

**From:** Rick (structure) -> Claude (craft), carried by Michael
**Source brief:** `rick/books/CH06-git-brain.md` (canon)
**Rule:** This pack is self-contained. Claude needs no other files.
**Transit:** Pure ASCII - no em-dashes, arrows, or curly quotes - so no clipboard or encoding step can mangle it.

---

## 1. Book frame (context for voice and scope)

- Book: Untitled production-agent book (working titles: "Rick: Build a Personal AI Agent That Actually Ships" / "Your Second Brain With Hands" / "Director / Craft / Execute")
- Premise: Chat is not a production system. This book shows how to run a named agent on your own PC - identity, skills, model routing, a git-backed brain - so books, video, and code actually ship
- Audience: Solo creators and indie builders who write, publish video, and ship code, tired of tool chaos
- Promise: One weekend to a standing agent (capability only - never specific earnings)
- Not this book: Model-theory deep dives, building a SaaS, prompt-meme collections
- Chapter position: Ch 6 of 12, mid Part II. Ch 2 named the agent and gave it a SOUL. Ch 3 assigned brains (Director / Craft / Execute) and teased that when Director writes truth, that truth lives in a git repo. Ch 4 put Hermes on the machine. Ch 5 wired models without drama. This chapter makes the brain durable: files in git, not vibes in a chat thread

## 2. Chapter assignment

Title: The git brain
Goal: Reader treats a git repo as the agent's source of truth and can run a pull then sync loop so Hermes matches the brain
Length: 2,500-3,500 words
Tone: Procedural, dry, practical. No butler or sycophant tone, no hype, no doomer lecture. Author voice is Michael's call later - write clean and direct, don't perform a personality. This is a how-the-loop-works chapter, not a git textbook

## 3. Must include

1. Why chat memory is not enough - the agent can "remember" a rule that contradicts the file on disk; chat threads drift, get summarized away, or fork into competing versions
2. Repo layout idea (conceptual, not a rigid tree dump): SOUL (identity), charter (what the agent is for / not for), skills (how it does work), outlines / briefs (structure for long work), scorecards / memory notes (what shipped, what broke). Name the categories and why each earns a place in the brain; do not invent a 40-folder taxonomy
3. Windows reality at example level: clone lives in WSL (or a real git checkout); Windows tools reach it via a UNC-style path pattern like `\\wsl$\DistroName\home\you\your-brain-repo`. Use placeholders - DistroName, you, your-brain-repo - not one person's private paths as if they were universal. State the pattern once clearly so a Windows reader can map it
4. One-shot sync mental model: pull latest brain from git, then copy / sync the relevant files into the Hermes home folder on the PC so the execute brain matches the repo. The exact script name can be generic ("your sync script" / "one pull-sync command") - teach the loop, not a product tour
5. What never goes in git: API keys, tokens, passwords, private vault dumps, anything that would hurt if the repo leaked. Show the rule with a fake placeholder like `***` if a key must appear - never a real-looking secret
6. Bridge to Ch 11 (weekly loop): this chapter teaches the brain and the sync; Ch 11 turns sync + ship + note into a weekly habit. One clean forward pointer, no habit sermon here

## 4. Must not

- A public SaaS git tutorial encyclopedia (no "learn GitHub in 40 screenshots" chapter)
- Forcing GitHub UI clicks as the only workflow - CLI, Origin, or any host is fine; the idea is repo + sync, not one website
- Pasting real secrets or realistic-looking keys
- Re-teaching full SOUL.md writing (Ch 2) or full Hermes install (Ch 4) or model routing (Ch 5)
- Butler / sycophant tone
- Fake "I made $10k with this stack" claims - no invented metrics, testimonials, or earnings of any kind

## 5. Beat outline (follow this order)

1. Open on the contradiction: the agent confidently cites a rule that the file on disk contradicts - chat memory lost to the file
2. Name the problem: chat is a scratchpad; production needs a source of truth that survives new threads, new devices, and next Tuesday
3. Introduce the git brain: a repo the Director writes into and the Execute brain syncs from - not "backup," source of truth
4. Walk the layout categories: SOUL, charter, skills, outlines/briefs, scorecards/notes - what each is for, what happens if it only lives in chat
5. Windows + WSL / UNC pattern: where the clone lives, how Windows reaches it, why that matters for sync scripts
6. The one-shot sync loop: pull, then sync into Hermes home; how to know it worked (ask a fact that only exists in a file)
7. Secrets boundary: what never enters the repo; where secrets actually live (env / local only) - short and firm
8. Close with locked CTA + one-line bridge to Ch 11 weekly loop

## 6. Open / close (locked)

- Open: The agent "remembers" a rule that contradicts the file on disk. Confidence is not correctness.
- Close CTA: Clone or open the brain repo; run one sync; ask the agent a fact that only exists in a file. End on that drill. One short bridge sentence to Ch 11 is allowed after the CTA, not instead of it: the weekly loop will turn this sync into habit.

## 7. Continuity notes (keep these true while writing)

- Assumes Ch 2: agent is named with a short SOUL - reference identity files, do not re-teach writing SOUL.md
- Assumes Ch 3: Director / Craft / Execute exists - Director writes truth into the repo; Execute syncs and checks on the PC; Craft still does long prose elsewhere. Do not rebuild the full assignment table
- Assumes Ch 4: Hermes (or the named agent) has a home folder on the machine - this chapter syncs INTO that home; do not re-install Hermes
- Assumes Ch 5 bridge: "no secrets in git" was seeded - this chapter owns the rule in full, briefly
- Pays off Ch 3 tease: when Director writes truth, it lives in git - now teach it
- Feeds Ch 7 (skills that earn their keep): skills live in the brain and sync; keep skill talk to layout, not skill design
- Feeds Ch 8 / 9 / 10: briefs and outlines live in the repo so lanes don't depend on chat archaeology
- Feeds Ch 11: sync is half the weekly loop - tease only
- Forward seed, Ch 12: contradictory memory / skipped sync / secrets in git are failure shapes - name the cost lightly if it serves a beat, do not write the full autopsy

## 8. Safety rules (non-negotiable)

- No invented metrics, income claims, testimonials, or "guaranteed" anything
- No API keys in prose - if a key must appear, it is *** and obviously fake
- Stay inside the brief: no new chapters, no tool catalogs, no features not listed above
- If a beat can't hit its word count honestly, end short rather than pad
- Example paths only: DistroName, you, your-brain-repo, %LOCALAPPDATA%\hermes as a pattern for "Hermes home on Windows" - not a tour of one author's machine

## 9. Deliverable format

Markdown. Section headings may follow the beats. 2,500-3,500 words. No frontmatter, no notes to the reader about the process - manuscript text only.

---

Packaged by Rick. Long prose: Claude. Publish: Michael L3. Vault: Michael Copy-Item only.
