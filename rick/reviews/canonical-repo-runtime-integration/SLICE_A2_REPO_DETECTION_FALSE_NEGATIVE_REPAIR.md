# Slice A2 — Canonical repo detection false-negative repair

**Authorization:** `APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A2_ANTI_STALE_CORE`  
**Date:** 2026-09-20  
**Sync tool version:** `2.0.2-a2`

## Observed (Michael Windows host, post 2.0.1-a2 reseed)

```
Bootstrapper: CANONICAL_REPO_MISSING for /home/omni/rick-hermes-brain2
Direct WSL diagnostic (same machine/distro):
  REPO_PATH_EXISTS=YES
  GIT_DIR_EXISTS=YES
  CD_OK=YES
  IS_GIT_WORKTREE=true
  WORKTREE_HEAD=4d094d3a6611dd30d9db035a72a516e5f5448dd1
  ORIGIN_MAIN=1fc508fa595d147c7cd2e866727b9a5b0431f1d3
  ORIGIN_REMOTE=https://origin.cursor.com/michael-hall/rick-hermes-brain2.git
```

Worktree HEAD lagging origin/main is **not** a blocker.

## Root cause (code)

`scripts/rick-canonical-sync.ps1` (2.0.1-a2) existence probe:

```powershell
$existsLc = '...; test -d "$REPO/.git" || exit 11; printf ok'
$exists = Invoke-WslText ...
if ($exists.ExitCode -ne 0 -or $exists.Output -ne "ok") {
  Write-RickBlocked -Reason "CANONICAL_REPO_MISSING" ...
}
```

`FALSE_CANONICAL_REPO_MISSING_CAUSE = MAGIC_STDOUT_OK_GATE`

Exit 0 alone was insufficient; fragile stdout `"ok"` comparison collapsed distinct failures into `CANONICAL_REPO_MISSING`.

## Repair

- Existence / status probes gate on **ExitCode only** (null ExitCode → fail-closed)
- Distinct codes: `CANONICAL_REPO_MISSING`, `CANONICAL_REPO_NOT_GIT`,
  `CANONICAL_REMOTE_INVALID`, `CANONICAL_FETCH_FAILED`,
  `CANONICAL_COMMIT_INVALID`, `CANONICAL_EXPORT_FAILED`
- `WORKTREE_HEAD_REQUIRED_TO_MATCH_ORIGIN_MAIN = NO`
- `EXPORT_SOURCE = VERIFIED_ORIGIN_MAIN_SHA`
- Preserve separate SHA/remote calls, strict `^[0-9a-f]{40}$`, binary-safe in-WSL archive

```
CANONICAL_SOURCE_OF_TRUTH = origin/main
CONFIGURED_CANONICAL_REPO = /home/omni/rick-hermes-brain2
WINDOWS_RUNTIME_ROLE = DESTINATION_ONLY
DIRECT_WSL_UNC_REQUIRED = NO
DESKTOP_CAN_BE_CANONICAL_SOURCE = NO
REPO_PROBE_REQUIRES_MAGIC_STDOUT = NO
```

## Postmerge (do not ask Michael yet)

After merge: byte-for-byte reseed of permanent LocalAppData bootstrapper, then Windows retry.
`WINDOWS_BOOTSTRAPPER_RETRY_READY = NO` until postmerge reseed.

```
DISCORD_AUTO_UPDATE = NO
BUSINESS_OPERATIONS_GATE = CLOSED
LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
MULTI_AGENT_SYSTEM_COMPLETION_STARTED = NO
SLICE_A3_STARTED = NO
PR_MERGED = NO
```
