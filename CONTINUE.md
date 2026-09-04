# Saved progress — come back after reboot / WSL fix

Open this agent: https://cursor.com/agents/bc-83df3fe9-da8f-40ab-a502-2ce14dfa2a0b

Repo: https://cursor.com/codebase/michael-hall/rick-hermes-brain2 (Private)

## Status
- Rick + Hermes + Ollama: working
- Permanent repo: created
- WSL: installed feature, but Ubuntu failed with **0x80370102**
  (Virtual Machine Platform / BIOS virtualization)

## Fix WSL (PowerShell **as Administrator**)

```powershell
dism.exe /online /enable-feature /featurename:VirtualMachinePlatform /all /norestart
dism.exe /online /enable-feature /featurename:Microsoft-Windows-Subsystem-Linux /all /norestart
bcdedit /set hypervisorlaunchtype auto
```

Then **reboot**.

After reboot, open Ubuntu again. If it still fails with 0x80370102, enable **virtualization in BIOS/UEFI** (Intel VT-x / AMD-V / SVM), save, boot Windows, open Ubuntu again.

Then in **Ubuntu**:

```bash
curl -fsSL https://downloads.cursor.com/origin/install.sh | sh
echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.bashrc
source ~/.bashrc
origin auth login
origin repo clone michael-hall/rick-hermes-brain2
```

Say **cloned** when done.

## Backup if WSL stays blocked

Tell Cursor: **no wsl** — we’ll keep using the Desktop brain folder + paste sync until Origin works.
