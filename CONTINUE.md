# Saved progress

Open agent: https://cursor.com/agents/bc-83df3fe9-da8f-40ab-a502-2ce14dfa2a0b  
Repo: https://cursor.com/codebase/michael-hall/rick-hermes-brain2 (Private)

## Done
- [x] Hermes chatting as Rick
- [x] Ollama auth OK (key len 57)
- [x] WSL + Ubuntu + Origin clone at `~/rick-hermes-brain2`
- [x] Windows path: `\\wsl$\Ubuntu\home\omni\rick-hermes-brain2`
- [x] Sync into `%LOCALAPPDATA%\hermes` (SOUL + skills including brain-routing)
- [x] `rick-status.ps1` all green

## Brain priority
1. Cursor — director  
2. Claude — craft  
3. Hermes/Rick — execute  

## Normal loop from here
In Ubuntu: `cd ~/rick-hermes-brain2 && git pull`  
In PowerShell (or Hermes terminal):
```powershell
cd "\\wsl$\Ubuntu\home\omni\rick-hermes-brain2"
powershell -ExecutionPolicy Bypass -File ./scripts/sync-hermes.ps1
```
Use `./scripts/...` (forward slashes) — bash mangling breaks `.\scripts\...`.

## Next check
`hermes chat` → ask: Which brain handles a long YouTube script?
