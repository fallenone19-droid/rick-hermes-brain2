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
- **Autonomy ~90% bounded SEALED** — A0→A9 PASS. Real tickets under fences next.

## Done (coding)
- [x] Drills C1–C20 + live #1–#4 + **A1–A5** + real ticket `cc9ca51`
- [x] **A6 PASS** — backlog pick; `cdcb37a`
- [x] **A7 PASS** — multi-step; `0601a30`
- [x] **A8 PASS** — scope split / zero-edit refuse
- [x] **A9 PASS** — closed loop reject→delta→patch (Exit code line)

## Normal loop

```powershell
powershell -ExecutionPolicy Bypass -File "\\wsl$\Ubuntu\home\omni\rick-hermes-brain2\scripts\pull-sync.ps1"
```

## Next session pick-up
1. `pull-sync`  
2. Real bounded tickets (A6–A9 habits), or books CH11  
3. Optional: vault Copy-Item for `rick/coding/` 

## Brain priority
1. Cursor — director  
2. Claude — craft (only when Michael says go)  
3. Hermes/Rick — execute  
