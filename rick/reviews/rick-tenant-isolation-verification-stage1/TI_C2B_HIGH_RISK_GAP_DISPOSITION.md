# TI-C2B High-Risk Gap Disposition

`HIGH_RISK_GAPS_INITIAL = 10`  
`HIGH_RISK_GAPS_REMAINING = 0`

| GAP_ID | COMPONENT | CURRENT_BEHAVIOR | TARGET_BEHAVIOR | FIX_IMPLEMENTED | TEST | RESULT |
|---|---|---|---|---|---|---|
| HRG-01 | cc_sessions | NEW session rows ignored tenant columns | sealed context OR LEGACY_UNBOUND on INSERT | `control-center/lib/auth.js` `issueSession` | 6 | PASS |
| HRG-02 | cc_tasks | createTask wrote unscoped rows | sealed context OR LEGACY_UNBOUND; no default-to-rick | `control-center/lib/tasks.js` | 6 | PASS |
| HRG-03 | cc_task_commands | commands unscoped; repair could drift | populate on create; preserve on advance | `control-center/lib/task-command.js` | 13 | PASS |
| HRG-04 | cc_approval_consumptions | flat consumption tokens | tenant-prefixed OR legacy-unbound:: tokens | `control-center/lib/approvals.js` | 22 | PASS |
| HRG-05 | hermes_workers_store | flat `.hermes/memory/workers/store.json` | `tenants/{id}/` or `legacy-unbound/` | `src/lib/rick-workers/persistence.ts` | 7 | PASS |
| HRG-06 | hermes_workers_events | flat events.jsonl | partitioned JSONL | `src/lib/rick-workers/events.ts` | 8 | PASS |
| HRG-07 | hermes_execution_store | flat execution/store.json | partitioned | `src/lib/rick-execution/persistence.ts` | 8 | PASS |
| HRG-08 | hermes_execution_events | flat execution/events.jsonl | partitioned | `src/lib/rick-execution/events.ts` | 8 | PASS |
| HRG-09 | hermes_software_factory_store | flat software-factory/store.json | partitioned | `src/lib/rick-software-factory/persistence.ts` | 8 | PASS |
| HRG-10 | ago_durable_ledger_live | raw claim keys | `tenant/{id}::` or `legacy-unbound::` | `src/lib/rick-approval-gate-ordering/durable-execution-ledger.ts` | 9 | PASS |

Also wired: audit_events + receipts (`control-center/lib/audit.js`).

Core adapters: `src/lib/rick-tenant-isolation-propagation/c2b-durable.ts`, `c2b-hermes-io.ts`, `durable-wall.ts` `authorizeDurableTenantPersist`, letter-lock `TI_C2B_DURABLE_PROPAGATION=APPROVED`.

Walls preserved: C3–C5 / E / F NOT_AUTHORIZED; BOG CLOSED; TENANT_ISOLATION_VERIFIED=NO; historical rebind forbidden.
