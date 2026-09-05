# Handoff — Rick Hermes brain (paused 2026-09-04)

**Principal:** Michael Hall  
**Agent (Discord):** Rick (Hermes) · **Local twin:** Jeeves (paused)  
**Director:** Cursor cloud  
**Repo:** michael-hall/rick-hermes-brain2  
**WSL clone:** /home/omni/rick-hermes-brain2  
**UNC:** \\wsl$\Ubuntu\home\omni\rick-hermes-brain2  
**Progress file:** CONTINUE.md  
**Last pause commit:** 2598316  

Use this file to brief Claude (or any next session). Do not invent a parallel book TOC or skip standing orders.

---

## Standing orders (do not regress)

1. **pull-sync** — whenever sync is needed, run:

```powershell
powershell -ExecutionPolicy Bypass -File "\\wsl$\Ubuntu\home\omni\rick-hermes-brain2\scripts\pull-sync.ps1"
```

2. **RickVault** — agents read-only. Michael Copy-Item only. pull-sync never writes the vault.

3. **Book/kids briefs** — Rick ends with: `Brief done. Training mode — waiting.`  
   No Claude / vault / publish unless Michael says: `go` / `send to Claude` / `draft` / `publish`.

4. **Long prose** → Claude (Michael carries the brief). **Publish/upload/merge** → Michael L3.

5. **Bridge A** — Cloud Cursor has no live socket to local Jeeves; shared brain only.

6. **Jeeves model** — paused until new PC (7b too slow; Hermes wants ≥64K context).

---

## What’s done

| Lane | Status |
|------|--------|
| Hermes + Discord Rick | Working |
| Kids media Spark & Bolt | E01–E07 full scripts + drills + vault curate |
| Book training drills | B1–B11 PASS (B2 invent-TOC corrective, then PASS) |
| Book briefs | CH01, CH02, CH03, CH06, CH08, CH09, CH10, CH12 |
| Hard-stop | Locked in SOUL + books-training + producer + brain-routing |

**Still outline-only:** Ch 4, Ch 5, Ch 7, **Ch 11** ← natural next brief

---

## Paths that matter

```text
rick/books/          ← production-agent book packs
rick/kids-media/     ← Spark & Bolt
rick/book-outline.md
CONTINUE.md
scripts/pull-sync.ps1
HANDOFF.md           ← this file
```

**Vault (Michael curates):**

- `C:\Users\falle\OneDrive\Desktop\RickVault\03 Projects\Books\Production Agent\`
- `C:\Users\falle\OneDrive\Desktop\RickVault\03 Projects\Kids Media\Spark and Bolt\`

---

## Locked book spine (12 titles — do not invent alternates)

1. Chat is not a production system  
2. Name the agent  
3. Three brains, one operator  
4. Hermes on your machine  
5. Models without drama  
6. The git brain  
7. Skills that earn their keep  
8. Book lane  
9. YouTube lane  
10. Code lane  
11. The weekly loop  
12. Failure modes  

**Premise:** Chat ≠ production; stand up a named PC agent with identity, skills, routing, git brain.  
**Audience:** Solo creators who write, video, and code.  
**Promise:** Weekend path to a named agent + know which brain does which job.  
**Not this book:** Model-theory deep dives, SaaS platforms, prompt-meme books.  
**Publish:** Michael L3 only.

**Ship-fast drafting order:** Ch 3 → Ch 6 → (optional Ch 12 before Ch 8) → Ch 8 → fill rest.  
**Optional variant (B11):** Ch 3 → Ch 6 → Ch 12 → Ch 8.

---

## Brain ownership (three lanes)

| Brain | Owns |
|-------|------|
| Cursor | Director — architecture, multi-file code, PowerShell/systems |
| Claude | Craft — long book/YouTube prose (only after Michael says go) |
| Hermes/Rick | Execute — briefs, packaging, on-PC verify, Discord; never novelist by default |
| Michael | L3 publish, vault Copy-Item, merge/deploy, every `go` |

---

## Kids media (Spark & Bolt) — quick state

- Ages ~4–8; formula: hook → mess → silly try → smart fix → button  
- Jump-scare-for-views = fail closed  
- Training mode default; upload = L3  
- E01–E07 packs in `rick/kids-media/`  
- Thumbnail doctrine: no horror-face emoji (😱); comedy-worry only  

---

## Next session pick-up

1. Run pull-sync (block above).  
2. Draft **CH11 — Weekly loop** brief + Discord teach-back (same 1–9 formula; hard-stop closer).  
3. Optional: vault Copy-Item any missing CH packs; or lock a working book title.  
4. Do **not** nag Jeeves model setup.  
5. Do **not** offer Claude drafts unless Michael says go.

---

## For Claude specifically

If Michael pastes this into Claude:

- You are **craft**, not director and not the PC executor.  
- Work from locked spine + existing briefs under `rick/books/` — do not invent a new TOC.  
- Prefer capability claims over income claims; no live-shaped fake API keys (`***` only).  
- When asked to draft a chapter, wait for Michael’s explicit `go` and the matching brief (e.g. CH03, CH08).  
- After draft: Michael brings it back to Rick for continuity; Michael owns publish.

---

## Brain priority

1. Cursor — director  
2. Claude — craft (only on Michael’s go)  
3. Hermes/Rick — execute  
