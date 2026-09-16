# ROADMAP PROPOSAL — Live-Ops Prerequisites (REVISED — R3)

**Status:** REGISTRATION AUTHORIZED (REG-1) — stages registered PLANNED; implementation NOT authorized for sensitive stages
**Revision:** OPTION R3 — REVISE (Michael 2026-09-16)  
**Trigger:** Decision C = **KEEP_CLOSED**  
**Constraint:** `BUSINESS_OPERATIONS_GATE` stays **CLOSED**; Decision D stays **NOT_AUTHORIZED**  

```
ROADMAP_REVISION_STATUS = REGISTERED
REGISTRATION_STATUS = PASS
IMPLEMENTATION_STATUS = NOT_AUTHORIZED (sensitive); ordinary later within bounds only
DIRECTION_IN_PRINCIPLE = APPROVED
REGISTRATION = NOT_AUTHORIZED
IMPLEMENTATION = NOT_AUTHORIZED
```

Prerequisite direction is approved **in principle**. This packet removes ambiguous classifications. **Do not register or implement stages until Michael explicitly authorizes registration.**

---

## Non-negotiable state

```
BUSINESS_OPERATIONS_GATE = CLOSED
GATE_OPEN_DECISION_C = KEEP_CLOSED
LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
AUTHORITY_EXPANSION = NO
TENANT_ISOLATION_VERIFIED = NO
```

Do **not** open BOG. Do **not** grant live business authority. Do **not** perform real business operations. Do **not** enable spend/publish/deploy.

---

## STAGE_ORDER / DEPENDENCY_CHAIN

Keep this exact order (each depends on the prior stage PASS unless Michael revises):

```
580  rick-host-perimeter-attestation-stage1
  → 585  rick-worker-sandbox-isolation-stage1
    → 590  rick-cloud-local-secure-transport-stage1
      → 595  rick-monitoring-alerting-foundation-stage1
        → 600  rick-recovery-validation-stage1
          → 605  rick-tenant-isolation-verification-stage1
```

| Seq | Stage id | Classification |
|---|---|---|
| 580 | `rick-host-perimeter-attestation-stage1` | **SENSITIVE_HUMAN_REQUIRED** |
| 585 | `rick-worker-sandbox-isolation-stage1` | **SENSITIVE_HUMAN_REQUIRED** |
| 590 | `rick-cloud-local-secure-transport-stage1` | **SENSITIVE_HUMAN_REQUIRED** |
| 595 | `rick-monitoring-alerting-foundation-stage1` | **ORDINARY_DEVELOPMENT** |
| 600 | `rick-recovery-validation-stage1` | **ORDINARY_DEVELOPMENT** |
| 605 | `rick-tenant-isolation-verification-stage1` | **SENSITIVE_HUMAN_REQUIRED** |

---

## STAGE_CLASSIFICATIONS (exact)

### SENSITIVE_HUMAN_REQUIRED

| Stage | Why sensitive |
|---|---|
| `rick-host-perimeter-attestation-stage1` | Host perimeter / firewall attestation — security boundary |
| `rick-worker-sandbox-isolation-stage1` | Worker sandbox isolation — security/isolation boundary |
| `rick-cloud-local-secure-transport-stage1` | Cloud↔Local secure transport — security boundary |
| `rick-tenant-isolation-verification-stage1` | Tenant isolation verification — customer/tenant boundary |

**Registration does NOT authorize implementation** of sensitive stages.  
**Each sensitive stage must STOP for human review before implementation.**

### ORDINARY_DEVELOPMENT (bounded)

| Stage | Classification holds only under boundaries below |
|---|---|
| `rick-monitoring-alerting-foundation-stage1` | See MONITORING STAGE BOUNDARY |
| `rick-recovery-validation-stage1` | See RECOVERY STAGE BOUNDARY |

If a stage would exceed its ordinary boundary → **STOP / HUMAN_REQUIRED**. Do not widen ordinary scope to continue.

---

## ORDINARY_STAGE_BOUNDARIES

### MONITORING — `rick-monitoring-alerting-foundation-stage1`

May be **ORDINARY_DEVELOPMENT** only for:

- internal health/status collection  
- internal event recording  
- internal alerts/notifications using **already-authorized** channels  
- **no** customer-facing status publication  
- **no** production infrastructure mutation  
- **no** credential / security-policy mutation  

