# Saved progress

Open agent: https://cursor.com/agents/bc-83df3fe9-da8f-40ab-a502-2ce14dfa2a0b  
Repo: https://cursor.com/codebase/michael-hall/rick-hermes-brain2 (Private)

**Paused:** 2026-09-04 end of day.

## Done
- [x] Hermes chatting as Rick + brain-routing
- [x] Ollama auth OK
- [x] WSL clone + UNC path working
- [x] `pull-sync.ps1` one-shot working
- [x] Kids-media training E01–E07 + vault curate
- [x] Jeeves local model **paused** until new PC (7b too slow / sub-64K)
- [x] Book training: drills B1–B11 PASS (with B2 corrective)
- [x] Book briefs: CH01, CH02, CH03, CH06, CH08, CH09, CH10, CH12
- [x] Hard-stop locked: after briefs → “Brief done. Training mode — waiting.” (no Claude/vault/publish without `go`)
- [x] Books vault folder curated (re-copy new packs as needed)
- [x] Coding training lane started (`rick/coding/` + `coding-training` skill)

## Active now
- **CH03 Claude handoff locked** (`5b56a18`) — Michael carries pack to Claude for long prose
- Book spine 12/12 briefs complete

## Next (Michael)
1. Paste `rick/books/handoffs/CH03-claude-handoff.md` sections into Claude (`go` for prose)
2. Save draft into git when back (e.g. `rick/books/drafts/CH03-draft.md`)
3. Rick continuity pass → your edit → next chapter handoff

## Normal loop
```powershell
powershell -ExecutionPolicy Bypass -File "\\wsl$\Ubuntu\home\omni\rick-hermes-brain2\scripts\pull-sync.ps1"
```

## Done (books structure)
- [x] CH01–CH12 briefs on disk + BOOK-BIBLE updated  
- [x] CH04/05/07/11 + CH01 upgrade committed  

## Spot-check (Cursor)
- PASS overall: formula, safety, handoffs, continuity links  
- Nit: CH04/05/07 all label “Drafting order: Position 5” — cosmetic; fix later if desired  
- Path claim `%LOCALAPPDATA%\hermes` matches live stack  

## Normal loop
```powershell
powershell -ExecutionPolicy Bypass -File "\\wsl$\Ubuntu\home\omni\rick-hermes-brain2\scripts\pull-sync.ps1"
```

## Next (Michael)
1. `pull-sync`  
2. Tell Rick: `go` draft Ch 3 long-prose brief package for Claude (or hand CH03 pack to Claude yourself)  
3. You edit the Claude draft  

## Brain priority
1. Cursor — director  
2. Claude — Ch 3 prose (on go)  
3. Rick — continuity / next briefs  
4. Michael — L3  

## Normal loop
```powershell
powershell -ExecutionPolicy Bypass -File "\\wsl$\Ubuntu\home\omni\rick-hermes-brain2\scripts\pull-sync.ps1"
```

## Done recently
- [x] Autonomy A0–A9 + hardening H1–H5  
- [x] Discord paste kit  
- [x] **Book-creation lane:** skill + doctrine + shelf + genre tree + market/brainstorm/scoring/blueprint + sandbox `SANDBOX/SESSION-2026-09-06.md`

## Normal loop

```powershell
powershell -ExecutionPolicy Bypass -File "\\wsl$\Ubuntu\home\omni\rick-hermes-brain2\scripts\pull-sync.ps1"
```

## Next (Michael)
1. `pull-sync` + gateway restart (pick up `book-creation` skill)  
2. In `#books`: `let's write a book` (live session)  
3. Optional: paste kit for long concept cards  

## Brain priority
1. Cursor — director  
2. Claude — long prose (on go)  
3. Hermes/Rick — book session / briefs / continuity  
4. Michael — lock concepts, edit, L3  
