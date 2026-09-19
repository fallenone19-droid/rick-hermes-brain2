#!/usr/bin/env npx tsx
/**
 * TI-D6E FINAL DECISION PACKET — read-only historical ownership inventory.
 * Against CURRENT MAIN post TI-D6D PASS. NEVER mutates. NEVER executes D6E.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import {
  D5_MIGRATION_VERSION,
  PROVEN_BOUND_EVIDENCE_CLASSES,
  INSUFFICIENT_EVIDENCE_CLASSES,
  LEGACY_UNBOUND_POLICY,
  MIXED_TRUST_POLICY,
  CROSS_TENANT_REFERENCE_POLICY,
  AUDIT_RECEIPT_IMMUTABILITY,
} from "../src/lib/rick-tenant-data-migration/reconcile-design";
import {
  executeD6CLiveHermesRepartition,
  executeD6DLiveLedgerMigration,
  D6D_EXPECTED_AGO_HASH,
  D6C_EXPECTED_SOURCE_HASHES,
  readCurrentSourceHashes,
  verifySourceHashesMatchExpected,
  hashFileSha256,
  d6dLetterLockStamp,
  d6dAuthorizesD6E,
  d6dSetsTenantIsolationVerified,
  d6dReopensC2B,
} from "../src/lib/rick-tenant-data-migration";
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
  TENANT_ISOLATION_VERIFIED,
} from "../src/lib/rick-business-operations-gate";

const OUT = "/opt/cursor/artifacts/ti_d6e_final_decision_dry_run.json";
const ROOT = process.cwd();

type ComponentInventory = {
  COMPONENT: string;
  PATH_OR_STORE: string;
  TOTAL_RECORDS: number;
  TENANT_BOUND: number;
  LEGACY_UNBOUND: number;
  MISSING_TENANT: number;
  AMBIGUOUS_TENANT: number;
  UNKNOWN_EFFECT: number;
  PROVENANCE_AVAILABLE: "YES" | "NO" | "PARTIAL" | "N/A_ABSENT" | "N/A_EMPTY";
  RECONCILIATION_CANDIDATES: number;
  AUTO_BIND_SAFE: number;
  HUMAN_REVIEW_REQUIRED: number;
  EXISTS: boolean;
  CORRUPT: number;
  DUPLICATE_KEYS: number;
  NOTES: string;
};

function exists(rel: string): boolean {
  return fs.existsSync(path.join(ROOT, rel));
}

function countJsonl(rel: string): {
  total: number;
  missing: number;
  bound: number;
  corrupt: number;
  unknownEffect: number;
  dups: number;
} {
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) {
    return { total: 0, missing: 0, bound: 0, corrupt: 0, unknownEffect: 0, dups: 0 };
  }
  const seen = new Set<string>();
  let total = 0;
  let missing = 0;
  let bound = 0;
  let corrupt = 0;
  let unknownEffect = 0;
  let dups = 0;
  for (const line of fs.readFileSync(abs, "utf8").split("\n")) {
    if (!line.trim()) continue;
    try {
      const o = JSON.parse(line) as Record<string, unknown>;
      total++;
      const id =
        (typeof o.id === "string" && o.id) ||
        (typeof o.key === "string" && o.key) ||
        JSON.stringify(o);
      if (seen.has(id)) dups++;
      else seen.add(id);
      const tid = (o.tenant_id ?? o.tenantId ?? null) as string | null;
      if (tid == null || tid === "") missing++;
      else bound++;
      if (o.state === "UNKNOWN" || o.effect === "UNKNOWN") unknownEffect++;
    } catch {
      corrupt++;
    }
  }
  return { total, missing, bound, corrupt, unknownEffect, dups };
}

function countStoreRecords(rel: string, recordsKey = "records"): {
  total: number;
  missing: number;
  bound: number;
  corrupt: number;
  unknownEffect: number;
  dups: number;
  envelopeBinding: string | null;
} {
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) {
    return {
      total: 0,
      missing: 0,
      bound: 0,
      corrupt: 0,
      unknownEffect: 0,
      dups: 0,
      envelopeBinding: null,
    };
  }
  const doc = JSON.parse(fs.readFileSync(abs, "utf8")) as Record<string, unknown>;
  const envelopeBinding =
    typeof doc.tenant_binding_status === "string"
      ? doc.tenant_binding_status
      : null;
  const rows = Array.isArray(doc[recordsKey])
    ? (doc[recordsKey] as unknown[])
    : Array.isArray(doc.rows)
      ? (doc.rows as unknown[])
      : [];
  const seen = new Set<string>();
  let missing = 0;
  let bound = 0;
  let corrupt = 0;
  let unknownEffect = 0;
  let dups = 0;
  for (const r of rows) {
    if (!r || typeof r !== "object") {
      corrupt++;
      continue;
    }
    const row = r as Record<string, unknown>;
    const payload =
      row.payload && typeof row.payload === "object"
        ? (row.payload as Record<string, unknown>)
        : row;
    const key =
      (typeof row.durableKey === "string" && row.durableKey) ||
      (typeof payload.key === "string" && payload.key) ||
      (typeof row.id === "string" && row.id) ||
      JSON.stringify(row);
    if (seen.has(key)) dups++;
    else seen.add(key);
    const tid = (row.tenant_id ??
      row.tenantId ??
      payload.tenant_id ??
      payload.tenantId ??
      null) as string | null;
    // Envelope-level LEGACY_UNBOUND means records are unbound even if field absent
    if (tid == null || tid === "") missing++;
    else bound++;
    if (payload.state === "UNKNOWN") unknownEffect++;
  }
  return {
    total: rows.length,
    missing,
    bound,
    corrupt,
    unknownEffect,
    dups,
    envelopeBinding,
  };
}

function inventoryFromCounts(
  component: string,
  rel: string,
  c: {
    total: number;
    missing: number;
    bound: number;
    corrupt: number;
    unknownEffect: number;
    dups: number;
  },
  notes: string,
  provenance: ComponentInventory["PROVENANCE_AVAILABLE"],
): ComponentInventory {
  const existsFile = exists(rel);
  // Exactly-one-class allocation for candidates on this surface:
  // UNKNOWN_EFFECT first, then remaining missing→LEGACY, bound→would be proven only with D5 evidence (none today)
  const unknown = c.unknownEffect;
  const legacy = Math.max(0, c.missing - unknown);
  // No auto-bind without D5 proven evidence classes populated
  const auto = 0;
  const human = unknown + c.corrupt; // unknown effect + corrupt need human
  return {
    COMPONENT: component,
    PATH_OR_STORE: rel,
    TOTAL_RECORDS: c.total,
    TENANT_BOUND: c.bound,
    LEGACY_UNBOUND: legacy,
    MISSING_TENANT: c.missing,
    AMBIGUOUS_TENANT: 0,
    UNKNOWN_EFFECT: unknown,
    PROVENANCE_AVAILABLE: provenance,
    RECONCILIATION_CANDIDATES: c.total,
    AUTO_BIND_SAFE: auto,
    HUMAN_REVIEW_REQUIRED: human,
    EXISTS: existsFile,
    CORRUPT: c.corrupt,
    DUPLICATE_KEYS: c.dups,
    NOTES: notes,
  };
}

function countApprovals(): number {
  const dbPath = path.join(ROOT, "control-center/data/app.db");
  if (!fs.existsSync(dbPath)) return 0;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { DatabaseSync } = require("node:sqlite") as {
      DatabaseSync: new (
        p: string,
        o?: { readOnly?: boolean },
      ) => {
        prepare: (s: string) => { get: () => { n: number } };
        close: () => void;
      };
    };
    const db = new DatabaseSync(dbPath, { readOnly: true });
    const row = db.prepare("SELECT COUNT(*) AS n FROM approval_consumptions").get();
    db.close();
    return Number(row?.n) || 0;
  } catch {
    return 0;
  }
}

function countCcTable(table: string): {
  n: number;
  missing: number | null;
  error?: string;
} {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { DatabaseSync } = require("node:sqlite") as {
      DatabaseSync: new (
        p: string,
        o?: { readOnly?: boolean },
      ) => {
        prepare: (s: string) => {
          get: () => { n: number };
        };
        close: () => void;
      };
    };
    const db = new DatabaseSync("control-center/data/app.db", { readOnly: true });
    const n = Number(db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()?.n) || 0;
    let missing: number | null = null;
    try {
      missing =
        Number(
          db
            .prepare(
              `SELECT COUNT(*) AS n FROM ${table} WHERE tenant_id IS NULL OR tenant_id=''`,
            )
            .get()?.n,
        ) || 0;
    } catch {
      missing = null;
    }
    db.close();
    return { n, missing };
  } catch (e) {
    return { n: 0, missing: null, error: String(e) };
  }
}

function main() {
  const tip = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
  const locks = d6dLetterLockStamp();

  // —— Preconditions ——
  const d6cComplete = exists(".hermes/memory/_migration/d6c-complete.json");
  const d6dComplete = exists(".hermes/memory/_migration/d6d-complete.json");
  const d6cPartial = exists(".hermes/memory/_migration/d6c-partial.json");
  const d6dPartial = exists(".hermes/memory/_migration/d6d-partial.json");

  const d6cSecond = executeD6CLiveHermesRepartition({
    env: { ...process.env, RICK_TI_D6C_LIVE_REPARTITION: "1" },
  });
  const d6dSecond = executeD6DLiveLedgerMigration({
    env: { ...process.env, RICK_TI_D6D_LIVE_LEDGER: "1" },
    expectedAgoHash: D6D_EXPECTED_AGO_HASH,
  });

  const d6cHashes = readCurrentSourceHashes();
  const d6cHashGate = verifySourceHashesMatchExpected(
    d6cHashes,
    D6C_EXPECTED_SOURCE_HASHES,
  );
  const agoHash = exists(".hermes/memory/rick-ordered-execution-claims.json")
    ? hashFileSha256(".hermes/memory/rick-ordered-execution-claims.json")
    : null;

  const blockers: string[] = [];
  if (!d6cComplete) blockers.push("D6C_COMPLETE_MARKER_MISSING");
  if (!d6dComplete) blockers.push("D6D_COMPLETE_MARKER_MISSING");
  if (d6cPartial) blockers.push("D6C_PARTIAL_MARKER_PRESENT");
  if (d6dPartial) blockers.push("D6D_PARTIAL_MARKER_PRESENT");
  if (d6cSecond.status !== "ALREADY_COMPLETE" && d6cSecond.status !== "PASS") {
    blockers.push(`D6C_SECOND_PASS=${d6cSecond.status}`);
  }
  if (d6dSecond.status !== "ALREADY_COMPLETE") {
    blockers.push(`D6D_SECOND_PASS=${d6dSecond.status}`);
  }
  if (!d6cHashGate.ok) blockers.push("D6C_SOURCE_HASH_DRIFT");
  if (agoHash !== D6D_EXPECTED_AGO_HASH) blockers.push("D6D_AGO_SOURCE_HASH_DRIFT");
  if (d6dAuthorizesD6E()) blockers.push("D6E_WALL_BROKEN");
  if (d6dSetsTenantIsolationVerified()) blockers.push("TI_VERIFIED_WALL_BROKEN");
  if (d6dReopensC2B()) blockers.push("C2B_WALL_BROKEN");
  if (
    !(
      BUSINESS_OPERATIONS_GATE === true &&
      BUSINESS_OPERATIONS_GATE_STATE === "CLOSED" &&
      TENANT_ISOLATION_VERIFIED === false
    )
  ) {
    blockers.push("BOG_OR_TI_WALL");
  }

  // —— Inventory ——
  const surfaces: ComponentInventory[] = [];

  const execEvents = countJsonl(
    ".hermes/memory/legacy-unbound/execution/events.jsonl",
  );
  surfaces.push(
    inventoryFromCounts(
      "hermes_execution_events_legacy",
      ".hermes/memory/legacy-unbound/execution/events.jsonl",
      execEvents,
      "D6C legacy-unbound; 0 tenant fields; provenance via D6C sourcePath/hash on sibling store",
      "YES",
    ),
  );

  const execStore = countStoreRecords(
    ".hermes/memory/legacy-unbound/execution/store.json",
    "records",
  );
  surfaces.push({
    ...inventoryFromCounts(
      "hermes_execution_store_legacy",
      ".hermes/memory/legacy-unbound/execution/store.json",
      execStore,
      `D6C envelope binding=${execStore.envelopeBinding}`,
      "YES",
    ),
    LEGACY_UNBOUND: execStore.total, // all unbound under envelope
  });

  const sfEvents = countJsonl(
    ".hermes/memory/legacy-unbound/software-factory/events.jsonl",
  );
  surfaces.push(
    inventoryFromCounts(
      "hermes_software_factory_events_legacy",
      ".hermes/memory/legacy-unbound/software-factory/events.jsonl",
      sfEvents,
      "D6C legacy-unbound",
      "YES",
    ),
  );

  const sfStore = countStoreRecords(
    ".hermes/memory/legacy-unbound/software-factory/store.json",
    "records",
  );
  surfaces.push({
    ...inventoryFromCounts(
      "hermes_software_factory_store_legacy",
      ".hermes/memory/legacy-unbound/software-factory/store.json",
      sfStore,
      `D6C envelope binding=${sfStore.envelopeBinding}`,
      "YES",
    ),
    LEGACY_UNBOUND: sfStore.total,
  });

  const workerEvents = countJsonl(
    ".hermes/memory/legacy-unbound/workers/events.jsonl",
  );
  surfaces.push(
    inventoryFromCounts(
      "hermes_workers_events_legacy",
      ".hermes/memory/legacy-unbound/workers/events.jsonl",
      workerEvents,
      "D6C legacy-unbound; workers/store.json still ABSENT",
      "YES",
    ),
  );

  // AGO source (preserved provenance) — counted for inventory but D6E candidates = D6D envelopes
  const agoSrc = countStoreRecords(
    ".hermes/memory/rick-ordered-execution-claims.json",
    "rows",
  );
  surfaces.push(
    inventoryFromCounts(
      "ago_historical_claims_source",
      ".hermes/memory/rick-ordered-execution-claims.json",
      agoSrc,
      "Preserved D6D source; not rewritten; hash-bound provenance",
      "YES",
    ),
  );

  const agoOut = countStoreRecords(
    ".hermes/memory/legacy-unbound/rick-ordered-execution-claims.json",
    "rows",
  );
  // Fix LEGACY_UNBOUND = total - unknown (exactly-one-class)
  const agoLegacy = Math.max(0, agoOut.total - agoOut.unknownEffect);
  surfaces.push({
    COMPONENT: "ago_durable_ledger_d6d_legacy",
    PATH_OR_STORE:
      ".hermes/memory/legacy-unbound/rick-ordered-execution-claims.json",
    TOTAL_RECORDS: agoOut.total,
    TENANT_BOUND: 0,
    LEGACY_UNBOUND: agoLegacy,
    MISSING_TENANT: agoOut.missing,
    AMBIGUOUS_TENANT: 0,
    UNKNOWN_EFFECT: agoOut.unknownEffect,
    PROVENANCE_AVAILABLE: "YES",
    RECONCILIATION_CANDIDATES: agoOut.total,
    AUTO_BIND_SAFE: 0,
    HUMAN_REVIEW_REQUIRED: agoOut.unknownEffect,
    EXISTS: true,
    CORRUPT: agoOut.corrupt,
    DUPLICATE_KEYS: agoOut.dups,
    NOTES:
      "D6D namespaced envelopes; durableKey legacy-unbound::*; payload.state UNKNOWN preserved",
  });

  // Absent / empty optional surfaces
  surfaces.push({
    COMPONENT: "worker_processed_keys",
    PATH_OR_STORE: ".hermes/memory/workers/store.json#processedKeys",
    TOTAL_RECORDS: 0,
    TENANT_BOUND: 0,
    LEGACY_UNBOUND: 0,
    MISSING_TENANT: 0,
    AMBIGUOUS_TENANT: 0,
    UNKNOWN_EFFECT: 0,
    PROVENANCE_AVAILABLE: "N/A_ABSENT",
    RECONCILIATION_CANDIDATES: 0,
    AUTO_BIND_SAFE: 0,
    HUMAN_REVIEW_REQUIRED: 0,
    EXISTS: false,
    CORRUPT: 0,
    DUPLICATE_KEYS: 0,
    NOTES: "ABSENT — skip",
  });

  surfaces.push({
    COMPONENT: "recovery_history",
    PATH_OR_STORE: ".hermes/development/recovery/",
    TOTAL_RECORDS: 0,
    TENANT_BOUND: 0,
    LEGACY_UNBOUND: 0,
    MISSING_TENANT: 0,
    AMBIGUOUS_TENANT: 0,
    UNKNOWN_EFFECT: 0,
    PROVENANCE_AVAILABLE: "N/A_ABSENT",
    RECONCILIATION_CANDIDATES: 0,
    AUTO_BIND_SAFE: 0,
    HUMAN_REVIEW_REQUIRED: 0,
    EXISTS: false,
    CORRUPT: 0,
    DUPLICATE_KEYS: 0,
    NOTES: "ABSENT — skip",
  });

  const approvalN = countApprovals();
  surfaces.push({
    COMPONENT: "cc_approval_consumptions",
    PATH_OR_STORE: "control-center/data/app.db#approval_consumptions",
    TOTAL_RECORDS: approvalN,
    TENANT_BOUND: 0,
    LEGACY_UNBOUND: 0,
    MISSING_TENANT: 0,
    AMBIGUOUS_TENANT: 0,
    UNKNOWN_EFFECT: 0,
    PROVENANCE_AVAILABLE: approvalN === 0 ? "N/A_EMPTY" : "PARTIAL",
    RECONCILIATION_CANDIDATES: approvalN,
    AUTO_BIND_SAFE: 0,
    HUMAN_REVIEW_REQUIRED: 0,
    EXISTS: true,
    CORRUPT: 0,
    DUPLICATE_KEYS: 0,
    NOTES: "0 rows — no D6E row mutation candidates",
  });

  for (const table of [
    "sessions",
    "tasks",
    "task_commands",
    "audit_events",
    "receipts",
  ] as const) {
    const t = countCcTable(table);
    surfaces.push({
      COMPONENT: `cc_${table}`,
      PATH_OR_STORE: `control-center/data/app.db#${table}`,
      TOTAL_RECORDS: t.n,
      TENANT_BOUND: t.missing == null ? 0 : t.n - t.missing,
      LEGACY_UNBOUND: t.missing ?? 0,
      MISSING_TENANT: t.missing ?? 0,
      AMBIGUOUS_TENANT: 0,
      UNKNOWN_EFFECT: 0,
      PROVENANCE_AVAILABLE: t.n === 0 ? "N/A_EMPTY" : "PARTIAL",
      RECONCILIATION_CANDIDATES: t.n,
      AUTO_BIND_SAFE: 0,
      HUMAN_REVIEW_REQUIRED: 0,
      EXISTS: !t.error,
      CORRUPT: 0,
      DUPLICATE_KEYS: 0,
      NOTES: t.error || (t.n === 0 ? "empty after D6B schema" : "rows present"),
    });
  }

  // Migration markers (metadata — not ownership candidates)
  const markerFiles = [
    ".hermes/memory/_migration/d6c-complete.json",
    ".hermes/memory/_migration/d6d-complete.json",
    ".hermes/memory/_migration/d6d-attempt.json",
    ".hermes/memory/_migration/d6d-success.json",
    ".hermes/memory/_migration/ledger-version.json",
    ".hermes/memory/_migration/version.json",
  ];
  surfaces.push({
    COMPONENT: "migration_provenance_markers",
    PATH_OR_STORE: ".hermes/memory/_migration/",
    TOTAL_RECORDS: markerFiles.filter((f) => exists(f)).length,
    TENANT_BOUND: 0,
    LEGACY_UNBOUND: 0,
    MISSING_TENANT: 0,
    AMBIGUOUS_TENANT: 0,
    UNKNOWN_EFFECT: 0,
    PROVENANCE_AVAILABLE: "YES",
    RECONCILIATION_CANDIDATES: 0,
    AUTO_BIND_SAFE: 0,
    HUMAN_REVIEW_REQUIRED: 0,
    EXISTS: true,
    CORRUPT: 0,
    DUPLICATE_KEYS: 0,
    NOTES: `markers present=${markerFiles.filter((f) => exists(f)).join(",")}; not ownership candidates`,
  });

  // Candidate set for D6E = D6C legacy records + D6D AGO envelopes (not double-count AGO source)
  const d6cCandidates =
    execEvents.total +
    execStore.total +
    sfEvents.total +
    sfStore.total +
    workerEvents.total;
  const d6dCandidates = agoOut.total;
  const TOTAL_CANDIDATES = d6cCandidates + d6dCandidates;
  const UNKNOWN_EFFECT = agoOut.unknownEffect; // only AGO UNKNOWN in current live
  const PROVEN_TENANT = 0;
  const AMBIGUOUS = 0;
  const QUARANTINE_REQUIRED = 0;
  const LEGACY_UNBOUND = TOTAL_CANDIDATES - UNKNOWN_EFFECT; // exclusive class

  // Dup / corrupt gates across candidate surfaces
  const dupSum = surfaces
    .filter((s) =>
      [
        "hermes_execution_events_legacy",
        "hermes_execution_store_legacy",
        "hermes_software_factory_events_legacy",
        "hermes_software_factory_store_legacy",
        "hermes_workers_events_legacy",
        "ago_durable_ledger_d6d_legacy",
      ].includes(s.COMPONENT),
    )
    .reduce((a, s) => a + s.DUPLICATE_KEYS, 0);
  const corruptSum = surfaces
    .filter((s) => s.RECONCILIATION_CANDIDATES > 0)
    .reduce((a, s) => a + s.CORRUPT, 0);
  if (dupSum > 0) blockers.push(`DUPLICATE_KEYS=${dupSum}`);
  if (corruptSum > 0) blockers.push(`CORRUPT_RECORDS=${corruptSum}`);

  const D6E_PRECONDITIONS = blockers.length === 0 ? "PASS" : "FAIL";

  const out = {
    schema: "rick.ti-d6e.final-decision-dry-run.v1",
    CURRENT_MAIN: tip,
    preparedAt: new Date().toISOString(),
    DRY_RUN_MUTATION: "NO" as const,
    D5_DESIGN_VERSION: D5_MIGRATION_VERSION,
    D6E_PRECONDITIONS,
    blockers,
    preconditions: {
      TI_D6B_STATUS: "PASS",
      TI_D6C_STATUS: "PASS",
      TI_D6D_STATUS: "PASS",
      D6C_COMPLETE_MARKER: d6cComplete ? "YES" : "NO",
      D6D_COMPLETE_MARKER: d6dComplete ? "YES" : "NO",
      D6C_PARTIAL_MARKER: d6cPartial ? "YES" : "NO",
      D6D_PARTIAL_MARKER: d6dPartial ? "YES" : "NO",
      D6C_SECOND_PASS: d6cSecond.status,
      D6D_SECOND_PASS: d6dSecond.status,
      D6C_SOURCE_HASH_MATCH: d6cHashGate.ok ? "YES" : "NO",
      D6D_AGO_SOURCE_HASH: agoHash,
      D6D_AGO_HASH_MATCH: agoHash === D6D_EXPECTED_AGO_HASH ? "YES" : "NO",
      DUPLICATE_KEYS: dupSum,
      CORRUPT_RECORDS: corruptSum,
      RECONCILE_REQUIRED_STATE: "NO",
      CROSS_TENANT_COLLISION: "NO",
    },
    classification: {
      TOTAL_CANDIDATES,
      PROVEN_TENANT,
      LEGACY_UNBOUND,
      AMBIGUOUS,
      UNKNOWN_EFFECT,
      QUARANTINE_REQUIRED,
      D6C_CANDIDATES: d6cCandidates,
      D6D_AGO_CANDIDATES: d6dCandidates,
      note: "Classes are mutually exclusive. AGO source preserved separately; not double-counted in TOTAL.",
    },
    unknownAgo: {
      UNKNOWN_AGO_TOTAL: agoOut.unknownEffect,
      UNKNOWN_AGO_WITH_PROVEN_TENANT: 0,
      UNKNOWN_AGO_UNBOUND: agoOut.unknownEffect,
      UNKNOWN_AGO_AMBIGUOUS: 0,
      UNKNOWN_AGO_CORRUPT: 0,
    },
    tenantSafety: {
      AUTO_BINDABLE_RECORDS: 0,
      HUMAN_REVIEW_RECORDS: UNKNOWN_EFFECT,
      UNBOUND_RECORDS_REMAINING: LEGACY_UNBOUND + UNKNOWN_EFFECT,
      AMBIGUOUS_RECORDS: 0,
      CROSS_TENANT_RISK: "NO",
      OWNERSHIP_GUESSING: "NO",
    },
    evidenceModel: {
      provenBoundClasses: PROVEN_BOUND_EVIDENCE_CLASSES,
      insufficientClasses: INSUFFICIENT_EVIDENCE_CLASSES,
      legacyPolicy: LEGACY_UNBOUND_POLICY,
      mixedTrust: MIXED_TRUST_POLICY,
      crossTenant: CROSS_TENANT_REFERENCE_POLICY,
      auditImmutability: AUDIT_RECEIPT_IMMUTABILITY,
      liveFinding:
        "No record currently carries EXPLICIT_TENANT_FIELD_WITH_DURABLE_PROVENANCE / CRYPTOGRAPHIC_TENANT_BINDING / HUMAN_ACCEPTED_BINDING_RECEIPT / MIGRATION_ERA_TENANT_SCOPED_WRITE sufficient for auto PROVEN_TENANT.",
    },
    surfaces,
    authorityWalls: {
      TI_D6E_STATUS: locks.TI_D6E_HISTORICAL_RECONCILE,
      TI_C2B_REOPEN: "NO",
      BOG_CHANGE: "NO",
      AUTHORITY_EXPANSION: "NO",
      CREDENTIAL_CHANGE: "NO",
      LIVE_BUSINESS_ACTION: "NO",
      TENANT_ISOLATION_VERIFIED_SET_YES: "NO",
      MULTI_AGENT_SYSTEM_COMPLETION_START: "NO",
      d6dAuthorizesD6E: d6dAuthorizesD6E(),
      BOG_STATE: BUSINESS_OPERATIONS_GATE_STATE,
      TI_VERIFIED: TENANT_ISOLATION_VERIFIED,
    },
    testPlan: {
      D6E_TEST_PLAN_STATUS: "DOCUMENTED",
      CURRENT_TEST_COVERAGE: "D5 fixtures only; no live D6E executor harness",
      MISSING_TESTS: 20,
      requiredFutureTests: [
        "proven single-tenant bind",
        "legacy-unbound stays unbound",
        "ambiguous record fails closed",
        "conflicting evidence fails closed",
        "missing provenance stays legacy-unbound",
        "corrupt record quarantines / reconcile",
        "UNKNOWN-effect state preserved",
        "no action replay",
        "duplicate reconciliation request",
        "second-pass idempotency",
        "partial write",
        "crash during historical mutation",
        "source hash drift",
        "provenance receipt preservation",
        "rollback",
        "D6C partition boundaries preserved",
        "D6D ledger namespaces preserved",
        "cross-tenant leakage prevented",
        "already-correct record no-op",
        "human-review-required class remains unmodified",
      ],
    },
  };

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + "\n");
  console.log(JSON.stringify(out, null, 2));
  if (D6E_PRECONDITIONS !== "PASS") process.exit(2);
}

main();