Anything consequential or externally operational remains **human-gated**.

### RECOVERY — `rick-recovery-validation-stage1`

May remain **ORDINARY_DEVELOPMENT** only if Stage 1 is strictly:

- fixture/sandbox based  
- non-destructive  
- restore into **isolated temporary** targets  
- **no** production overwrite  
- **no** destructive rollback  
- **no** deletion of live data  
- **no** infrastructure mutation  
- **no** external/customer data mutation  

If actual destructive/live restore behavior is needed:

```
STOP
HUMAN_REQUIRED
```

Do not widen the ordinary scope to continue.

---

## SENSITIVE_STAGE_BOUNDARIES

Applies to: host perimeter, worker sandbox, Cloud↔Local transport, tenant isolation.

| Rule | Requirement |
|---|---|
| Registration | Does **not** authorize implementation |
| Pre-implement | Human review required per stage |
| BOG | Remains CLOSED for all of these |
| Decision D | Remains NOT_AUTHORIZED |
| Authority | No standing authority expansion; no spend/publish/deploy enablement |
| Tenant claim | `TENANT_ISOLATION_VERIFIED` may become YES **only** after evidence from `rick-tenant-isolation-verification-stage1` passes separate human acceptance — not by registration alone |

---

## Shared batch rules (all six stages)

- Run while **BOG CLOSED**  
- Must **not** open BOG / grant Decision D / enable spend-publish-deploy  
- Must **not** mutate Charter L3/L4 or standing-authority semantics unless separately human-gated  
- Prefer fixtures / attestation / verification over live consequential mutation  

**Still blocked / out of batch:**

- OPEN `BUSINESS_OPERATIONS_GATE` (Decision C revisit only)  
- Decision D live business authority  
- Etsy / Meta live acceptance (DEFERRED)  
- Learning System Phase B (hardware gate)  
- Books Stage 8 (does not exist)  
- Production deploy enablement  

---

## Evidence gaps (unchanged; not invented authority)

| Gap | Current signal |
|---|---|
| Host/firewall/perimeter | `.hermes/memory/rick-firewall-enforcement.json` → `FIREWALL_NOT_ENFORCED` |
| Cloud perimeter | `.hermes/memory/rick-cloud-firewall-attestation.json` → EXTERNAL_OPS_VERIFICATION_REQUIRED |
| Tenant isolation | Identity Boundary Stage 1 foundation only; `TENANT_ISOLATION_VERIFIED=NO` |
| Cloud ↔ Local transport | Phase 12 schema hybrid; live secure transport not a verified live-ops gate |
| Recovery | Backup drill memory exists; stage not registered |
| Monitoring/alerting | No dedicated registered stage after Control Center Stage 3 |
| Worker sandbox isolation | Sandbox paths exist; isolation verification stage not registered |

---

## Michael registration decision (after this revision)

Direction is approved in principle. Classifications are now exact. Next human choice:

### OPTION REG-1 — AUTHORIZE REGISTRATION (revised packet as written)
Authorize a **registration-only** PR inserting all six stages with the classifications/boundaries above. No implementation in that PR.

### OPTION REG-2 — AUTHORIZE REDUCED SUBSET
Michael names which stage ids to register first (order preserved among chosen).

### OPTION REG-3 — REVISE AGAIN
Further edit names/order/boundaries; Rick revises packet; still no registration.

### OPTION REG-4 — DEFER REGISTRATION
Keep WAITING_HUMAN; no roadmap insert.

```
RECOMMENDED_REGISTRATION_DECISION = OPTION REG-1 — AUTHORIZE REGISTRATION
(as revised; registration-only; no implementation; BOG stays CLOSED)
```

---

## Return summary

```
ROADMAP_REVISION_STATUS = WAITING_HUMAN
STAGE_ORDER = 580→585→590→595→600→605
STAGE_CLASSIFICATIONS = as table above (exact)
ORDINARY_STAGE_BOUNDARIES = monitoring + recovery (strict)
SENSITIVE_STAGE_BOUNDARIES = registration ≠ implementation; human review before implement
DEPENDENCY_CHAIN = host → sandbox → transport → monitoring → recovery → tenant
BOG_STATE = CLOSED
DECISION_D_STATE = NOT_AUTHORIZED
AUTHORITY_EXPANSION = NO
RECOMMENDED_REGISTRATION_DECISION = REG-1 (registration-only)
```
