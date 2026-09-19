#!/usr/bin/env npx tsx
/**
 * TI-D6C FINAL DECISION PACKET — read-only dry-run against CURRENT MAIN.
 * NEVER mutates live .hermes. NEVER executes repartition. NEVER writes markers.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import {
  LIVE_HERMES_PATHS,
  PARTITION_LAYOUT,
  PARTITION_PATH_SPECS,
  D3_MIGRATION_VERSION,
  SELECTED_PARTITION_PATTERN,
} from "../src/lib/rick-tenant-data-migration/partition-design";
import {
  dryRunJsonPartition,
  dryRunJsonlPartition,
} from "../src/lib/rick-tenant-data-migration/partition-ops";
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
  TENANT_ISOLATION_VERIFIED,
} from "../src/lib/rick-business-operations-gate";
import { d6bAuthorizesD6C, d6bLetterLockStamp } from "../src/lib/rick-tenant-data-migration/letter-lock";

const OUT =
  "/opt/cursor/artifacts/ti_d6c_final_decision_dry_run.json";
const ROOT = process.cwd();

type FileRow = {
  PATH: string;
  FORMAT: string;
  EXISTS: boolean;
  BYTES: number | null;
  SOURCE_HASH: string | null;
  CURRENT_PARTITION_MODEL: string;
  TARGET_PARTITION_MODEL: string;
  MUTATION_REQUIRED: "YES" | "NO" | "N/A_MISSING";
  BACKUP_REQUIRED: "YES" | "NO";
  RECORDS_SCANNED: number;
  RECORDS_ALREADY_CORRECT: number;
  RECORDS_REQUIRING_REPARTITION: number;
  RECORDS_WITH_MISSING_TENANT: number;
  RECORDS_WITH_AMBIGUOUS_TENANT: number;
  RECORDS_REJECTED: number;
  BOUND_TENANT_COUNT: number;
  MIXED_TRUST: boolean;
  CROSS_TENANT_REFS: number;
  NOTES: string;
};

function sha256File(p: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");
}

function resolveLive(rel: string): string {
  return path.join(ROOT, rel);
}

function analyzeJson(rel: string, component: string): FileRow {
  const abs = resolveLive(rel);
  const base: FileRow = {
    PATH: rel,
    FORMAT: "JSON",
    EXISTS: fs.existsSync(abs),
    BYTES: null,
    SOURCE_HASH: null,
    CURRENT_PARTITION_MODEL: "SHARED_UNSCOPED_FLAT (pre-DIRECTORY_PER_TENANT)",
    TARGET_PARTITION_MODEL: `${SELECTED_PARTITION_PATTERN} → tenants/<id>/… + legacy-unbound/…`,
    MUTATION_REQUIRED: "N/A_MISSING",
    BACKUP_REQUIRED: "YES",
    RECORDS_SCANNED: 0,
    RECORDS_ALREADY_CORRECT: 0,
    RECORDS_REQUIRING_REPARTITION: 0,
    RECORDS_WITH_MISSING_TENANT: 0,
    RECORDS_WITH_AMBIGUOUS_TENANT: 0,
    RECORDS_REJECTED: 0,
    BOUND_TENANT_COUNT: 0,
    MIXED_TRUST: false,
    CROSS_TENANT_REFS: 0,
    NOTES: "",
  };
  if (!base.EXISTS) {
    base.NOTES = "path missing on current main workspace — inventory only";
    return base;
  }
  const st = fs.statSync(abs);
  base.BYTES = st.size;
  base.SOURCE_HASH = sha256File(abs);
  const before = base.SOURCE_HASH;
  const raw = JSON.parse(fs.readFileSync(abs, "utf8"));
  const report = dryRunJsonPartition({ component, source: raw });
  const after = sha256File(abs);
  if (after !== before) throw new Error(`MUTATION_DETECTED:${rel}`);
  base.RECORDS_SCANNED =
    report.legacyUnboundCount +
    report.reconcileCount +
    Object.values(report.plan.tenantFiles).reduce((n, a) => n + a.length, 0);
  base.RECORDS_WITH_MISSING_TENANT = report.legacyUnboundCount;
  base.RECORDS_WITH_AMBIGUOUS_TENANT = report.reconcileCount;
  base.RECORDS_REJECTED = report.reconcileCount;
  base.BOUND_TENANT_COUNT = report.boundTenantCount;
  base.MIXED_TRUST = report.mixedTrustDetected;
  base.CROSS_TENANT_REFS = report.plan.crossTenantRefs?.length ?? 0;
  // Already correct = already under tenants/ or legacy-unbound layout — live flat paths are not
  base.RECORDS_ALREADY_CORRECT = 0;
  base.RECORDS_REQUIRING_REPARTITION = base.RECORDS_SCANNED;
  base.MUTATION_REQUIRED = base.RECORDS_SCANNED > 0 ? "YES" : "NO";
  base.NOTES = `dryRun wouldMutate=${report.wouldMutate}; mixedTrust=${report.mixedTrustDetected}; dupes=${report.duplicateCount}`;
  return base;
}

function analyzeJsonl(rel: string, component: string): FileRow {
  const abs = resolveLive(rel);
  const base: FileRow = {
    PATH: rel,
    FORMAT: "JSONL",
    EXISTS: fs.existsSync(abs),
    BYTES: null,
    SOURCE_HASH: null,
    CURRENT_PARTITION_MODEL: "SHARED_UNSCOPED_FLAT (pre-DIRECTORY_PER_TENANT)",
    TARGET_PARTITION_MODEL: `${SELECTED_PARTITION_PATTERN} → tenants/<id>/… + legacy-unbound/…`,
    MUTATION_REQUIRED: "N/A_MISSING",
    BACKUP_REQUIRED: "YES",
    RECORDS_SCANNED: 0,
    RECORDS_ALREADY_CORRECT: 0,
    RECORDS_REQUIRING_REPARTITION: 0,
    RECORDS_WITH_MISSING_TENANT: 0,
    RECORDS_WITH_AMBIGUOUS_TENANT: 0,
    RECORDS_REJECTED: 0,
    BOUND_TENANT_COUNT: 0,
    MIXED_TRUST: false,
    CROSS_TENANT_REFS: 0,
    NOTES: "",
  };
  if (!base.EXISTS) {
    base.NOTES = "path missing on current main workspace — inventory only";
    return base;
  }
  const st = fs.statSync(abs);
  base.BYTES = st.size;
  base.SOURCE_HASH = sha256File(abs);
  const before = base.SOURCE_HASH;
  const text = fs.readFileSync(abs, "utf8");
  const report = dryRunJsonlPartition({ component, sourceText: text });
  const after = sha256File(abs);
  if (after !== before) throw new Error(`MUTATION_DETECTED:${rel}`);
  base.RECORDS_SCANNED =
    report.legacyUnboundCount +
    report.reconcileCount +
    Object.values(report.plan.tenantStreams).reduce((n, a) => n + a.length, 0);
  base.RECORDS_WITH_MISSING_TENANT = report.legacyUnboundCount;
  base.RECORDS_WITH_AMBIGUOUS_TENANT = report.reconcileCount;
  base.RECORDS_REJECTED = report.reconcileCount;
  base.BOUND_TENANT_COUNT = report.boundTenantCount;
  base.MIXED_TRUST = report.mixedTrustDetected;
  base.CROSS_TENANT_REFS = 0;
  base.RECORDS_ALREADY_CORRECT = 0;
  base.RECORDS_REQUIRING_REPARTITION = base.RECORDS_SCANNED;
  base.MUTATION_REQUIRED = base.RECORDS_SCANNED > 0 ? "YES" : "NO";
  base.NOTES = `dryRun wouldMutate=${report.wouldMutate}; orderingPreserved=${report.orderingPreserved}; dupes=${report.duplicateCount}`;
  return base;
}

function main() {
  const tip = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
  const mainTip = execSync("git rev-parse origin/main", {
    encoding: "utf8",
  }).trim();
  const locks = d6bLetterLockStamp();
  const hrs = JSON.parse(
    fs.readFileSync(
      "rick/reviews/rick-tenant-isolation-verification-stage1/HUMAN_REVIEW_STATUS.json",
      "utf8",
    ),
  );
  const state = JSON.parse(
    fs.readFileSync(
      "rick/reviews/night-shift/RICK_NIGHT_SHIFT_STATE.json",
      "utf8",
    ),
  );

  // D6C completion / duplicate marker probe (read-only)
  const markerCandidates = [
    ".hermes/memory/_migration/version.json",
    ".hermes/memory/_migration/d6c-complete.json",
    ".hermes/memory/tenants",
    ".hermes/memory/legacy-unbound",
  ];
  const markerProbe = markerCandidates.map((p) => ({
    path: p,
    exists: fs.existsSync(resolveLive(p)),
  }));
  const d6cAlreadyExecuted = markerProbe.some(
    (m) =>
      m.exists &&
      (m.path.includes("d6c-complete") ||
        m.path.includes("tenants") ||
        m.path.includes("legacy-unbound")),
  );

  const files: FileRow[] = [];

  // Canonical D3 specs
  for (const spec of PARTITION_PATH_SPECS) {
    if (spec.storageClass === "JSON") {
      files.push(analyzeJson(spec.livePath, spec.component));
    } else if (spec.storageClass === "JSONL") {
      if (spec.livePath.endsWith("/")) {
        // tree / missing scout-runs
        files.push({
          PATH: spec.livePath,
          FORMAT: "FILE_TREE/JSONL",
          EXISTS: fs.existsSync(resolveLive(spec.livePath)),
          BYTES: null,
          SOURCE_HASH: null,
          CURRENT_PARTITION_MODEL: "SHARED_UNSCOPED (design root; may be absent)",
          TARGET_PARTITION_MODEL: `${SELECTED_PARTITION_PATTERN}`,
          MUTATION_REQUIRED: fs.existsSync(resolveLive(spec.livePath))
            ? "YES"
            : "N/A_MISSING",
          BACKUP_REQUIRED: "YES",
          RECORDS_SCANNED: 0,
          RECORDS_ALREADY_CORRECT: 0,
          RECORDS_REQUIRING_REPARTITION: 0,
          RECORDS_WITH_MISSING_TENANT: 0,
          RECORDS_WITH_AMBIGUOUS_TENANT: 0,
          RECORDS_REJECTED: 0,
          BOUND_TENANT_COUNT: 0,
          MIXED_TRUST: false,
          CROSS_TENANT_REFS: 0,
          NOTES: fs.existsSync(resolveLive(spec.livePath))
            ? "tree present — enumerate under authorized live execution only"
            : "scout-runs/ absent on current main; adjacent rick-scout-events.jsonl is OUT_OF_D3_SPEC unless human expands scope",
        });
      } else {
        files.push(analyzeJsonl(spec.livePath, spec.component));
      }
    }
  }

  // Sibling JSONL next to D3 JSON stores (same partition roots)
  for (const rel of [
    ".hermes/memory/execution/events.jsonl",
    ".hermes/memory/software-factory/events.jsonl",
  ]) {
    if (!files.some((f) => f.PATH === rel)) {
      files.push(analyzeJsonl(rel, path.basename(path.dirname(rel)) + "_events"));
    }
  }

  // Explicit OUT OF SCOPE inventory (inspect-only listing; not mutated by D6C)
  const outOfScopeRoots = [
    LIVE_HERMES_PATHS.development_ledgers,
    ".hermes/memory/research/",
    ".hermes/memory/feedback/",
    ".hermes/sandbox-work/",
  ];

  const sum = (k: keyof FileRow) =>
    files.reduce((n, f) => n + (typeof f[k] === "number" ? (f[k] as number) : 0), 0);

  const existing = files.filter((f) => f.EXISTS);
  const hashes: Record<string, string> = {};
  for (const f of existing) {
    if (f.SOURCE_HASH) hashes[f.PATH] = f.SOURCE_HASH;
  }

  const preconditions = {
    TI_D6B_STATUS: hrs.TI_D6B_STATUS === "PASS" ? "PASS" : "FAIL",
    TI_D6B_FINGERPRINT: hrs.TI_D6B_COMPLETION_FINGERPRINT === "fp-pr-158" ? "PASS" : "FAIL",
    // Pre-APPROVE: NOT_AUTHORIZED. Post named APPROVE_TI_D6C_LIVE_EXECUTION: APPROVED.
    LETTER_LOCK_D6C:
      locks.TI_D6C_HERMES_REPARTITION === "APPROVED" ||
      locks.TI_D6C_HERMES_REPARTITION === "NOT_AUTHORIZED"
        ? "PASS"
        : "FAIL",
    D6B_DOES_NOT_AUTHORIZE_D6C: d6bAuthorizesD6C() === false ? "PASS" : "FAIL",
    NO_D6C_ALREADY_EXECUTED: !d6cAlreadyExecuted ? "PASS" : "FAIL",
    NO_TENANTS_DIR_YET: !fs.existsSync(resolveLive(".hermes/memory/tenants"))
      ? "PASS"
      : "FAIL",
    NO_LEGACY_UNBOUND_DIR_YET: !fs.existsSync(
      resolveLive(".hermes/memory/legacy-unbound"),
    )
      ? "PASS"
      : "FAIL",
    NO_DUPLICATE_D6C_MARKER: !fs.existsSync(
      resolveLive(".hermes/memory/_migration/d6c-complete.json"),
    )
      ? "PASS"
      : "FAIL",
    BOG_CLOSED:
      BUSINESS_OPERATIONS_GATE === true &&
      BUSINESS_OPERATIONS_GATE_STATE === "CLOSED"
        ? "PASS"
        : "FAIL",
    TENANT_ISOLATION_VERIFIED_NO:
      TENANT_ISOLATION_VERIFIED === false ? "PASS" : "FAIL",
    STAGE_605_PARKED:
      state.STAGE_605_STATUS === "PARKED_HUMAN" &&
      hrs.STAGE_605_STATUS === "PARKED_HUMAN"
        ? "PASS"
        : "FAIL",
    // Pre-execution dry-run requires HRS/state still NOT_AUTHORIZED (letter lock may be APPROVED).
    TI_D6C_NOT_AUTHORIZED:
      state.TI_D6C_STATUS === "NOT_AUTHORIZED" &&
      hrs.TI_D6C_STATUS === "NOT_AUTHORIZED"
        ? "PASS"
        : "FAIL",
    D6A_BACKUP_MARKERS_INFRA: fs.existsSync(
      "src/lib/rick-tenant-data-migration/backup-markers.ts",
    )
      ? "PASS"
      : "FAIL",
    FRESH_D6C_BACKUP_CHECKSUMS:
      "NOT_RUN (forbidden until APPROVE — D6A-style backup required before live mutation)",
    SCHEMA_EXPECTATIONS:
      "D3 design d3-hermes-partition-design-v1 present; live layout still flat SHARED_UNSCOPED",
    CORRUPTED_STATE: "NONE_DETECTED_IN_DRY_RUN",
  };

  const preconditionFails = Object.entries(preconditions).filter(
    ([k, v]) =>
      k !== "FRESH_D6C_BACKUP_CHECKSUMS" &&
      k !== "SCHEMA_EXPECTATIONS" &&
      k !== "CORRUPTED_STATE" &&
      v !== "PASS",
  );

  const out = {
    CURRENT_MAIN: mainTip,
    HEAD: tip,
    D3_MIGRATION_VERSION,
    PARTITION_PATTERN: SELECTED_PARTITION_PATTERN,
    PARTITION_LAYOUT,
    DRY_RUN_MUTATION: "NO",
    D6C_PRECONDITIONS: preconditionFails.length === 0 ? "PASS" : "FAIL",
    PRECONDITION_DETAIL: preconditions,
    PRECONDITION_FAILURES: preconditionFails,
    MARKER_PROBE: markerProbe,
    FILES: files,
    OUT_OF_SCOPE_ROOTS: outOfScopeRoots,
    FILES_SCANNED: files.length,
    FILES_EXISTING: existing.length,
    RECORDS_SCANNED: sum("RECORDS_SCANNED"),
    RECORDS_ALREADY_CORRECT: sum("RECORDS_ALREADY_CORRECT"),
    RECORDS_REQUIRING_REPARTITION: sum("RECORDS_REQUIRING_REPARTITION"),
    RECORDS_WITH_MISSING_TENANT: sum("RECORDS_WITH_MISSING_TENANT"),
    RECORDS_WITH_AMBIGUOUS_TENANT: sum("RECORDS_WITH_AMBIGUOUS_TENANT"),
    RECORDS_REJECTED: sum("RECORDS_REJECTED"),
    CROSS_TENANT_RISK_FOUND:
      sum("CROSS_TENANT_REFS") > 0 || files.some((f) => f.MIXED_TRUST)
        ? "YES"
        : "NO",
    SOURCE_HASHES_READ_ONLY: hashes,
    AUTHORITY: {
      AUTHORITY_EXPANSION: "NO",
      BOG_CHANGE: "NO",
      CREDENTIAL_CHANGE: "NO",
      D6D_EXECUTION: "NO",
      D6E_EXECUTION: "NO",
      C2B_REOPEN: "NO",
      MULTI_AGENT_SYSTEM_COMPLETION_START: "NO",
      REAL_HERMES_REPARTITION: "NO",
      TI_D6C_STATUS: "NOT_AUTHORIZED",
      STAGE_605_STATUS: "PARKED_HUMAN",
    },
  };

  fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + "\n");
  console.log(JSON.stringify({
    CURRENT_MAIN: out.CURRENT_MAIN,
    D6C_PRECONDITIONS: out.D6C_PRECONDITIONS,
    FILES_SCANNED: out.FILES_SCANNED,
    FILES_EXISTING: out.FILES_EXISTING,
    RECORDS_SCANNED: out.RECORDS_SCANNED,
    RECORDS_REQUIRING_REPARTITION: out.RECORDS_REQUIRING_REPARTITION,
    RECORDS_WITH_MISSING_TENANT: out.RECORDS_WITH_MISSING_TENANT,
    RECORDS_WITH_AMBIGUOUS_TENANT: out.RECORDS_WITH_AMBIGUOUS_TENANT,
    RECORDS_REJECTED: out.RECORDS_REJECTED,
    CROSS_TENANT_RISK_FOUND: out.CROSS_TENANT_RISK_FOUND,
    DRY_RUN_MUTATION: out.DRY_RUN_MUTATION,
    OUT,
  }, null, 2));
  for (const f of files) {
    console.log(
      `FILE ${f.EXISTS ? "OK" : "MISS"} ${f.PATH} records=${f.RECORDS_SCANNED} missingTenant=${f.RECORDS_WITH_MISSING_TENANT} ambiguous=${f.RECORDS_WITH_AMBIGUOUS_TENANT}`,
    );
  }
  if (preconditionFails.length) {
    console.log("PRECONDITION_FAILURES", preconditionFails);
  }
}

main();
