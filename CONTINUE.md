# Saved progress — come back after reboot

Open this agent: https://cursor.com/agents/bc-83df3fe9-da8f-40ab-a502-2ce14dfa2a0b

Repo: https://cursor.com/codebase/michael-hall/rick-hermes-brain2 (Private)

## Status
- Rick + Hermes + Ollama: working
- Permanent repo: created
- WSL: installed — **reboot required**, then clone in Ubuntu (not PowerShell)

## After reboot
Full steps: `REPO-SETUP.md`

Short version — in **Ubuntu/WSL**:

```bash
curl -fsSL https://downloads.cursor.com/origin/install.sh | sh
echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.bashrc
source ~/.bashrc
origin auth login
origin repo clone michael-hall/rick-hermes-brain2
```

Then tell Cursor: **cloned**
