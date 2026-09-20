# Slice A2 — Bootstrap first-run metadata / archive repair

**Authorization:** `APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A2_ANTI_STALE_CORE`  
**Date:** 2026-09-20  
**Base:** PR #288 merged (`dd2e877`)

```
ROOT_CAUSE_A = METADATA_FRAMING_BUG
  Invoke-WslBashLc used ($out | Out-String) on combined printf "%s\n%s\n" SHA+REMOTE;
  under Windows PS 5.1 / wsl argument path, \\n framing collapsed so SHA and URL joined with literal "n"
  Observed: dd2e877...099cnhttps://origin.cursor.com/michael-hall/rick-hermes-brain2.gitn
  ORIGIN_REMOTE observed blank (split failed)

ROOT_CAUSE_B = ARCHIVE_BINARY_TRANSPORT_BUG (compounded by A)
  Malformed SHA passed into git archive; tar reported "This does not look like a tar archive".
  Legacy helper also used 2>&1 text capture around wsl (unsafe if archive bytes ever crossed PS).

REPAIR = Separate WSL text calls for SHA and remote; strict ^[0-9a-f]{40}$ before archive;
  empty/wrong remote BLOCKED; git archive|tar entirely inside WSL; PS captures status token via RedirectStandardOutput only.
SYNC_TOOL_VERSION = 2.0.1-a2
```

## Postmerge (after this repair merges)

Permanent LocalAppData bootstrapper is already installed but stale. One LAST reseed required (do not do until postmerge verify):

```powershell
wsl -d Ubuntu -e bash -lc 'cd /home/omni/rick-hermes-brain2; git fetch origin main; git show origin/main:scripts/rick-canonical-sync.ps1' | Set-Content -Encoding ASCII "$env:LOCALAPPDATA\Rick\rick-canonical-sync.ps1"
# Verify SHA256 against canonical origin/main; then retry bootstrapper.
```

`MANUAL_ONE_FILE_BOOTSTRAP_REQUIRED_AFTER_A2` remains NO for Desktop sync-hermes; this reseed is only the permanent entrypoint.

```
DISCORD_AUTO_UPDATE = NO
BUSINESS_OPERATIONS_GATE = CLOSED
LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
MULTI_AGENT_SYSTEM_COMPLETION_STARTED = NO
SLICE_A3_STARTED = NO
```
