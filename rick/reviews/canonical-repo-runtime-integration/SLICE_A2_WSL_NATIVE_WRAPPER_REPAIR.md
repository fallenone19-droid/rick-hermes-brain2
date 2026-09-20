# Slice A2 — Invoke-WslNative wrapper repair (call-operator splat)

**Authorization:** `APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A2_ANTI_STALE_CORE`  
**Date:** 2026-09-20  
**Sync tool version:** `2.0.4-a2`

## Observed (Michael Windows host, post 2.0.3-a2 reseed)

```
Bootstrapper 2.0.3-a2:
  DIRECT_WSL_NATIVE_INVOCATION = YES
  path probe exit=1 path=/home/omni/rick-hermes-brain2
  ERROR: BLOCKED - CANONICAL_REPO_MISSING

Immediately afterward, SAME Windows PowerShell host + SAME Ubuntu distro:
  & wsl.exe -d Ubuntu -e test -e /home/omni/rick-hermes-brain2  -> exit 0
  & wsl.exe -d Ubuntu -e test -d /home/omni/rick-hermes-brain2  -> exit 0
  & wsl.exe -d Ubuntu -e test -d .../.git                       -> exit 0
  git -C ... rev-parse --is-inside-work-tree                    -> true / 0
  git -C ... rev-parse refs/remotes/origin/main                 -> 5ce9681... / 0
  git -C ... remote get-url origin                              -> correct remote / 0
```

Therefore: repo exists; WSL distro correct; failure isolated to `Invoke-WslNative`.

## Root cause (code)

`Invoke-WslNative` in 2.0.3-a2 used:

```powershell
param([string[]]$Args = @())
$argList = @("-d", $Distro, "-e", $Exe) + $Args
Start-Process -FilePath "wsl.exe" -ArgumentList $argList ...
```

Defects vs proven-good direct semantics (`& wsl.exe -d Ubuntu -e test -e <path>`):

1. **Start-Process -ArgumentList** — does not reproduce call-operator argv semantics (prior A2 bash -lc ArgumentList split already proven on this host).
2. **param name `$Args`** — collides with PowerShell automatic `$args` (case-insensitive); native exe args may not append. POSIX `test` with no expression returns **exit 1** — matches observed path probe.

```
ROOT_CAUSE = PS51_INVOKE_WSL_NATIVE_START_PROCESS_ARGV_DIVERGENCE
INVOKE_WSL_NATIVE_FAILURE_CAUSE = Start-Process ArgumentList + $Args param (not call-operator splat)
```

Not a missing repo / wrong distro / stale HEAD / remote identity issue.

## Repair (2.0.4-a2)

```powershell
param([string[]]$NativeArgs = @())
$wslArgs = @("-d", $Distro, "-e", $Exe)
$wslArgs += @($NativeArgs)
& wsl.exe @wslArgs 1> $stdoutFile 2> $stderrFile
$code = $LASTEXITCODE   # immediate; before ReadAllText
```

- NO Start-Process / ArgumentList on critical WSL path
- NO bash -lc / Invoke-Expression / joined command string
- stdout/stderr TEXT ONLY via temps; archive still `--output=` (no binary through PS text)
- `$LASTEXITCODE` captured immediately after `wsl.exe`

## Walls preserved

```
CANONICAL_SOURCE_OF_TRUTH = origin/main
CONFIGURED_CANONICAL_REPO = /home/omni/rick-hermes-brain2
WINDOWS_RUNTIME_ROLE = DESTINATION_ONLY
DIRECT_WSL_UNC_REQUIRED = NO
DESKTOP_CAN_BE_CANONICAL_SOURCE = NO
CRITICAL_PATH_BASH_LC_REQUIRED = NO
REPO_PROBE_USES_EXIT_CODE = YES
WORKTREE_HEAD_REQUIRED_TO_MATCH_ORIGIN_MAIN = NO
EXPORT_SOURCE = VERIFIED_ORIGIN_MAIN_SHA
BUSINESS_OPERATIONS_GATE = CLOSED
LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
MULTI_AGENT_SYSTEM_COMPLETION_STARTED = NO
DISCORD_AUTO_UPDATE = NO
SLICE_A3_STARTED = NO
```

## Postmerge

After merge: ONE byte-for-byte LocalAppData bootstrapper reseed, then Windows retry.  
Do not ask Michael to reseed/retry from this PR tip alone.

```
PR_MERGED = NO
WINDOWS_BOOTSTRAPPER_RETRY_READY = NO
POSTMERGE_BOOTSTRAPPER_RESEED_REQUIRED = YES
```
