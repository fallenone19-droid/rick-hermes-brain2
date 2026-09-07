# RICK AUTONOMY ENFORCEMENT REPORT

**Status:** PASS — STOPPED  
**Stage:** Core Safety — Enforced Autonomy Gate in Agent Execution Path  
**Date:** 2026-09-07

---

## 1. Previous gap

```text
autonomyGate:
STILL OPEN
NON-BLOCKING
```

`autonomyGate` / `gateAction` existed as **opt-in tools** the model could call.  
`runAgent` → `executeRickTool` executed handlers with **no automatic policy check**.

Risk: LLM could propose `etsy_publish` / `ad_spend` / deploy and skip the gate.

---

## 2. Files changed

| Path | Role |
|------|------|
| `src/lib/rick-autonomy/consequence.ts` | Tool consequence registry + UNKNOWN fail-closed |
| `src/lib/rick-autonomy/action-approvals.ts` | Single-use, param-hash-bound approvals |
| `src/lib/rick-autonomy/decision-log.ts` | Durable `AutonomyDecisionRecord` store |
| `src/lib/rick-autonomy/enforcement.ts` | `evaluateToolPolicy` + `executeToolWithPolicy` |
| `src/lib/rick-autonomy/index.ts` | Re-exports |
| `src/lib/rick-core/tools.ts` | `executeRickTool` wraps policy; mock consequential tools; PACKAGE_ONLY vs live |
| `src/lib/agent.ts` | Unchanged call site — enforcement is inside `executeRickTool` |
| `scripts/rick-autonomy-enforcement-smoke.ts` | Smoke suite |
| `scripts/rick-autonomy-enforcement-audit.ts` | Capability audit |
| `package.json` | `smoke:autonomy-enforcement` / `audit:autonomy-enforcement` |

---

## 3. Old execution path

```text
LLM chooses tool
 ↓
runAgent → executeRickTool → handler switch
 ↓
tool executes
```

Optional: model may call `autonomy_gate` (skippable).

---

## 4. New execution path

```text
LLM proposes tool
 ↓
runAgent → executeRickTool
 ↓
executeToolWithPolicy  (canonical)
 ↓
classify consequence
 ↓
autonomy policy (level + class)
 ↓
ALLOW | DENY | APPROVAL_REQUIRED
 ↓
invoke handler only if allowed/approved
 ↓
post-condition verify hook
 ↓
AutonomyDecisionRecord
```

---

## 5. Canonical enforcement point

**`executeToolWithPolicy`** in `src/lib/rick-autonomy/enforcement.ts`.

Wired at **`executeRickTool`** so every agent tool call is gated.  
Ungated switch is `executeRickToolHandler` (tests / internal invoke only).

Wrapper tools that call consequential primitives must re-enter `executeToolWithPolicy` (see `safe_wrapper`).

---

## 6. Tool consequence model

```typescript
type ToolConsequence =
  | "READ_ONLY"
  | "LOCAL_REVERSIBLE_WRITE"
  | "LOCAL_DESTRUCTIVE"
  | "EXTERNAL_COMMUNICATION"
  | "PUBLISH"
  | "DEPLOY"
  | "FINANCIAL"
  | "ACCOUNT_CHANGE"
  | "CREDENTIAL_ACCESS"
  | "SYSTEM_META"
  | "UNKNOWN";
```

Semantics: `REAL` | `PACKAGE_ONLY` | `DRY_RUN` | `PLAN`.  
Registry preferred; name heuristics fallback; unclassified → **UNKNOWN** (not ALLOW).

---

## 7. Autonomy-level behavior

Reuses existing L0–L5 ladder. **Level not increased** by this stage.

| Class | L0 (Advisor) behavior |
|-------|------------------------|
| READ_ONLY / SYSTEM_META | ALLOW |
| LOCAL_REVERSIBLE_WRITE / PACKAGE_ONLY prepare | ALLOW (vault `approved` still in handlers) |
| Real PUBLISH / DEPLOY / FINANCIAL / EXTERNAL / DESTRUCTIVE / CREDENTIAL / UNKNOWN | **APPROVAL_REQUIRED** (even at L5 for these important kinds) |

Model request `autonomy_set level=5` without `approved=true` remains blocked by existing handler policy.

---

## 8. Approval architecture

- `grant_tool_approval` / `list_tool_approvals`
- Single-use, expiry-bounded
- Bound to `toolName` + `paramHash` (sanitized args)
- Secrets redacted from stored summaries

---

## 9. Parameter-binding behavior

Approval for `ad_spend { amount_usd: 10 }` does **not** authorize `amount_usd: 1000` or `send_email`.

---

## 10. Wrapper / tool-to-tool protections

`safe_wrapper` cannot call live `etsy_publish` outside the gate — re-enters `executeToolWithPolicy`.  
Alias `publish_listing` → same handler / same registry class as `etsy_publish`.

---

## 11. Execution verification

`PostConditionVerifier` hook on consequential execution.  
Failed verify → `EXECUTION_UNVERIFIED` (not “completed successfully”).  
PACKAGE_ONLY paths record `verificationStatus: PACKAGE_ONLY`.

---

## 12. Audit records

Durable store: `.hermes/memory/rick-autonomy-enforcement.json`  
Fields: decision, approvalId, executionAttempted, executionSucceeded, verificationStatus, sanitized parametersSummary.

Blocked actions: `executionAttempted: false`.

---

## 13. Secret safety

`api_key` / tokens / passwords stripped from approval + decision records (smoke-tested).

---

## 14. Opportunity regression

Research / `opp_*` prepare paths remain ALLOW as LOCAL_REVERSIBLE_WRITE.  
Hypothetical `ad_spend` still APPROVAL_REQUIRED. Planning ≠ spending.

---

## 15. Eyes regressions

Eyes Stages 1–13 + opportunity integration expected unchanged (research READ_ONLY / prepare).  
See audit companion for command results.

---

## 16. Limitations

- No real Etsy / YouTube / KDP / payments APIs
- Live publish/spend handlers are **mocks** after approval
- Existing Phase 13 `autonomy_gate` tool remains for advisory classification; **runtime enforcement is separate and mandatory**
- Internal Phase tools without registry entry may map via domain-prefix heuristic to LOCAL_REVERSIBLE_WRITE (novel names outside families → UNKNOWN)

---

## 17. Remaining consequential-action risks

- Future tools must register consequence metadata or fail closed as UNKNOWN
- Handler authors must not call consequential primitives without `executeToolWithPolicy`
- Vault writes still rely on handler-level `approved` flags in addition to the gate

---

## 18. Readiness for future platform integrations

**Gate is RESOLVED / BLOCKING for consequential classes.**  

Michael may review before adding:

- Etsy publishing / YouTube upload / KDP  
- Advertising spend / payments  
- Production deploy automation  
- Autonomous scheduling / consequential browser automation  

This stage **STOPS** — no platform APIs or autonomy level increases added.

---

## Verify

```bash
npm run smoke:autonomy-enforcement
npm run audit:autonomy-enforcement
```

## Definition of done

Impossible: LLM skips `autonomy_gate` and silently executes publish/spend.  
Runtime always classifies → policy → allow/deny/approve → then execute.
