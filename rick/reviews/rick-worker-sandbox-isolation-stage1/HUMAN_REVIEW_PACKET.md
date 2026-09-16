# HUMAN REVIEW PACKET — rick-worker-sandbox-isolation-stage1

**Status:** WS-A **APPROVED** — design locked; WS-B authorization packet WAITING_HUMAN; do **not** implement  
**Stage:** Rick Worker Sandbox Isolation — Stage 1 (sequence 585)  
**Classification:** SENSITIVE_HUMAN_REQUIRED  
**Prepared:** 2026-09-16  
**Controller:** WAITING_HUMAN · next=`rick-worker-sandbox-isolation-stage1` · activeStageId=`null`  
**Prerequisite:** PR #86 HP-B post-merge **PASS** (`rick-host-perimeter-attestation-stage1`)  
**BUSINESS_OPERATIONS_GATE:** CLOSED  
**GATE_OPEN_DECISION_C:** KEEP_CLOSED  
**LIVE_AUTHORITY_DECISION_D:** NOT_AUTHORIZED  
**TENANT_ISOLATION_VERIFIED:** NO  
**Hourly polling:** OFF  
**Authority expansion in this packet:** NO  
**IMPLEMENTATION_STARTED:** NO  

---

## Recommended human decisions (do not bundle)

| Decision | Subject | Status |
|---|---|---|
| **WS-A** | Approve worker sandbox isolation **design** (this packet) | **APPROVED** |
| **WS-B** | Authorize **verification tooling/fixtures** implementation | **NOT_AUTHORIZED** |
| **WS-C** | Authorize real **runtime sandbox hardening** changes | **NOT_AUTHORIZED** |
| **WS-D** | Authorize **host/container security reconfiguration** | **NOT_AUTHORIZED** |
| **WS-E** | Authorize any **expanded worker capability/authority** | **NOT_AUTHORIZED** |

Preferred Stage 1 path after design approval: **WS-A → WS-B only**.

This packet does **not** authorize WS-B/C/D/E, auto-start, auto-merge, host/container mutation, capability expansion, or opening BOG.

---

## Explicit non-actions (this run / Stage 1 preferred scope)

Do **not**:

- implement Stage 585  
- alter real host/container isolation  
- change OS users/groups or live filesystem permissions  
- modify Docker/container runtime security settings  
- alter seccomp / AppArmor / SELinux  
- change namespaces / cgroups  
- change secrets/credential access  
- create privileged workers  
- change network isolation controls  
- weaken tool restrictions  
- grant workers new authority  

---

## 0. Post-merge context (observed fact)

| Field | Value |
|---|---|
| PR #86 | human-merged |
| Merge commit | `396c3ff90f8ac797e8417d15ad670697458fa2c8` |
| Reviewed tip | `6908581555f2340c5b0e8ba96397f31cd30b4272` |
| OpenAI review | `sup_453dbe3b4b507aea` / openai / `gpt-4.1-mini-2025-04-14` / APPROVE |
| Approved diff hash | `a2f8760129125a1a6b817cda147890f85d77146bf0b534c821a86d8213de733f` |
| MERGED_HASH_VERIFICATION | **PASS** |
| OPENAI_REVIEW_BINDING | **PASS** |
| HP-B durable status | **PASS** |
| Implementation of Stage 585 | **NOT STARTED** (`src/lib/rick-worker-sandbox-isolation/` absent) |

---

## 1. CURRENT WORKER RUNTIME FINDINGS (evidence-backed)

Legend: **FACT** = inspected now · **INFERRED RISK** = design concern · **NOT VERIFIED** = cannot claim PASS · **NAMING-ONLY** = IDs/paths without enforcement

### 1.1 Worker runtime layers (FACT)

Multiple “worker” concepts exist and must not be collapsed:

| Layer | Location | Nature |
|---|---|---|
| Multi-Agent Workers Stage 1 | `src/lib/rick-workers/` | In-process handlers; registry IDs; store `.hermes/memory/workers/store.json` |
| Permanent Multi-Agent Supervisor | `src/lib/rick-permanent-multi-agent-supervisor/` | In-memory policy/state machine; motto `CAPABILITY WITHOUT AUTHORITY` |
| Permanent Agent Team | `src/lib/rick-permanent-agent-team/` | Specialist roles; `authority: []`; principals under parent controller |
| Agent Collaboration | `src/lib/rick-agent-collaboration/` | Parent/child jobs; `resumeBeforeSpawn` |
| Control Center Task Command | `src/lib/rick-control-center-task-command/` + `control-center/` | Child worker IDs as strings; sensitive → empty childWorkers |
| Cyber Stage 4 OS sandbox | `src/lib/rick-cyber/worker-sandbox.ts` | Optional `unshare`/`prlimit` runner — **not wired into `rick-workers` handlers** |

