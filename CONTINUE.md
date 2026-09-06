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
- **Discord UX fix** — paste kit + channels (then book craft lane)

## Done recently
- [x] Autonomy A0–A9 + hardening H1–H5
- [x] Discord paste kit: `rick/DISCORD-PASTE.md` + `scripts/discord-paste.ps1`

## Normal loop

```powershell
powershell -ExecutionPolicy Bypass -File "\\wsl$\Ubuntu\home\omni\rick-hermes-brain2\scripts\pull-sync.ps1"
```

## Next (Michael)
1. `pull-sync` + `hermes gateway restart` (pick up discord-gateway skill)
2. Create `#ops` `#coding` `#books` `#inbox` + pin paste rules
3. Trial: run `discord-paste.ps1`, drag file to Rick
4. Then book craft lane

## Brain priority
1. Cursor — director  
2. Claude — long prose (on go)  
3. Hermes/Rick — execute  
4. Michael — L3 / Discord UX
