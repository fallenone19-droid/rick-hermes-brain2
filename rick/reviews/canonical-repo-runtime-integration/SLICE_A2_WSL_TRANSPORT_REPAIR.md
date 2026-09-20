# Slice A2 — WSL command transport repair (bash -lc argv split)

**Authorization:** `APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A2_ANTI_STALE_CORE`  
**Date:** 2026-09-20  
**Sync tool version:** `2.0.3-a2`

## Observed (Michael Windows host, post 2.0.2-a2 reseed)

```
Bootstrapper reached phased probes, then:
ERROR: BLOCKED - CANONICAL_COMMIT_INVALID
Validated "commit" contained a full Bash environment dump.
BASH_EXECUTION_STRING = set
Intended tokens appeared in BASH_ARGV ($SHA, printf, git, rev-parse, REPO=...).
```

## Root cause (code)

`Invoke-WslText` used:

```powershell
Start-Process wsl.exe -ArgumentList @("-d", $Distro, "-e", "bash", "-lc", $Lc)
```

with `$Lc` beginning `set -e; ...`. Under Windows PowerShell 5.1 `Start-Process` ArgumentList splitting, bash received only `set` as `BASH_EXECUTION_STRING`; remaining tokens became `BASH_ARGV`. Builtin `set` dumped the environment; that dump was treated as the canonical SHA.

```
ROOT_CAUSE = PS51_WSL_BASH_LC_VARIABLE_ARGUMENT_SPLIT
```

Not a missing repo / malformed ref / stale HEAD / remote identity issue.

## Repair

- `Invoke-WslNative`: `wsl -d <distro> -e <exe> <args...>` (exe + args separate)
- Critical path: `test`, `git -C`, `wslpath`, `tar` — **no bash -lc**
- SHA: `git -C <repo> rev-parse refs/remotes/origin/main`
- Remote / fetch: independent direct git invocations
- Archive: `git archive --format=tar --output=<file> <sha> ...` then `tar -tf` / `tar -xf`
- Reject env-dump shaped stdout as SHA/remote
- `CRITICAL_PATH_BASH_LC_REQUIRED = NO`

```
CANONICAL_SOURCE_OF_TRUTH = origin/main
CONFIGURED_CANONICAL_REPO = /home/omni/rick-hermes-brain2
WINDOWS_RUNTIME_ROLE = DESTINATION_ONLY
DIRECT_WSL_UNC_REQUIRED = NO
DESKTOP_CAN_BE_CANONICAL_SOURCE = NO
WORKTREE_HEAD_REQUIRED_TO_MATCH_ORIGIN_MAIN = NO
EXPORT_SOURCE = VERIFIED_ORIGIN_MAIN_SHA
RAW_ARCHIVE_BYTES_THROUGH_POWERSHELL_TEXT = NO
```

## Postmerge

After merge: ONE byte-for-byte LocalAppData bootstrapper reseed, then Windows retry.
Do not ask Michael to reseed/retry from this PR tip alone.

```
DISCORD_AUTO_UPDATE = NO
BUSINESS_OPERATIONS_GATE = CLOSED
LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
MULTI_AGENT_SYSTEM_COMPLETION_STARTED = NO
SLICE_A3_STARTED = NO
PR_MERGED = NO
```
