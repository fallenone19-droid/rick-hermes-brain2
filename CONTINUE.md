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
- **Coding training** — 4 live loops PASS (incl. bug-fix); clean stop or escalate

## Done (coding)
- [x] Drills C1–C20 PASS (prior session)
- [x] **Live patch #1 PASS** — insert coding-training skill line; `1645f10`
- [x] **Live patch #2 PASS** — API key len if/else (missing-safe); `1d5e448`
- [x] **Live patch #3 PASS** — pull-sync print short HEAD SHA (soft-fail); `94d35f1`
- [x] **Live patch #4 PASS** — bug fix from failing verify (path typo); `86de059`

## Normal loop

```powershell
powershell -ExecutionPolicy Bypass -File "\\wsl$\Ubuntu\home\omni\rick-hermes-brain2\scripts\pull-sync.ps1"
```

## Next session pick-up
1. `pull-sync`  
2. Stop / books CH11 / or escalate to two-file directed patch  
3. Optional: vault Copy-Item for `rick/coding/` 

## Brain priority
1. Cursor — director  
2. Claude — craft (only when Michael says go)  
3. Hermes/Rick — execute  