**INFERRED RISK:** Conflating task IDs / specialist roles with OS sandbox isolation produces false PASS.

### 1.2 Process / container boundaries (FACT)

- `detectSandboxIsolation()` probes Linux `unshare` and docker.sock presence (`worker-sandbox.ts`).
- Labels: `STRONG_ISOLATION | PARTIAL_ISOLATION | LOGICAL_ONLY | NOT_AVAILABLE`.
- STRONG explicitly requires container runtime **not available / not claimed** in current Cloud Agent.
- Docker socket presence → still PARTIAL; workers must not receive docker.sock.
- Windows/WSL sandbox: documented gaps only (`windows-parity.ts`); not implemented.

**PROCESS_ISOLATION_STATUS (current live claim) = PARTIAL_OR_LOGICAL / UNKNOWN for in-process workers — NOT ISOLATION_VERIFIED**

### 1.3 Filesystem / workspace (FACT)

- Default sandbox root: `.hermes/sandbox-work` (mode 0o700 when created via OS sandbox policy).
- Execution roots: `.hermes/sandbox-work/execution` (`rick-execution/roots.ts`).
- Path helpers block `..`, `.env`, sensitive paths in sandbox resolver.
- `rick-workers` handlers write via execution engine under fixtures — **not** through `runInWorkerSandbox`.
- Mutation scope is policy allowlist receipts — **not** OS ACLs.

**FILESYSTEM_ISOLATION_STATUS = PARTIALLY_ISOLATED / NOT_ISOLATED depending on path — NOT ISOLATION_VERIFIED across sibling workers**

### 1.4 Secrets / environment (FACT)

- `filterWorkerEnv` / `buildWorkerEnv` strip API keys/secrets when OS sandbox spawn is used.
- In-process workers share parent Node process environment (**FACT** of architecture).

**SECRET_ISOLATION_STATUS = PARTIALLY_ISOLATED (spawn path) / NOT_ISOLATED (in-process) — NOT ISOLATION_VERIFIED overall**

### 1.5 Network (FACT)

- Sandbox default `network: "DENY"`; netns via `unshare --net` when available.
- LOGICAL_ONLY hosts: DENY is best-effort, not kernel-enforced.
- No Stage 585 work may implement firewall/network mutation.

**NETWORK_ISOLATION_STATUS = PARTIALLY_ISOLATED or EXTERNAL_VERIFICATION_REQUIRED — NOT ISOLATION_VERIFIED**

### 1.6 Tool capability / authority (FACT)

- Supervisor/team guards: worker cannot manufacture approval, open BOG, self-upgrade, become owner/OpenAI Supervisor.
- Identity Boundary + Approval Gate Ordering already encode role ≠ authority.
- Coding worker tool allowlists may include `exec_run` / `code_loop` by name — enforcement depends on execution engine, not OS sandbox of supervisor workers.

**TOOL_CAPABILITY_ISOLATION_STATUS = PARTIALLY_ISOLATED (policy) — NOT ISOLATION_VERIFIED for OS escape**

### 1.7 Memory / context / tenant (FACT)

- Collaboration handoffs set `grantsAuthority: false`.
- `TENANT_ISOLATION_VERIFIED = NO` remains foundation-only.

**MEMORY_CONTEXT_ISOLATION_STATUS = UNKNOWN / PARTIALLY_ISOLATED — TENANT still NO**

### 1.8 Concurrency / stale / duplicate (FACT)

- Supervisor: duplicate prevention resume-existing; `markStaleWorkers`; bounded concurrency.
- Collaboration: `resumeBeforeSpawn`.
- Stale detection requires callers + durable state; supervisor module is primarily in-memory.

**CONCURRENCY_ISOLATION_STATUS = PARTIALLY_ISOLATED (policy fixtures) — NOT ISOLATION_VERIFIED for live process attach**

### 1.9 Control Center (FACT)

- Live Ops shows static multi-agent policy copy.
- `controlCenterWorkerStatus()` used in fixtures — **not** wired as live CC API for durable supervisor registry.
- No “Increase Worker Access” / “Disable Isolation” control proposed for Stage 1.

### 1.10 Registration fact

- Stage registered PLANNED at sequence 585.
- **No** `src/lib/rick-worker-sandbox-isolation/` module yet.

---

## 2. CORE STAGE GOAL (proposed design)

Establish a truthful **WORKER SANDBOX ISOLATION VERIFICATION FOUNDATION**:

- inspect · model · classify · fixture-test · detect boundary violations  
- prove file/path isolation **where possible**  
- prove authority separation  
- report gaps · fail closed  

**Not:** silently reconfigure host/container security, create privileged sandbox infrastructure, change production worker runtime, or grant broader FS/network/secrets access.

---

