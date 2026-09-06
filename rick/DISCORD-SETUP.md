# Discord setup — talk to Rick directly

Full official docs: https://hermes-agent.nousresearch.com/docs/user-guide/messaging/discord

Do **one step at a time**. Never paste the bot token into Cursor chat.

## Step 1 — Discord server (you)

1. Open Discord (app or https://discord.com/app)
2. Create a **private server** (e.g. `Rick Lab`)
3. Create a text channel (e.g. `#rick`)

Reply **server ready** when done.

## Step 2 — Bot application (you)

1. Open https://discord.com/developers/applications
2. **New Application** → name it `Rick`
3. Left sidebar → **Bot** → confirm bot user exists
4. **Privileged Gateway Intents** — turn **ON**:
   - Message Content Intent *(required)*
   - Server Members Intent
   - Presence Intent (optional)
5. **Reset Token** / **Copy** token → keep it in Notepad only (not chat)
6. Left sidebar → **Installation** (or OAuth2 → URL Generator on older UI):
   - Scopes: `bot`, `applications.commands`
   - Bot permissions: View Channels, Send Messages, Read Message History, Embed Links, Attach Files, Add Reactions
7. Copy the invite URL → open it → invite **Rick** into `Rick Lab`

Reply **bot invited** when the bot appears offline in the member list (online comes after gateway start).

## Step 3 — Your Discord user ID

1. Discord Settings → Advanced → **Developer Mode** ON
2. Right-click your own name → **Copy User ID**

You’ll paste that into Hermes config (local only).

## Step 4 — Wire Hermes (PowerShell)

Easiest:

```powershell
hermes gateway setup
```

Choose Discord, paste token + your user ID when asked.

Or manual — edit env (do not send contents here):

```powershell
notepad "$env:LOCALAPPDATA\hermes\.env"
```

Add:

```
DISCORD_BOT_TOKEN=your_token
DISCORD_ALLOWED_USERS=your_user_id
```

## Step 5 — Start gateway

```powershell
hermes gateway
```

Leave that window open. Bot should go **online**. DM Rick or `@Rick` in `#rick`.

Check:

```powershell
hermes gateway status
```

## Step 5b — Make paste less painful (do this)

1. Create channels: `#ops` `#coding` `#books` `#inbox`
2. Pin: `Paste rules: Shift+Enter for newlines. Prefer Upload file. go = edit. No keys.`
3. For long messages use the helper (clipboard + Downloads file to drag in):

```powershell
powershell -ExecutionPolicy Bypass -File "\\wsl$\Ubuntu\home\omni\rick-hermes-brain2\scripts\discord-paste.ps1" -Text @"
go

Directed patch — one file only.
"@
```

Details: `rick/DISCORD-PASTE.md`

## Step 6 — Optional home channel

For proactive/cron messages later: copy channel ID for `#rick`, add:

```
DISCORD_HOME_CHANNEL=channel_id
```

Then `hermes gateway restart`.
