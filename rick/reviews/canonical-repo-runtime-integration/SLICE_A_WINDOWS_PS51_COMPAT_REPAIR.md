# Slice A — Windows PowerShell 5.1 parser compatibility repair

**Authorization:** `APPROVE_CANONICAL_REPO_RUNTIME_INTEGRATION` (bounded Slice A)  
**Date:** 2026-09-20  
**CANONICAL_REPO:** `michael-hall/rick-hermes-brain2`

```
ROOT_CAUSE = UTF-8 Unicode (U+2192 arrow, U+2014 em-dash) in sync-hermes.ps1 misread by Windows PowerShell 5.1 without BOM, breaking string terminators; parser then treated bash "&&" as PS statement separator and reported cascade brace/quote errors.
POWERSHELL_TARGET_VERSION = 5.1 (powershell.exe as documented)
REPAIR = ASCII-only Write-Host strings; #Requires -Version 5.1; WSL bash -lc single-quoted with ';' instead of double-quoted "&&"
PR284_SAME_PATH_FIX_PRESERVED = YES
MANIFEST_WRITE_PRESERVED = YES
DISCORD_AUTO_UPDATE = NO
BUSINESS_OPERATIONS_GATE = CLOSED
LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
MULTI_AGENT_SYSTEM_COMPLETION_STARTED = NO
```

## Tests

- Static PS 5.1 compat fixture (`ps51-compat.ts`) — cannot execute Windows PS 5.1 in Linux CI
- Slice A smoke + security regression

## Postmerge (after merge + verify) — one-file bootstrap again

Desktop is not Git. After this lands on main, Michael must one-time replace Desktop `scripts\sync-hermes.ps1` from verified `origin/main` (same bootstrap pattern as after #284) before retrying sync. Do not ask him to do that until postmerge verify.
