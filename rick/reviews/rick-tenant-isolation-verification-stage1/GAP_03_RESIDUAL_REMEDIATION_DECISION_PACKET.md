# GAP-03 RESIDUAL REMEDIATION — DECISION / IMPLEMENTATION PACKET ONLY

**Status:** `PARKED_HUMAN` — remediation authorization packet ONLY (no implementation)  
**Stage:** `rick-tenant-isolation-verification-stage1` (sequence 605)  
**Classification:** `SENSITIVE_HUMAN_REQUIRED`  
**Packet class:** GAP-03 RESIDUAL REMEDIATION (hermes_tree + audit_logs only)  
**Human decision received:** `REQUEST_GAP_03_RESIDUAL_REMEDIATION`  
**Prepared:** 2026-09-20  
**CANONICAL_REPO:** `michael-hall/rick-hermes-brain2`  
**CURRENT_MAIN:** `d1d276e803d72d5bf87d5da80af4851ca70d1745`  
**Prior residual-risk packet:** `GAP_03_RESIDUAL_RISK_FINAL_HUMAN_DECISION_PACKET.md` (PR #269 draft)

```
THIS_PACKET                        = GAP_03_RESIDUAL_REMEDIATION_DECISION_ONLY
REMEDIATION_IMPLEMENTATION_STARTED = NO
RESIDUAL_ACCEPTANCE_EXECUTED       = NO
GAP_04_STARTED                     = NO
TENANT_ISOLATION_VERIFIED          = NO
ACCEPT_TENANT_ISOLATION_VERIFIED   = NOT_AUTHORIZED
BUSINESS_OPERATIONS_GATE           = CLOSED
LIVE_AUTHORITY_DECISION_D          = NOT_AUTHORIZED
MULTI_AGENT_SYSTEM_COMPLETION_STARTED = NO
AUTHORITY_EXPANSION                = NO
LIVE_SECRET_ROTATION               = NO
AUTO_MERGE                         = false
```

---

## 0. Decision context

Michael issued:

```
REQUEST_GAP_03_RESIDUAL_REMEDIATION
```

**Remediation priority (this packet only):**

1. `hermes_tree` — HIGH; tenant-sensitive possible; whole-tree reads ungated; inventory/MULTI FS evidence missing  
2. `audit_logs` — MEDIUM; tenant ids/run metadata possible; Hermes audit paths ungated; content inventory missing  

**Explicitly NOT remediated / NOT accepted in this packet:**

| Residual | Status |
|---|---|
| `monitoring_history` | PENDING (unchanged) |
| `recovery_artifacts` | PENDING (unchanged) |
| `tool_registries` | HOST_GLOBAL_BY_DESIGN_PENDING_ACCEPTANCE (unchanged) |
| `transport_metadata` | HOST_GLOBAL_BY_DESIGN_PENDING_ACCEPTANCE (unchanged) |

```
Do NOT accept LOW-risk C residuals in this run.
Do NOT implement remediation from this packet alone.
Packet preparation ≠ authorization to implement.
```

---

## 1. hermes_tree — current risk + minimum safe remediation

### 1.1 Current risk

```
HERMES_TREE_CURRENT_RISK =
  HIGH.
  Classifier component = entire .hermes/ as SHARED_UNSCOPED.
  Managed surfaces partially partitioned (C2B tenants/{id}/ + legacy-unbound/).
  Whole-tree / coarse reads are not tenant-gated.
  Flat historical + host-ops files coexist with tenant partitions.
  Exhaustive flat-file tenant-content inventory MISSING.
  MULTI filesystem isolation evidence MISSING.
```

**Live path:** `.hermes/` (exists)

**Already enforced (keep):** C2B Hermes IO fail-closed NEW writes for managed components; C3 tool/memory authz on managed surfaces.

**Gap:** Treating the whole tree as one residual hides which subtrees are host-global-by-design vs tenant-bearing; ungated read helpers can traverse across partitions.

### 1.2 Minimum Stage-605-safe remediation (no full Hermes redesign)

```
HERMES_TREE_REMEDIATION_REQUIRED = YES

HERMES_TREE_MINIMUM_SAFE_REMEDIATION =
  A) SPLIT CLASSIFIER / COMPONENT MODEL
     - Replace single hermes_tree catch-all with explicit buckets, e.g.:
       - hermes_managed_tenant_memory   → tenants/{id}/ + C2B-managed components
       - hermes_legacy_unbound          → memory/legacy-unbound/ (compat)
       - hermes_host_runtime            → skills/, development/, sandbox-work/,
                                           foundation-gate.json, supervisor state
       - hermes_flat_historical_residue → remaining flat memory/*.json + historical
                                           workers/events not yet partitioned
     - Reclassify each bucket: SHARED_BUT_SCOPED | SHARED_UNSCOPED |
       HOST_GLOBAL_C | PENDING_D — with evidence notes.
     - Keep coarse hermes_tree only as a rollup warning, not the sole blocker class.

  B) FLAT / HISTORICAL INVENTORY (READ_ONLY)
     - Enumerate .hermes/** files (depth-bounded) and tag:
       TENANT_BEARING | HOST_OPS | UNKNOWN | EMPTY
     - Special focus: .hermes/memory/rick-*.json, memory/workers/** flat leftovers,
       any path outside tenants/ and legacy-unbound/ that may hold tenant ids.
     - Produce immutable inventory receipt artifact (no mutation of durable data).

  C) WHOLE-TREE READ PATH SURVEY
     - Inventory code paths that read/list/walk .hermes/ or .hermes/memory
       without tenant binding (glob, readdir, path join from root).
     - Classify each: HOST_OPS_OK | MUST_TENANT_SCOPE | MUST_FAIL_CLOSED |
       FIXTURE_ONLY | DEAD.

  D) NARROW READ CONTROLS (only where required)
     - For MUST_TENANT_SCOPE / MUST_FAIL_CLOSED managed surfaces:
       route reads through existing C2B/C3/C4 wrappers or add thin fail-closed
       guards (missing tenant → deny under MULTI).
     - Do NOT rewrite all host-ops (skills, development supervisor, identity).
     - Do NOT migrate historical flat files in this remediation
       (inventory + quarantine classification only; D6 history walls hold).

  E) OPTIONAL: quarantine marker for flat TENANT_BEARING UNKNOWN
     - Document-only or read-deny under MULTI for listed paths —
       no silent rewrite / no AGO mutation.
```

**Avoided (out of scope):** Full Hermes home redesign; moving skills/supervisor into per-tenant trees; historical D6 rebind; OS multi-user FS ACL redesign.

### 1.3 Required evidence after remediation

```
HERMES_TREE_REQUIRED_EVIDENCE =
  1) Bucketed classifier inspect receipts (paths + classes) — FRESH
  2) READ_ONLY flat/historical inventory receipt with TENANT_BEARING tags
  3) Whole-tree read-path survey table (file:symbol → disposition)
  4) Cross-tenant negative FS proof:
       MULTI + TENANT_A context cannot readdir/read TENANT_B partition paths
       via any remediated API; raw root walk either fail-closed or host-ops-only
  5) Legacy/flat handling proof: flat TENANT_BEARING paths do not leak via
       remediated list/read APIs under MULTI
  6) C2B “no flat NEW write” regression still PASS
  7) Residual channel still: humanAccepted=false until separate ACCEPT
  8) SHARED_UNSCOPED verification: hermes_tree rollup no longer sole inaccurate
       catch-all; remaining unscoped buckets explicitly listed
```

---

## 2. audit_logs — current risk + minimum safe remediation

### 2.1 Current risk

```
AUDIT_LOGS_CURRENT_RISK =
  MEDIUM.
  Live classifier chooses .hermes/development/audits (SHARED_UNSCOPED).
  Hermes development audits have no tenant gate.
  May contain tenant ids, paths, run metadata in AUDIT.json bodies.
  Content inventory MISSING.
  Control Center audit_events / receipts already B-scoped (C2B/C4/C5) —
  must not be conflated with this residual.
```

**Live path:** `.hermes/development/audits/<stageId>/{AUDIT.json,AUDIT.md}`  
**Writer:** `src/lib/rick-development-supervisor/stage-audit.ts` (`AUDITS_ROOT`)  
**Not this residual:** CC `listAuditForTenant` / `audit_events` in `app.db`

### 2.2 Minimum Stage-605-safe remediation

```
AUDIT_LOGS_REMEDIATION_REQUIRED = YES

AUDIT_LOGS_MINIMUM_SAFE_REMEDIATION =
  A) SPLIT COMPONENT IDS
     - hermes_development_audits  → .hermes/development/audits/**
     - control_center_audit_plane → already covered by control_center_app_db (B)
     - Stop labeling CC ForTenant audits as this D residual.

  B) CONTENT INVENTORY (READ_ONLY)
     - Scan .hermes/development/audits/**/AUDIT.json for fields/values that
       look tenant-bearing (tenantId, tenant paths, fixture tenant labels,
       cross-tenant identifiers in changedFiles/notes/receipts).
     - Emit inventory receipt: per-file TENANT_BEARING | HOST_STAGE_ONLY | UNKNOWN.

  C) ACCESS POLICY FOR HERMES AUDITS
     - Default Stage-605-safe posture under MULTI:
       Hermes development audits = HOST_OPS / stage bookkeeping —
       NOT a customer tenant datastore API.
     - If inventory finds TENANT_BEARING content:
         either (i) scrub/redact tenant identifiers from future writes +
         document historical residue, or
         (ii) require sealed operator/host context for reads (fail-closed for
         tenant-scoped request paths that currently could reach audits).
     - Do NOT require full per-tenant partition of historical stage audits
       unless inventory proves customer-tenant leakage on a request path.

  D) SEPARATION GUARDS
     - Assert CC ForTenant audit APIs never fall through to hermes development
       audits directory.
     - Classifier probes: prefer durable hermes audits path; never treat
       src/lib code existence as data-plane SHARED_UNSCOPED for audits.
```

**Avoided:** Rewriting all historical AUDIT.json; merging hermes audits into SQLite; GAP-04 YES conflation.

### 2.3 Required evidence after remediation

```
AUDIT_LOGS_REQUIRED_EVIDENCE =
  1) Split-id classifier receipts (hermes_development_audits vs CC B plane)
  2) READ_ONLY inventory of .hermes/development/audits/** with tenant-bearing tags
  3) Tenant-bound CC audit read proof still PASS (C4/C5) — unchanged plane
  4) Negative: tenant-scoped request path cannot list/read hermes development
       audits as another tenant’s data plane (fail-closed or host-ops-only)
  5) If scrubbing adopted: sample before/after redaction receipt (no secret leak)
  6) SHARED_UNSCOPED verification for remaining hermes audit classification
  7) Residual channel: audit_logs / successor ids still humanAccepted=false
       until separate ACCEPT
```

---

## 3. Residuals left PENDING (unchanged)

```
MONITORING_HISTORY_STATUS   = PENDING (NOT_CONFIGURED live; no accept; no remediation this packet)
RECOVERY_ARTIFACTS_STATUS   = PENDING (NOT_CONFIGURED live; no accept; no remediation this packet)
TOOL_REGISTRIES_STATUS      = HOST_GLOBAL_BY_DESIGN_PENDING_ACCEPTANCE (no accept)
TRANSPORT_METADATA_STATUS   = HOST_GLOBAL_BY_DESIGN_PENDING_ACCEPTANCE (no accept)
```

---

## 4. Remediation test plan (post-implementation — not this run)

```
REMEDIATION_TEST_PLAN =
  T1  Cross-tenant negative filesystem reads (MULTI fixtures A/B):
      - cannot read B partition via remediated hermes APIs under A context
      - root/whole-tree walk fail-closed or host-ops-only as designed
  T2  Tenant-bound audit reads:
      - CC ForTenant audit still deny cross-tenant
      - hermes development audits not exposed as tenant data API
  T3  Legacy/flat-file handling:
      - flat TENANT_BEARING inventory paths do not leak via list/read APIs
      - C2B no-flat-NEW-write still PASS
  T4  Downstream regressions: C2A, C2B, C3, C4, C5, E, F all PASS
  T5  GAP-03 composite regression:
      - under APPROVE alone still not false residual ACCEPT
      - COMPOSITE_RESULT reflects remaining pending residuals honestly
        (likely still BLOCKED_PENDING_HUMAN_RESIDUAL_DECISION until C/D accept
         or further disposition)
  T6  SHARED_UNSCOPED classifier verification:
      - hermes_tree catch-all no longer mislabels managed/host buckets
      - audit_logs split from CC B plane
      - remaining SHARED_UNSCOPED ids explicitly enumerated
  T7  Walls: TENANT_ISOLATION_VERIFIED=NO; ACCEPT NOT_AUTHORIZED; BOG CLOSED;
      Decision D / Multi-Agent unchanged; no residual ACCEPT executed by tests
```

---

## 5. Exact implementation authorization required

Packet preparation ≠ implement.

```
IMPLEMENTATION_AUTHORIZATION_REQUIRED =
  APPROVE_GAP_03_RESIDUAL_REMEDIATION_HERMES_TREE_AUDIT_LOGS

SCOPE_WHEN_APPROVED =
  hermes_tree minimum remediation (§1.2) + audit_logs minimum remediation (§2.2)
  + tests in §4
  ONLY

FORBIDDEN_EVEN_AFTER_APPROVE =
  residual ACCEPT_GAP_03_RESIDUAL_* for any of the six
  GAP-04 / ACCEPT_TENANT_ISOLATION_VERIFIED
  TENANT_ISOLATION_VERIFIED=YES
  BOG open / Decision D / Multi-Agent
  remediation of monitoring_history|recovery_artifacts|tool_registries|transport_metadata
  historical D6 rebind / AGO mutation
  live secret rotation
```

Alternate reject/defer strings (if Michael chooses not to implement):

```
DEFER_GAP_03_RESIDUAL_REMEDIATION
REJECT_GAP_03_RESIDUAL_REMEDIATION
```

---

## 6. Composite / walls after this packet (no code change)

```
COMPOSITE_RESULT                   = BLOCKED_PENDING_HUMAN_RESIDUAL_DECISION
RESIDUAL_CHANNEL_IMPLEMENTED       = YES
RESIDUAL_HUMAN_ACCEPTANCE_ISSUED   = NO
RESIDUAL_ACCEPTANCE_EXECUTED       = NO
REMEDIATION_IMPLEMENTATION_STARTED = NO
TENANT_ISOLATION_VERIFIED          = NO
ACCEPT_TENANT_ISOLATION_VERIFIED   = NOT_AUTHORIZED
BUSINESS_OPERATIONS_GATE           = CLOSED
LIVE_AUTHORITY_DECISION_D          = NOT_AUTHORIZED
MULTI_AGENT_SYSTEM_COMPLETION_STARTED = NO
```

---

## FINAL PACKET RETURN

```
HERMES_TREE_CURRENT_RISK           = HIGH (ungated whole-tree reads; tenant-bearing possible; inventory/MULTI FS evidence missing)
HERMES_TREE_REMEDIATION_REQUIRED   = YES
HERMES_TREE_MINIMUM_SAFE_REMEDIATION = split buckets + flat inventory + read-path survey + narrow fail-closed/tenant-scoped reads (no full redesign)
HERMES_TREE_REQUIRED_EVIDENCE      = bucket receipts + inventory + read survey + cross-tenant FS negatives + flat handling + C2B regression

AUDIT_LOGS_CURRENT_RISK            = MEDIUM (ungated hermes audits; tenant metadata possible; inventory missing; CC plane already B)
AUDIT_LOGS_REMEDIATION_REQUIRED    = YES
AUDIT_LOGS_MINIMUM_SAFE_REMEDIATION = split hermes vs CC ids + AUDIT.json inventory + host-ops/fail-closed policy + no CC conflation
AUDIT_LOGS_REQUIRED_EVIDENCE       = split receipts + inventory + CC ForTenant still PASS + hermes audit non-tenant-API negatives

MONITORING_HISTORY_STATUS          = PENDING
RECOVERY_ARTIFACTS_STATUS          = PENDING
TOOL_REGISTRIES_STATUS             = HOST_GLOBAL_BY_DESIGN_PENDING_ACCEPTANCE
TRANSPORT_METADATA_STATUS          = HOST_GLOBAL_BY_DESIGN_PENDING_ACCEPTANCE

REMEDIATION_TEST_PLAN              = T1–T7 (§4)
IMPLEMENTATION_AUTHORIZATION_REQUIRED = APPROVE_GAP_03_RESIDUAL_REMEDIATION_HERMES_TREE_AUDIT_LOGS
REMEDIATION_IMPLEMENTATION_STARTED = NO

RESIDUAL_ACCEPTANCE_EXECUTED       = NO
COMPOSITE_RESULT                   = BLOCKED_PENDING_HUMAN_RESIDUAL_DECISION
TENANT_ISOLATION_VERIFIED          = NO
ACCEPT_TENANT_ISOLATION_VERIFIED   = NOT_AUTHORIZED
BUSINESS_OPERATIONS_GATE           = CLOSED
LIVE_AUTHORITY_DECISION_D          = NOT_AUTHORIZED
MULTI_AGENT_SYSTEM_COMPLETION_STARTED = NO

DECISION_PACKET_STATUS             = READY_FOR_HUMAN_AUTHORIZATION
NEXT_ACTION                        = STOP. Await APPROVE_GAP_03_RESIDUAL_REMEDIATION_HERMES_TREE_AUDIT_LOGS (or DEFER/REJECT). Do NOT implement. Do NOT accept residuals. Do NOT start GAP-04.
```

STOP. Do **not** implement. Do **not** accept residuals. Do **not** start GAP-04.
