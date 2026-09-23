# RICK HANDOFF — rick-local-computer-access-readonly-stage1.1

**Stage:** `rick-local-computer-access-readonly-stage1.1`  
**RunId:** `run_rick-local-computer-access-readonly-stage1.1_7fbf`  
**Timestamp:** `2026-09-23T20-57-47-000Z`  
**Status:** `WAITING_HUMAN` (DO NOT MERGE · DO NOT BUILD INSTALLER · DO NOT RUN FINAL OPENAI REVIEW YET)

---

## Report

```
PR_NUMBER = 346
BRANCH = cursor/local-diag-structured-field-routing-7fbf
BASE_MAIN = 9fadb56760b8bf62819206b60629f2ce142ca459
CURRENT_HEAD = 1ed0bf8dd6ab2752ae43d7980a1ff1bdd5e8632c

ROOT_CAUSE =
  tryLocalDiagnosticChatAnswer short-circuited EVERY diagnostic intent into
  runCanonicalRepoAcceptanceProbe + formatCanonicalProbeReply. That path
  never invoked git.branch, and formatCanonicalProbeReply only printed
  manifest present=YES/NO + freshness=UNKNOWN — discarding already-parsed
  safe fields (canonicalCommit, windowsRuntimeCurrent, hermesCurrent,
  controlCenterCurrent, CONTROL_CENTER_SOURCE_COMMIT) from runtime.manifests.
  Multi-field user requests therefore collapsed into the same canned summary.

GIT_BRANCH_ROUTING_FIXED = YES
MANIFEST_FIELD_ROUTING_FIXED = YES
MULTI_TOOL_COMPOSITION_FIXED = YES
EVIDENCE_BINDING_PRESENT = YES

ARBITRARY_SHELL_AVAILABLE = NO
DIAGNOSTICIAN_WRITE_ACCESS = NO

FOCUSED_TESTS = control-center/test/local-diagnostics-stage1.1-field-routing.test.js (17 pass / 0 fail)
PR345_SECURITY_REGRESSION = local-diagnostics-stage1.test.js (PASS within suite)
PR344_RUNTIME_SYNC_REGRESSION = runtime-sync-repair.test.js (11 pass / 0 fail)
FULL_CONTROL_CENTER_TESTS = 132 pass / 0 fail

FILES_CHANGED =
  control-center/lib/local-diagnostics/chat.js
  control-center/test/local-diagnostics-stage1.1-field-routing.test.js
  rick/reviews/rick-local-computer-access-readonly-stage1.1/RICK_HANDOFF__* (this file)

COMMIT_SHA = 1ed0bf8dd6ab2752ae43d7980a1ff1bdd5e8632c
  (implementation: a8bdd090f815ef0e3ffcbedb3b3edcff489218c9; tip includes handoff)
```

---

## What changed

1. **`planLocalDiagnosticProbes(text)`** — detects field-aware / multi-label requests vs vague acceptance probes.
2. **`runStructuredFieldDiagnostic` + `formatStructuredFieldReply`** — compose `git.branch` / `git.head` / `git.origin_main` / `git.status` / `runtime.manifests` and emit labeled OBSERVED/UNKNOWN/BLOCKED/ERROR fields with per-tool evidence IDs.
3. **`formatCanonicalProbeReply`** — generic path now also surfaces safe parsed manifest fields (not presence/freshness alone).
4. **Focused Stage 1.1 tests** — branch routing, manifest fields, multi-tool composition, evidence IDs, missing→UNKNOWN, .env/shell/traversal denial.

No new tools. No write/repair/shell. Same Stage 1 path + secret walls.

---

## Human next

1. Review draft PR (do not merge yet).
2. After merge + deploy/sync on Windows, re-run the real acceptance Chat request from the Stage 1.1 brief.
3. Do **not** build installer yet. Do **not** run final OpenAI review yet.

```
HANDOFF FILE: rick/reviews/rick-local-computer-access-readonly-stage1.1/RICK_HANDOFF__rick-local-computer-access-readonly-stage1.1__run_rick-local-computer-access-readonly-stage1.1_7fbf__2026-09-23T20-57-47-000Z.md
HUMAN ATTENTION REQUIRED: YES
CURRENT STAGE: rick-local-computer-access-readonly-stage1.1 / WAITING_HUMAN
NEXT ACTION: Human review draft PR; do not merge / installer / OpenAI review yet
```
