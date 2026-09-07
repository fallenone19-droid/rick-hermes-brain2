# RICK Execution Engine — Stage 1 Report

**Status:** PASS (implementation + smoke/audit)  
**Date:** 2026-09-07  
**Scope:** Safe local work execution, verification, bounded repair, task state, Control Deck events. **Not** publish/spend/deploy/payments.

## Contracts

| Item | Location |
|------|----------|
| `ExecutionRequest` / `ExecutionResult` | `src/lib/rick-execution/types.ts` |
| Path guards / allowed roots | `roots.ts` |
| Command classifier | `classifier.ts` |
| File read/write/patch | `files.ts` |
| Safe command runner | `runner.ts` |
| Verification | `verify.ts` |
| Orchestrator + repair | `engine.ts` |
| Coding/books/video/data consumers | `consumers.ts` |
| Artifacts / events / read model | `artifacts.ts`, `events.ts`, `read-model.ts` |
| Feedback bridge (`EXECUTION_FAILURE`) | `feedback-bridge.ts` |
| Persistence | `.hermes/memory/execution/` |

## Policy

Tools `exec_run`, `exec_status`, `exec_coding_accept` registered in consequence registry as `LOCAL_REVERSIBLE_WRITE` / `READ_ONLY`.  
All agent invocations still pass `executeToolWithPolicy`. No direct shell tool.

## Workspace isolation

Allowed roots: project cwd + `.hermes/sandbox-work/execution/`.  
Blocks: `../` traversal, symlink escape, `.env*`, `.git/` mutation, SSH/credential paths.

## Commands

Prefer `executable + args` (`shell: false`).  
Classifier blocks: shell meta, sudo, `rm -rf`, curl/wget, `git push`, package installs as ordinary exec, publish/spend keywords.

## Verification & repair

Exit code 0 alone ≠ COMPLETE. Checks: file exists, content, test/build parse, artifacts.  
Repair loop bounded by `maxRepairCycles` (default 3). Blind identical retries only for `ENVIRONMENT_FAILURE`.

## Coding acceptance

Fixture under execution work root: broken `greet` → test fail → patch → retest → build → **VERIFIED COMPLETE**.

## Feedback

Execution failures ingest as `EXECUTION_FAILURE` → inconclusive market signal (does not prove weak demand).

## STOP

No autonomous spend, publish, production deploy, payments, account mutation, unrestricted browser, marketplace APIs, privilege escalation.

## Commands

```bash
npm run smoke:execution-stage1
npm run audit:execution-stage1
```

## Known limitations

1. Isolation remains host-visible (`PARTIAL`/`LOGICAL_ONLY` via cyber sandbox) — not a strong container.
2. No package-install autonomy; no multi-agent worker swarm.
3. Phase 6 `code_loop` still primarily narrative; Stage 1 provides the real local engine beside it.
4. Network DENY for arbitrary shell is classifier-based (no curl/wget tools); research providers unchanged.

## Honest re-score

| Capability | Before | After | Notes |
|------------|-------:|------:|-------|
| Automation | 34 | **52** | Real local exec/verify/repair |
| Autonomy (planning/local) | 38 | **48** | Safe local autonomy; money still 0 |
| Software Development | 35 | **55** | Verified coding acceptance path |
| Feedback Loops | 78 | **80** | Execution failure bridge |
| Business Strategy | 80 | **80** | Unchanged |
