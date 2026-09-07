# RICK SECURITY — WINDOWS PARITY

**Date:** 2026-09-07  
**Stage 5 host evidence:** Ubuntu cloud only → Windows = **DESIGNED / NOT HOST-VERIFIED**

| Control | Cloud Ubuntu status | Local Windows equivalent | Code implemented? | Requires host action? |
|---------|---------------------|--------------------------|-------------------|------------------------|
| Host firewall | FIREWALL_NOT_ENFORCED; UFW install plan | Windows Defender Firewall plans (Stage 2 scripts) | Plans yes | **YES** on Windows |
| Localhost bind | 127.0.0.1:3847 | Same Next.js bind | Yes | Verify on Windows |
| Secrets | `.hermes` 0600; no vault secrets | DPAPI / user-only ACL recommended | Partial | **YES** harden ACLs |
| Process identity | non-root `ubuntu` | Restricted Windows user | Docs | **YES** |
| Worker sandbox | PARTIAL (`unshare`) | Windows Sandbox / Hyper-V / WSL2 / Docker Desktop / Job Objects | Docs only | **YES** choose runtime |
| Network policy | App-layer ENFORCED | Same Node code | Yes | Same |
| Security logging | JSON under `.hermes` | Same paths under Windows profile | Yes | Verify paths |
| Backup/recovery | Isolated drill | Same drill code | Yes | Run on Windows |
| Cloud↔Local sync | EXTERNAL Obsidian sync | Same dependency | Docs | Verify Sync/VPN |
| Autonomy gate | ENFORCED | Same | Yes | — |

## Rule

Do **not** claim Local Rick Windows security is host-verified from this Ubuntu Stage 5 run.

Cross-deployment cybersecurity score must remain below single-host Ubuntu app-layer score until Windows evidence exists.
