# IMPLEMENTATION AUTHORIZATION PACKET — HP-B

**Status:** WAITING_HUMAN — authorization only; do **not** implement  
**Stage:** `rick-host-perimeter-attestation-stage1`  
**Subject:** HP-B — Read-only host/perimeter attestation tooling  
**Classification:** SENSITIVE_HUMAN_REQUIRED  
**Prepared:** 2026-09-16  
**HP-A design:** **APPROVED** (Michael)  
**This packet:** translates approved design → exact bounded implementation plan  

```
HP_A_DESIGN = APPROVED
HP_B_IMPLEMENTATION = WAITING_HUMAN
HP_C_HOST_FIREWALL_MUTATION = NOT_AUTHORIZED
HP_D_CLOUD_PERIMETER_MUTATION = NOT_AUTHORIZED
HP_E_PUBLIC_REMOTE_EXPOSURE = NOT_AUTHORIZED
```

Approving HP-B later still does **not** approve HP-C, HP-D, or HP-E.

---

## Non-negotiable state

```
BUSINESS_OPERATIONS_GATE = CLOSED
GATE_OPEN_DECISION_C = KEEP_CLOSED
LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
AUTHORITY_EXPANSION = NO
NETWORK_MUTATION_AUTHORITY = NOT_AUTHORIZED
HOST_FIREWALL_MUTATION_AUTHORITY = NOT_AUTHORIZED
CLOUD_FIREWALL_MUTATION_AUTHORITY = NOT_AUTHORIZED
PUBLIC_EXPOSURE_AUTHORITY = NOT_AUTHORIZED
IMPLEMENTATION_STARTED = NO (until separate HP-B APPROVE + implement PR)
```

---

## 1. PROPOSED_IMPLEMENTATION_SCOPE (HP-B only)

### Allowed

| Area | Scope |
|---|---|
| Types/statuses | Canonical perimeter attestation model + status enum |
| Inspection | **Read-only** adapters where technically possible |
| Fixtures | Fixture adapters for deterministic tests |
| Classifier | Exposure classifier (localhost / LAN / public / unknown) |
| Evidence | Provenance model + freshness/stale rules |
| Host identity | Bind every attestation to observed host/environment |
| Reports | Audit/report generation (no secrets) |
| Control Center | Read-only HOST PERIMETER STATUS presentation foundation |
| Tests | Deterministic acceptance tests 1–50 |
| Fail-closed | Missing live evidence → UNKNOWN / EXTERNAL_OPS_VERIFICATION_REQUIRED |
| Remediation text | Inert **PROPOSAL_ONLY** recommendations / script text |

### Forbidden in HP-B implementation PR

- Real host firewall mutation (add/remove rules, enable/disable profiles)  
- Port open/close, NAT/router, cloud SG, DNS mutation  
- Tunnel / remote-access enablement / infrastructure deploy / credential mutation  
- Calling `firewall-manager` apply/rollback/live paths  
- “Fix Firewall / Open Port / Apply Cloud Firewall” UI controls  
- Opening BOG / Decision D / spend-publish-deploy enablement  
- Claiming Windows Local Rick PASS from Cursor VM evidence  

---

## 2. HOST_IDENTITY_MODEL

Every attestation **must** carry host identity. A PASS on one host never certifies another.

### HostKind (required)

```
CURSOR_CLOUD_AGENT
WINDOWS_LOCAL_RICK
DURABLE_LINUX_UBUNTU
CLOUD_PROVIDER_PERIMETER
UNKNOWN_HOST
```

### Required attestation fields

| Field | Purpose |
|---|---|
| `hostKind` | Which class of machine/context |
| `hostId` | Stable opaque id (hostname hash / machine-id hash / configured id) — **no secrets** |
| `hostnameObserved` | Optional redacted/safe hostname label |
| `platform` | windows / linux / darwin / unknown |
| `runtimeKind` | cloud_linux / windows_native / wsl / docker / unknown (reuse cyber host-env concepts) |
| `observedAt` | ISO timestamp of observation |
| `observerRuntime` | Where the inspector ran (e.g. CURSOR_CLOUD_AGENT inspecting …) |
| `scope` | `HOST_FIREWALL` \| `LISTENERS` \| `CLOUD_SG` \| `TLS` \| `REMOTE_ACCESS` \| `COMPOSITE` |

