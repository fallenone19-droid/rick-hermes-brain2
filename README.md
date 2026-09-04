# Rick Hermes Brain

Cursor-operated brain for **Rick**, a Hermes Agent on **Ollama Cloud**.

Used for books, YouTube, and major coding. Default model: **qwen3.8 max**.

## Create the permanent repo (required once)

This project started as a temporary Cursor workspace. To let Cursor keep working on it forever:

1. In the Cursor agent / project UI, click **Create repo**
2. Name it something like `rick-hermes-brain`
3. After it’s created, clone it on your Windows PC

## On your Windows PC (one-time)

```powershell
# clone YOUR new repo URL after Create repo
git clone <YOUR_REPO_URL> rick-hermes-brain
cd rick-hermes-brain

# apply Rick + skills + cloud config into Hermes
.\scripts\sync-hermes.ps1

# lock model
hermes model
# → Ollama Cloud → qwen3.8 max

hermes chat
```

Put your key in `%USERPROFILE%\.hermes\.env` if the sync script created a blank one:

```text
OLLAMA_API_KEY=your_key
OLLAMA_BASE_URL=https://ollama.com/v1
```

## How Cursor + you work together

```text
Cursor (cloud or desktop)
   │  edits SOUL, skills, docs, configs in this repo
   │  commits + pushes
   ▼
This git repo (rick-hermes-brain)
   │  you run: .\scripts\sync-hermes.ps1
   ▼
Hermes on Windows (~/.hermes)
   │  hermes chat
   ▼
Ollama Cloud (qwen3.8 max)
```

After Cursor changes the brain, re-run:

```powershell
cd rick-hermes-brain
git pull
.\scripts\sync-hermes.ps1
```

## Cockpit (optional UI)

```powershell
npm install
npm run dev
```

Open http://127.0.0.1:3847

## Key files

| File | What |
|------|------|
| `rick/SOUL.md` | Rick’s personality |
| `.hermes/skills/` | Skills for Hermes |
| `scripts/sync-hermes.ps1` | Apply repo → Hermes |
| `AGENTS.md` | Instructions for Cursor agents |
| `rick/FREE-TIER.md` | Model decision notes |