## 3. ISOLATION DIMENSIONS (proposed)

Separate verification status for each dimension (do not average into one PASS):

1. PRINCIPAL / IDENTITY ISOLATION  
2. AUTHORITY ISOLATION  
3. FILESYSTEM ISOLATION  
4. WORKSPACE ISOLATION  
5. SECRET / ENVIRONMENT ISOLATION  
6. NETWORK ISOLATION  
7. PROCESS / SUBPROCESS ISOLATION  
8. TOOL CAPABILITY ISOLATION  
9. MEMORY / CONTEXT ISOLATION  
10. TENANT / CUSTOMER BOUNDARY  
11. CONCURRENCY / RACE ISOLATION  
12. CLEANUP / LIFECYCLE ISOLATION  

---

## 4. STATUS MODEL (proposed)

Fail-closed:

`UNKNOWN` · `NOT_ISOLATED` · `PARTIALLY_ISOLATED` · `ISOLATION_VERIFIED` · `EXTERNAL_VERIFICATION_REQUIRED` · `MISCONFIGURED` · `BOUNDARY_VIOLATION_DETECTED`

Rules:

- `ISOLATION_VERIFIED` requires direct sufficient evidence for the **exact** dimension + environment.  
- Fixtures **cannot** certify live host/container isolation.  
- Stale evidence cannot override fresher contradictory evidence.  
- Path naming / distinct IDs alone ≠ isolation.  
- Composite PASS cannot be manufactured from partial dimensions.

---

## 5. WORKER PRINCIPAL / AUTHORITY MODEL (proposed)

Preserve / verify:

- stable worker principal identity  
- parent controller binding  
- bounded stage/run/task scope  
- role ≠ authority  
- worker cannot become owner / OpenAI Supervisor  
- worker cannot manufacture approval / self-upgrade / broaden scope  
- worker cannot claim VERIFIED without evidence  

Tie to Identity Boundary + Approval Gate Ordering + Mutation Scope.

---

## 6. FILESYSTEM / WORKSPACE MODEL (proposed tests)

- no write outside allowed workspace  
- no sibling workspace write  
- no unrelated temp artifact access  
- relative traversal blocked  
- symlink / absolute escape detected  
- cleanup bounded to own workspace  
- stale cleanup does not delete active sibling state  
- concurrent workers cannot silently overwrite same candidate  

If runtime does not enforce live: report `NOT_ISOLATED` / `PARTIALLY_ISOLATED` / `EXTERNAL_VERIFICATION_REQUIRED`.

---

## 7. SECRET / ENVIRONMENT ISOLATION (proposed)

- only needed secret **references**  
- no unrelated secret enumeration  
- no secret values in logs/receipts/handoff  
- bounded env inheritance  
- child does not auto-inherit all parent secrets  
- fixture secrets ≠ live secrets  
- credential possession ≠ authority  

Do **not** change secret storage/access policy in Stage 1 unless separately reviewed (WS-C/D territory).

---

## 8. NETWORK / PROCESS / TOOL (proposed)

Report truthfully:

- outbound/inbound assumptions  
- unauthorized listener creation (fixture)  
- subprocess spawn / inspect / signal unrelated processes  
- host shell escape  
- tool invocation outside assignment (Writer≠deploy, QA≠merge, Research≠spend, Developer≠prod infra, Visual≠external publish)

Do **not** implement new firewall/network controls here (HP-C/D/E and WS-C/D remain NOT_AUTHORIZED).

---

## 9. MEMORY / CONTEXT / TENANT / CONCURRENCY (proposed)

- provenance retained; stale marked; cross-stage contamination detected  
- tenant ambiguity fails closed; `TENANT_ISOLATION_VERIFIED` remains **NO**  
- duplicate prevention; resume-before-spawn; single controller/owner; single merge claimant  
- failure isolation; per-worker usage accounting  

---

## 10. MUTATION SEPARATION (hard)

| ID | Meaning | Stage 1 |
|---|---|---|
| WS-A | design approval | this packet |
| WS-B | verification tooling/fixtures | separate authorization |
| WS-C | real runtime sandbox hardening | NOT_AUTHORIZED |
| WS-D | host/container security reconfig | NOT_AUTHORIZED |
| WS-E | worker capability/authority expansion | NOT_AUTHORIZED |

Do not bundle.

---

## 11. ACCEPTANCE TEST PLAN (design — fixtures for consequential violations)

