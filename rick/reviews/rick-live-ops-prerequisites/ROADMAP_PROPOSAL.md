# ROADMAP PROPOSAL — Live-Ops Prerequisites (BOG remains CLOSED)

**Status:** PROPOSED — awaiting Michael decision  
**Prepared:** 2026-09-16  
**Trigger:** Decision C = **KEEP_CLOSED**  
**Constraint:** `BUSINESS_OPERATIONS_GATE` stays **CLOSED**; Decision D stays **NOT_AUTHORIZED**  

---

## Why this packet exists

Canonical roadmap after `rick-business-operations-gate-stage1` has **no registered non-deferred successor**. Remaining entries are DEFERRED (`etsy-stage2-2`, `meta-live-acceptance`, `learning-system-phase-b`).

Keeping BOG CLOSED must **not** freeze all development. Next work should be **prerequisite / Class A infrastructure** that improves fail-closed readiness for eventual live operations — without opening the gate or inventing live business authority.

This packet proposes registration candidates only. **Do not implement until Michael approves registration.**

---

## Current durable facts

```
DECISION_C = KEEP_CLOSED
BUSINESS_OPERATIONS_GATE = CLOSED
LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
AUTHORITY_EXPANSION = NO
TENANT_ISOLATION_VERIFIED = NO
infrastructureMoneyGateCleared = false
FIREWALL_NOT_ENFORCED (host) / cloud SG = EXTERNAL_OPS_VERIFICATION_REQUIRED
```

Inspected gaps (evidence, not invented authority):

| Gap | Current signal |
|---|---|
| Host/firewall/perimeter | `.hermes/memory/rick-firewall-enforcement.json` → `FIREWALL_NOT_ENFORCED` |
| Cloud perimeter | `.hermes/memory/rick-cloud-firewall-attestation.json` → EXTERNAL_OPS_VERIFICATION_REQUIRED |
| Tenant isolation | Identity Boundary Stage 1 = foundation only; `TENANT_ISOLATION_VERIFIED=NO` |
| Cloud ↔ Local transport | Phase 12 hybrid PASS for schema; live secure transport / daemon not a verified live-ops gate |
| Recovery | Backup drill memory exists; recovery **validation stage** not registered |
| Monitoring/alerting | No dedicated registered stage after Control Center Stage 3 |
| Worker sandbox isolation | Sandbox work paths exist; isolation **verification stage** not registered |

---

## Proposed batch (registration order)

All proposed stages:

- must run while **BOG CLOSED**
- must **not** open BOG / grant Decision D / enable spend-publish-deploy
- must **not** mutate Charter L3/L4 or standing-authority semantics unless separately human-gated
- prefer **fixtures / attestation / verification** over live consequential mutation

| Seq (proposed) | Stage id | Intent | Suggested classification |
|---|---|---|---|
| 580 | `rick-host-perimeter-attestation-stage1` | Host firewall / perimeter attestation + fail-closed report; no public expose | SENSITIVE_HUMAN_REQUIRED (EXTERNAL_OPS / Charter L3-adjacent) |
| 585 | `rick-worker-sandbox-isolation-stage1` | Prove worker sandbox isolation boundaries with fixtures | SENSITIVE_HUMAN_REQUIRED or ordinary-with-humanGate if scope is fixture-only |
| 590 | `rick-cloud-local-secure-transport-stage1` | Secure Cloud↔Local transport contract + verification (no always-on daemon without approval) | SENSITIVE_HUMAN_REQUIRED |
| 595 | `rick-monitoring-alerting-foundation-stage1` | Internal monitoring/alerting foundation for Rick ops (no external customer pages) | Likely ordinary if bounded + no authority expansion |
| 600 | `rick-recovery-validation-stage1` | Backup/restore drill validation; no false rollback claims | Ordinary or humanGate if destructive paths touched |
| 605 | `rick-tenant-isolation-verification-stage1` | Prove tenant isolation properties; may raise `TENANT_ISOLATION_VERIFIED` only if evidence passes | SENSITIVE_HUMAN_REQUIRED |

**Explicitly out of batch / still blocked:**

- OPEN `BUSINESS_OPERATIONS_GATE` (Decision C revisit only)
- Decision D live business authority
- Etsy / Meta live acceptance (remain DEFERRED)
- Learning System Phase B (hardware gate)
- Books Stage 8 (does not exist)
- Production deploy enablement

---

## Recommended first registration (if Michael wants one step)

**Preferred first:** `rick-host-perimeter-attestation-stage1` **or** `rick-worker-sandbox-isolation-stage1` (fixture-first), whichever Michael prefers.

Rationale: perimeter + sandbox reduce blast radius before any future gate-open discussion; neither requires Decision C OPEN.

---

## Michael options

### OPTION R1 — APPROVE proposed batch registration (as written)
Authorize a **registration-only** PR that inserts the proposed stages into `RICK_BUILD_ROADMAP.json` + stage specs. No implementation in that PR unless separately scoped.

### OPTION R2 — APPROVE a reduced subset
Michael names which stage ids to register first.

### OPTION R3 — REVISE
Michael edits names/order/classification; Rick revises packet.

### OPTION R4 — DEFER roadmap insert
Keep controller WAITING_HUMAN / ROADMAP_EXHAUSTED; only Class B prep / already-authorized ordinary maintenance continues.

---

## Non-negotiables

```
BUSINESS_OPERATIONS_GATE = CLOSED
GATE_OPEN_DECISION_C = KEEP_CLOSED (until new C review)
LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
AUTHORITY_EXPANSION = NO
REAL_BUSINESS_ACTIONS_EXECUTED = NO
```

Do **not** reinterpret KEEP_CLOSED as rejection of future business operations. Revisit C only via a new human review after prerequisites mature.
