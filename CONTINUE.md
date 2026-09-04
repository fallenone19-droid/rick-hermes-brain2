# Saved progress

Open agent: https://cursor.com/agents/bc-83df3fe9-da8f-40ab-a502-2ce14dfa2a0b  
Repo: https://cursor.com/codebase/michael-hall/rick-hermes-brain2 (Private)

## Done
- [x] Hermes chatting as Rick + brain-routing
- [x] Ollama auth OK
- [x] WSL clone + UNC path working
- [x] `pull-sync.ps1` one-shot working (pull + sync + status all green)
- [x] UNC root resolution fixed in `sync-hermes.ps1`

## Normal loop (after Cursor changes the brain)

Whenever Cursor says “pull-sync,” the message must include this block:

```powershell
powershell -ExecutionPolicy Bypass -File "\\wsl$\Ubuntu\home\omni\rick-hermes-brain2\scripts\pull-sync.ps1"
```

## Brain priority
1. Cursor — director  
2. Claude — craft  
3. Hermes/Rick — execute  