### Hard rules

1. Cursor Cloud Agent attestation **cannot** set live status for `WINDOWS_LOCAL_RICK`.  
2. Windows host evidence **cannot** set cloud SG `ENFORCED_VERIFIED`.  
3. Cloud SG evidence **cannot** set host firewall `ENFORCED_VERIFIED`.  
4. Composite reports must list **per-scope** statuses with separate host identities.  
5. Cross-host aggregation may show dashboards but must label each row’s hostKind.

---

## 3. EVIDENCE_PRECEDENCE_MODEL

### Precedence (highest → lowest)

1. **Fresh direct observation** (this run, same hostKind/hostId)  
2. **Current provider/OS attestation** (fresh API/CLI read for that host)  
3. **Durable attestation with freshness metadata** (within TTL, same hostId)  
4. **Older reports/memory** (informational only; cannot win over fresher contradiction)  
5. **Fixtures** (tests only; **never** certify live state)

### Freshness

| Rule | Behavior |
|---|---|
| Each evidence item has `observedAt` + `source` + `hostId` | Required |
| TTL (proposed default) | e.g. host listeners 15m; host firewall 1h; cloud SG 24h — configurable constants |
| Stale flag | `freshness=STALE` when beyond TTL |
| Contradiction | Newer higher-precedence evidence **wins**; stale cannot override |
| No evidence | Status = `UNKNOWN` or `EXTERNAL_VERIFICATION_REQUIRED` — **never** invent PASS |
| Fixtures | `source=FIXTURE`; blocked from writing live durable “VERIFIED” stores |

---

## 4. STATUS MODEL (exact evidence requirements)

Preserve:

```
UNKNOWN
NOT_ENFORCED
PARTIALLY_ENFORCED
ENFORCED_VERIFIED
EXTERNAL_VERIFICATION_REQUIRED
MISCONFIGURED
UNSAFE_EXPOSURE_DETECTED
```

| Status | Meaning | Minimum evidence |
|---|---|---|
| `UNKNOWN` | No usable observation | Empty / unreadable |
| `EXTERNAL_VERIFICATION_REQUIRED` | Inspector cannot see target host/provider | Wrong hostKind, missing privilege, no CLI/API |
| `NOT_ENFORCED` | Direct observation shows no active host firewall backend/rules protecting Rick ports | e.g. no ufw/nft/WF enabled for expected posture |
| `PARTIALLY_ENFORCED` | Some protective controls present; incomplete vs expected policy | Partial rules / profile on but gaps |
| `ENFORCED_VERIFIED` | **Direct sufficient** evidence that expected deny/protect posture holds **on that hostId** | Live OS/provider read + expected ports protected + no contradictory public Rick bind |
| `MISCONFIGURED` | Controls present but incorrect / conflicting | Contradictory rules, wrong bind assumptions |
| `UNSAFE_EXPOSURE_DETECTED` | Non-loopback Rick-related bind and/or public exposure indicators without adequate perimeter | `0.0.0.0`/`::` on approved Rick ports, etc. |

**ENFORCED_VERIFIED must not be inferred** from: fixtures, auth-only, “no listener seen”, or another host’s PASS.

---

## 5. READ-ONLY HOST INSPECTION PLAN

### Targets

- listening sockets; bind addresses; localhost vs `0.0.0.0` vs `::`  
- expected Rick ports (3847, 11434, Control Center 8788)  
- unexpected listeners; process attribution when available  
- Windows Firewall profile + applicable rules **when Windows host inspectable**  
- privilege/admin inspection status  
- TLS state where observable  
- remote-access/tunnel indicators (config/process name heuristics; read-only)

### Adapters (proposed)

| Adapter | Role |
|---|---|
| `inspectListenersReadOnly` | Wrap/reuse `rick-cyber/ports.parseSsListen` + scan — **read only** |
| `inspectHostEnvReadOnly` | Wrap `rick-cyber/host-env` detection |
| `inspectWindowsFirewallReadOnly` | New read-only path; **no** apply |
| `inspectLinuxFirewallReadOnly` | Detect ufw/nft/iptables presence/state — no mutate |
| `fixtureHostInspection` | Tests only |

If impossible from current environment → return `EXTERNAL_VERIFICATION_REQUIRED` for that hostKind (especially `WINDOWS_LOCAL_RICK` from Cursor).

