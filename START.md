# Start here — Rick + Hermes + Cursor

You already have:
- Hermes on your PC
- Base model set (use **qwen3.8 max**)

What we’re setting up now:
- A **permanent git repo** Cursor edits (Rick’s brain)
- A one-time sync from that repo into Hermes on your PC

---

## Part A — Create the repo for Cursor (you, ~1 minute)

### In Cursor (this agent)

1. Open: https://cursor.com/agents/bc-83df3fe9-da8f-40ab-a502-2ce14dfa2a0b  
2. Click **Create repo** (top of the agent/project panel)  
3. Name it: `rick-hermes-brain`  
4. Create it  

After that, Cursor will show a real clone URL (GitHub or Cursor forge).  
**Copy that URL** and paste it back in chat.

Until Create repo is done, this project is temporary and hard to clone to your Desktop.

---

## Part B — Put the repo on your PC (after you have the URL)

PowerShell:

```powershell
cd "C:\Users\falle\OneDrive\Desktop"

# If an empty rick-hermes-brain folder exists, remove it first:
Remove-Item -Recurse -Force .\rick-hermes-brain -ErrorAction SilentlyContinue

git clone PASTE_THE_REPO_URL_HERE rick-hermes-brain
cd rick-hermes-brain
dir
```

You should see: `rick`, `scripts`, `.hermes`, `README.md`, `AGENTS.md`

---

## Part C — Hook Hermes to the repo (one time)

```powershell
cd "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
.\scripts\sync-hermes.ps1
```

Then confirm model (you said it’s already set — just verify):

```powershell
hermes model
# → Ollama Cloud → qwen3.8 max
hermes chat
```

Ask: `Who are you?` → should say **Rick**.

---

## After that (normal workflow)

You tell Cursor what to change → I edit + push the repo → on your PC:

```powershell
cd "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
git pull
.\scripts\sync-hermes.ps1
```

---

## If you don’t see Create repo

Say what you see at the top of the agent page.  
Fallback: create an empty repo on GitHub named `rick-hermes-brain`, then paste that HTTPS URL here and we’ll wire it.
