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
- **Coding autonomy ladder** — **A0→A5 PASS** (full ladder). Clean stop.

## Done (coding)
- [x] Drills C1–C20 PASS (prior session)
- [x] **Live patch #1–#4 PASS** (insert / logic / capture / bug-fix)
- [x] **A1 PASS** — propose then patch; `d4269ed`
- [x] **A2 PASS** — diagnose from fail (recover from wrong theory); `9ef6f56`
- [x] **A3 PASS** — bounded ticket → Checked timestamp; `9a6a502`
- [x] **A4 PASS** — self-verify + honest UNC note; `392aff3`
- [x] **A5 PASS** — two-file mechanical + duplicate-go no-op; `753acda`

## Normal loop

```powershell
powershell -ExecutionPolicy Bypass -File "\\wsl$\Ubuntu\home\omni\rick-hermes-brain2\scripts\pull-sync.ps1"
```

## Next session pick-up
1. `pull-sync`  
2. Real work under A1–A4 pattern, or books CH11  
3. Optional: vault Copy-Item for `rick/coding/` 

## Brain priority
1. Cursor — director  
2. Claude — craft (only when Michael says go)  
3. Hermes/Rick — execute  
