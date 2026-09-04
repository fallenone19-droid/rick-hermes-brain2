# Install Rick as your Hermes identity (Windows)

Hermes config lives in **`%LOCALAPPDATA%\hermes`**, not `$HOME\.hermes`.

From the brain folder:

```powershell
cd "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
powershell -ExecutionPolicy Bypass -File .\scripts\sync-hermes.ps1
```

Then set auth (never paste keys into chat):

```powershell
notepad "$env:LOCALAPPDATA\hermes\.env"
# OLLAMA_API_KEY=...
# OLLAMA_BASE_URL=https://ollama.com/v1

powershell -ExecutionPolicy Bypass -File .\scripts\verify-ollama.ps1
hermes model   # Ollama Cloud → glm-5.3
hermes chat
```

Ask `Who are you?` — he should answer as Rick.