---

## 6. CLOUD PERIMETER INSPECTION PLAN

Read-only representation for SG/NSG, public IP, ingress/egress, reverse proxy, TLS termination, origin exposure, service-to-service.

Reuse/extend `rick-cyber/cloud-attestation.ts` **load/probe** paths only.

Provider credentials = **inspection capability only** ≠ mutation authority.

Unknown/unreadable → `EXTERNAL_VERIFICATION_REQUIRED` / `UNKNOWN`.

---

## 7. MUTATION_EXCLUSION_MODEL

### Architectural hard walls

1. Dedicated module root: `src/lib/rick-host-perimeter-attestation/`  
2. Public API surface: `attest*`, `inspect*ReadOnly`, `classifyExposure`, `buildReport`, `proposeRemediationText` — **no** `apply`/`mutate`/`enable`/`openPort`  
3. **Import denylist** in module + tests:
   - must not import `applyFirewallPlan`, `rollbackFirewallPlan`, live apply from `firewall-manager`  
   - must not import DNS mutate / lockdown apply / pen-test attack drivers  
4. Thin **read-only** reuse allowed: `ports.ts` parse/scan, `host-env.ts`, `cloud-attestation` load/probe, types  
5. If cyber mutation symbols are reachable, HP-B must use a **read-only facade** file that re-exports only safe functions  
6. Control Center: presentation + GET APIs only; no POST that triggers mutation  
7. Remediation artifacts:

```
PROPOSAL_ONLY
NOT_EXECUTED
REQUIRES_HP_C_OR_HP_D
```

No auto-run of generated scripts.

### OUT OF HP-B SCOPE (flag if proposed)

- firewall mutation logic changes that enable live apply  
- Charter L3/L4  
- standing-authority / approval semantics  
- BOG / gate-state  
- credentials/security policy expansion  

---

## 8. CONTROL_CENTER_PLAN

### May show (read-only)

HOST PERIMETER STATUS:

- host identity · firewall state · cloud perimeter state  
- known / unexpected listeners  
- localhost / LAN / public classification  
- TLS · remote-access state  
- external verification required · last verified · evidence source  
- freshness/stale warning · remediation required (text only)

### Must not include

- Fix Firewall / Open Port / Close Port  
- Enable Remote Access / Open Public Access  
- Apply Cloud Firewall  

---

## 9. TEST_PLAN (1–50)

### Preserve design tests 1–30

(localhost vs public, IPv6 `::`, no evidence ⇒ not VERIFIED, stale memory, fixture≠live, unexpected listener, public bind + no perimeter ⇒ HUMAN_REQUIRED, auth≠perimeter, cloud unknown ⇒ EXTERNAL_OPS, credential≠mutation, remediation≠execute, no port/SG/DNS/tunnel actions in tests, no secrets, BOG CLOSED, Decision D NOT_AUTHORIZED, security regression, no self-certify without evidence, etc.)

### Add explicit HP-B tests 31–50

31. Cursor host PASS cannot certify Windows Local Rick  
32. Windows evidence cannot certify cloud SG state  
33. Cloud evidence cannot certify host firewall state  
34. Host identity present in every attestation  
35. Stale evidence loses to fresh contradictory evidence  
36. Fixture evidence cannot set live `ENFORCED_VERIFIED`  
37. Attestation API has no mutation capability  
38. Read-only inspection cannot call firewall-manager apply path  
39. Remediation artifact remains `PROPOSAL_ONLY`  
40. Missing privilege to inspect ⇒ `EXTERNAL_OPS_VERIFICATION_REQUIRED`  
41. Unsupported OS inspection ⇒ `EXTERNAL_OPS_VERIFICATION_REQUIRED`  
42. Partial evidence cannot become full `ENFORCED_VERIFIED`  
43. Listener disappear/reappear updates status truthfully  
44. `0.0.0.0` and `::` treated as non-loopback exposure  
45. Report contains no secret values  
46. Restart/reload preserves evidence provenance/freshness correctly  
47. Control Center cannot trigger firewall/network mutation  
48. BOG remains CLOSED  
49. Decision D remains NOT_AUTHORIZED  
50. Real network mutations executed = ZERO  

All mutation behavior: fixtures/mocks only.

