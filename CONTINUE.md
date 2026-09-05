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

## Still outline-only (books)
- Ch 4 Hermes on your machine  
- Ch 5 Models without drama  
- Ch 7 Skills that earn their keep  
- Ch 11 Weekly loop  

## Active now
- **STOPPED for night (2026-09-05).** Tomorrow: **book craft lane** — train toward complete, error-resistant, good book (not solo Hermes manuscript).

## Done tonight (coding)
- [x] Live patches + autonomy **A0→A9** sealed (~90% bounded)
- [x] Hardening **H1–H5 PASS**
- [x] Real ticket: sync-jeeves paused tip; Brain HEAD; Exit code line
- [x] Second hardening battery **held for tomorrow** (optional)

## Tomorrow pick-up — book lane
1. `pull-sync`  
2. **Book craft training** (goal: complete book quality under three-brain stack):
   - Finish missing briefs: **CH04, CH05, CH07, CH11**
   - Continuity / fidelity drills (no invented TOC)
   - One chapter: brief → `go` → Claude long draft → Rick continuity check → Michael edit pass
   - Define “good book” bar: voice, promise, no fake metrics, chapter done-whens
3. Optional: vault Copy-Item for `rick/books/`  
4. Optional: second coding hardening battery (only if book work is done)

## Normal loop

```powershell
powershell -ExecutionPolicy Bypass -File "\\wsl$\Ubuntu\home\omni\rick-hermes-brain2\scripts\pull-sync.ps1"
```

## Brain priority
1. Cursor — director  
2. Claude — long prose craft (only when Michael says go)  
3. Hermes/Rick — briefs, continuity, verify, hard-stop  
4. Michael — edit / publish L3 

## Brain priority
1. Cursor — director  
2. Claude — craft (only when Michael says go)  
3. Hermes/Rick — execute  
