# Discord paste kit — less broken copy/paste

Discord eats multi-line pastes, backticks, and long PowerShell. Use this kit.

## Channel layout (do once)

In **Rick Lab** create:

| Channel | Use |
|---------|-----|
| `#ops` | gateway, status, pull-sync, go/no-go |
| `#coding` | autonomy / patches / verify pastes |
| `#books` | briefs and book drills (tomorrow) |
| `#inbox` | file drops only (`.txt` / `.md` / `.ps1`) |

Pin this message in each work channel:

```text
Paste rules: Shift+Enter for newlines. Prefer Upload file over giant pastes. go = edit. No keys.
```

## How you talk to Rick (default)

1. **Short Discord line** = intent (`go`, `H1`, `propose A6`, `hard stop`)
2. **Long body** = **Upload a file** into `#inbox` or the work channel
3. Rick reads the attachment, answers in-channel

### Upload instead of paste (best)

```powershell
powershell -ExecutionPolicy Bypass -File "\\wsl$\Ubuntu\home\omni\rick-hermes-brain2\scripts\discord-paste.ps1" -Text @"
your multi-line message here
"@
```

That:
- copies text to the clipboard
- writes `%USERPROFILE%\Downloads\rick-discord-paste.txt`
- opens Downloads so you **drag the file into Discord**

Or pass a file you already have:

```powershell
powershell -ExecutionPolicy Bypass -File "\\wsl$\Ubuntu\home\omni\rick-hermes-brain2\scripts\discord-paste.ps1" -Path ".\path\to\drill.txt"
```

## If you must paste in chat

- Use **Shift+Enter** for every newline (Enter alone sends)
- Avoid wrapping whole PowerShell in triple backticks when possible — Discord mangles them
- Prefer **one command per message**
- For verify output: upload `.txt` named `verify.txt` instead of pasting 40 lines

## Rick behavior (expected)

- Prefer attachments over reconstructing mangled pastes
- Confirm path + what he’ll do in ≤5 lines before `go`
- After verify: ask for file upload if paste looks truncated
- Never ask you to re-paste secrets

## Stuck “Rick is typing”

```powershell
hermes gateway restart
```

One gateway instance only.