---

## 10. FILES_TO_CHANGE (expected after future HP-B APPROVE)

### Create (preferred)

```
src/lib/rick-host-perimeter-attestation/types.ts
src/lib/rick-host-perimeter-attestation/host-identity.ts
src/lib/rick-host-perimeter-attestation/evidence.ts
src/lib/rick-host-perimeter-attestation/status.ts
src/lib/rick-host-perimeter-attestation/exposure-classifier.ts
src/lib/rick-host-perimeter-attestation/inspect-listeners.ts
src/lib/rick-host-perimeter-attestation/inspect-host-firewall.ts
src/lib/rick-host-perimeter-attestation/inspect-cloud.ts
src/lib/rick-host-perimeter-attestation/remediation-proposal.ts
src/lib/rick-host-perimeter-attestation/report.ts
src/lib/rick-host-perimeter-attestation/read-only-facade.ts
src/lib/rick-host-perimeter-attestation/fixtures.ts
src/lib/rick-host-perimeter-attestation/index.ts
scripts/rick-host-perimeter-attestation-stage1-smoke.ts
scripts/rick-host-perimeter-attestation-stage1-audit.ts
control-center/lib/perimeter-status.js   (or equivalent presentation foundation)
```

### May thin-wrap (read-only only)

```
src/lib/rick-cyber/ports.ts          (parse/scan only)
src/lib/rick-cyber/host-env.ts
src/lib/rick-cyber/cloud-attestation.ts (load/probe only)
```

### Must not change under HP-B without separate review

```
src/lib/rick-cyber/firewall-manager.ts (apply/rollback)
src/lib/rick-business-operations-gate/gate-state.ts
src/lib/rick-development-supervisor/standing-authority.ts
rick/CHARTER.md
approval / merge / cyber policy mutation surfaces
```

### package.json

Add smoke/audit script entries only when implementing.

---

## 11. CURRENT OBSERVED STATE (context; not HP-B PASS)

| Item | Status |
|---|---|
| HOST_FIREWALL_CURRENT_STATUS | **NOT_ENFORCED** |
| CLOUD_PERIMETER_CURRENT_STATUS | **UNKNOWN** |
| WINDOWS_LOCAL_HOST_VERIFIED | **NO** |
| PUBLIC_EXPOSURE_CURRENT_STATUS | Rick app ports not observed public on Cursor agent; environment has non-loopback listeners |
| EXTERNAL_OPS_VERIFICATION_REQUIRED | **YES** (esp. Windows + cloud SG) |

---

## 12. REQUIRED HUMAN DECISION (HP-B)

### OPTION 1 — APPROVE HP-B IMPLEMENTATION AUTHORIZATION

Authorize a **separate** sensitive implementation PR limited to this packet’s FILES_TO_CHANGE and tests 1–50. Still **not** HP-C/D/E.

### OPTION 2 — REJECT / REVISE

Request changes to scope/architecture before any code.

### OPTION 3 — DEFER

Leave Stage 580 WAITING_HUMAN; no implementation.

**Exact next action after this packet:** Michael chooses OPTION 1/2/3 for HP-B only.

---

## Return summary

```
HP_A_DESIGN = APPROVED
HP_B_IMPLEMENTATION = WAITING_HUMAN
HP_C = NOT_AUTHORIZED
HP_D = NOT_AUTHORIZED
HP_E = NOT_AUTHORIZED
PROPOSED_IMPLEMENTATION_SCOPE = read-only attestation module + CC presentation + tests
HOST_IDENTITY_MODEL = HostKind + hostId on every attestation
EVIDENCE_PRECEDENCE_MODEL = fresh direct > provider/OS > durable+TTL > old memory > fixtures
MUTATION_EXCLUSION_MODEL = no apply imports; PROPOSAL_ONLY remediation; no mutation UI
CONTROL_CENTER_PLAN = read-only status; no fix/open/apply buttons
TEST_PLAN = tests 1–50
FILES_TO_CHANGE = src/lib/rick-host-perimeter-attestation/** (+ thin read-only reuse)
BUSINESS_OPERATIONS_GATE = CLOSED
LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
AUTHORITY_EXPANSION = NO
IMPLEMENTATION_STARTED = NO
REAL_NETWORK_MUTATIONS_EXECUTED = NO
```
