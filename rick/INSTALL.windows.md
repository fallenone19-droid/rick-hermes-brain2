# Install Rick as your Hermes identity (Windows PowerShell)

Run in PowerShell from this repo:

```powershell
# 1) Ensure Hermes home exists
New-Item -ItemType Directory -Force -Path "$HOME\.hermes" | Out-Null

# 2) Backup existing soul if present
if (Test-Path "$HOME\.hermes\SOUL.md") {
  Copy-Item "$HOME\.hermes\SOUL.md" "$HOME\.hermes\SOUL.md.bak.$((Get-Date).ToString('yyyyMMddHHmmss'))"
}

# 3) Install Rick identity
Copy-Item ".\rick\SOUL.md" "$HOME\.hermes\SOUL.md" -Force

# 4) Cloud model defaults (edit key if needed)
hermes config set OLLAMA_BASE_URL https://ollama.com/v1
# hermes config set OLLAMA_API_KEY your_key_here   # only if not already set

# 5) Pick Qwen cloud model
hermes model
# → Ollama Cloud → qwen3.8 max

# After cloning the permanent repo on Windows, prefer:
#   .\scripts\sync-hermes.ps1


# 6) Chat as Rick
hermes chat
```

Then say: `Who are you?` — he should answer as Rick.

## Link this brain's skills (optional)

```powershell
npm run setup:hermes
```
