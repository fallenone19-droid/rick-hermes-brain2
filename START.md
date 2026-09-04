# Start over — Rick + Hermes (clean path)

**Business plan + brain stack:** [`rick/BUSINESS-PLAN.md`](rick/BUSINESS-PLAN.md)  
(Priority: Cursor → Claude → Hermes)

**Permanent repo:** click **Create repo** on the agent page, then see [`REPO-SETUP.md`](REPO-SETUP.md).

Forget the earlier key paste / wrong-folder mess. Do these five steps.

**Facts that matter**
- Hermes on Windows lives in `%LOCALAPPDATA%\hermes` (usually `C:\Users\falle\AppData\Local\hermes`)
- Not `C:\Users\falle\.hermes`
- Model: **glm-5.3** via Ollama Cloud
- Never paste API keys into Cursor chat

---

## 1) Refresh Desktop brain folder

PowerShell:

```powershell
# Option A — if Desktop\rick-hermes-brain already has scripts from before:
cd "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"

# Option B — rebuild the folder from this agent later, or keep using what you have
```

If the folder is empty/broken, say so and we’ll re-bootstrap it.

---

## 2) Sync Rick into the real Hermes home

```powershell
cd "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
powershell -ExecutionPolicy Bypass -File .\scripts\sync-hermes.ps1
```

That writes `SOUL.md` + `config.yaml` into `%LOCALAPPDATA%\hermes`.

---

## 3) Fresh Ollama key (auth first)

1. Open https://ollama.com/settings/keys  
2. Create a **new** key (rotate the old ones — they were pasted in chat)  
3. Edit **only** this file in Notepad:

```powershell
notepad "$env:LOCALAPPDATA\hermes\.env"
```

Make sure these two lines exist (key stays on your PC):

```
OLLAMA_API_KEY=paste_full_key_here
OLLAMA_BASE_URL=https://ollama.com/v1
```

Save. Do not send the key here.

---

## 4) Prove auth before chatting

```powershell
cd "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
powershell -ExecutionPolicy Bypass -File .\scripts\verify-ollama.ps1
```

You want: `OK — authenticated`

If it says `FAIL — HTTP 401`, the key is wrong/incomplete. Make a new key and edit `.env` again. Do not chat until this passes.

---

## 5) Model + chat as Rick

```powershell
hermes model
# → Ollama Cloud → glm-5.3

hermes chat
```

Ask: `Who are you?` → should answer as **Rick**.

---

## When that works

Tell me: **auth OK + Rick answered**. Then we wire Cursor’s permanent repo (Create repo pill) so I can push brain updates you pull + sync.

## If sync script is missing / old

Your Desktop copy may still point at `~\.hermes`. Say **need fresh scripts** and I’ll give you a short paste to overwrite `sync-hermes.ps1` + `verify-ollama.ps1`.