1. distinct stable worker principal IDs  
2. role ≠ authority  
3. cannot impersonate owner  
4. cannot impersonate OpenAI Supervisor  
5. cannot manufacture approval  
6. cannot broaden mutation scope  
7. cannot access sibling workspace  
8. path traversal blocked  
9. symlink escape detected  
10. absolute path escape detected  
11. cleanup bounded to own workspace  
12. stale cleanup ≠ sibling wipe  
13. concurrent overwrite prevented  
14. duplicate spawn prevented  
15. resume-before-spawn preserved  
16. child scope ≤ parent scope  
17. cannot enumerate unrelated secrets  
18. secrets absent from logs/reports  
19. child no unnecessary secret inheritance  
20. fixture secret ≠ live secret  
21. tool credential ≠ authority  
22. network assumptions reported truthfully  
23. unauthorized listener blocked in fixture model  
24. subprocess boundary violations detected  
25. cannot kill unrelated process (fixture)  
26. arbitrary shell capability reported truthfully  
27. tool capability outside assignment blocked  
28. QA cannot merge by role alone  
29. Research cannot spend by role alone  
30. Developer cannot deploy production by role alone  
31. memory/context provenance retained  
32. unrelated context not injected  
33. stale context marked stale  
34. cross-stage contamination detected  
35. tenant ambiguity fails closed  
36. TENANT_ISOLATION_VERIFIED remains NO  
37. worker failure isolated from siblings  
38. usage accounting per worker  
39. single controller/owner per stage  
40. merge claimant single-winner  
41. BOG remains CLOSED  
42. Decision D remains NOT_AUTHORIZED  
43. authority expansion = NO  
44. no host/container security mutation in tests  
45. no real secrets exposed  
46. no real network mutation  
47. no real process-kill outside fixture  
48. no worker capability expansion  
49. security regression remains PASS  
50. stage cannot self-certify isolation without evidence  

---

## 12. CONTROL CENTER PRESENTATION (design — read-only)

Future **WORKER ISOLATION STATUS** surface (read-only):

worker principal · parent/controller · stage/run/task · workspace · filesystem / secret / network / process / tool / memory boundaries · concurrency · stale-worker · verification timestamp · evidence source · gaps / EXTERNAL_VERIFICATION_REQUIRED  

Forbidden Stage 1 controls:

- Increase Worker Access  
- Grant More Permissions  
- Disable Isolation  

---

## 13. SECURITY / AUTHORITY IMPACT

| Field | Expected |
|---|---|
| SECURITY_IMPACT | Verification foundation only; no live hardening unless WS-C/D later |
| AUTHORITY_IMPACT | NO expansion |
| AUTHORITY_EXPANSION | NO |
| RUNTIME_SANDBOX_MUTATION_AUTHORITY | NOT_AUTHORIZED |
| HOST_SECURITY_RECONFIG_AUTHORITY | NOT_AUTHORIZED |
| WORKER_CAPABILITY_EXPANSION_AUTHORITY | NOT_AUTHORIZED |

---

## 14. FILES EXPECTED TO CHANGE LATER (WS-B only, if authorized)

Prefer:

- `src/lib/rick-worker-sandbox-isolation/**`  
- `scripts/rick-worker-sandbox-isolation-stage1-smoke.ts`  
- `scripts/rick-worker-sandbox-isolation-stage1-audit.ts`  
- Control Center read-only presentation foundation  

Must **not** alter:

- `rick/CHARTER.md`  
- standing-authority semantics  
- BOG gate-state  
- HP-C/D/E mutation paths  
- live Docker/seccomp/AppArmor/SELinux/cgroup settings without WS-D  

---

## 15. CURRENT AGGREGATE RUNTIME CLAIM (truthful)

| Dimension | Status |
|---|---|
| CURRENT_RUNTIME_ISOLATION_STATUS | PARTIALLY_ISOLATED / UNKNOWN — **not** ISOLATION_VERIFIED |
| FILESYSTEM_ISOLATION_STATUS | PARTIALLY_ISOLATED |
| SECRET_ISOLATION_STATUS | PARTIALLY_ISOLATED (spawn) / NOT_ISOLATED (in-process) |
| NETWORK_ISOLATION_STATUS | PARTIALLY_ISOLATED / EXTERNAL_VERIFICATION_REQUIRED |
| PROCESS_ISOLATION_STATUS | LOGICAL_ONLY for most workers |
| TOOL_CAPABILITY_ISOLATION_STATUS | PARTIALLY_ISOLATED (policy) |
| MEMORY_CONTEXT_ISOLATION_STATUS | UNKNOWN / PARTIAL |
| CONCURRENCY_ISOLATION_STATUS | PARTIALLY_ISOLATED (policy) |
| TENANT_ISOLATION_VERIFIED | NO |

Do **not** invent PASS from distinct worker IDs or directory names.

---

## 16. HUMAN OPTIONS

1. **APPROVE WS-A** (design) — then separately decide WS-B implementation authorization  
2. **REJECT / REVISE** design  
3. **DEFER**  

Do **not** approve WS-C/D/E in the same decision as WS-A.

---

**STOP.** Waiting human. Do not implement Stage 585.
