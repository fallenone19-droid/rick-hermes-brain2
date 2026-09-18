/**
 * TI-D5 synthetic historical reconciliation fixtures.
 * Temp directories only — no live .hermes / app.db / ledger mutation.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createFixtureVersionMarker, writeVersionMarker } from "./version-model";
import {
  D5_MIGRATION_VERSION,
  D5_SCHEMA_VERSION,
  D5_RECONCILE_PLAN_MARKER,
} from "./reconcile-design";
import type { ClassificationInput } from "./evidence-model";
import type { LedgerKeyReconcileInput } from "./reconcile-ledger";

export type D5FixtureBundle = {
  root: string;
  historyPath: string;
  auditPath: string;
  receiptPath: string;
  ledgerKeysPath: string;
  mixedTrustPath: string;
  crossTenantPath: string;
  versionMarkerPath: string;
  partialMarkerPath: string;
  sourceHistoryHash: string;
  sourceAuditHash: string;
};

function writeJson(p: string, data: unknown) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(data, null, 2), "utf8");
}

export function createD5SyntheticFixtures(baseDir?: string): D5FixtureBundle {
  const root =
    baseDir ?? fs.mkdtempSync(path.join(os.tmpdir(), "rick-ti-d5-fixtures-"));
  fs.mkdirSync(root, { recursive: true });

  const historyPath = path.join(root, "shared", "history", "records.json");
  writeJson(historyPath, {
    records: [
      { id: "hist-unknown-1", surface: "cc_sessions" },
      {
        id: "hist-rick-unproven",
        surface: "cc_tasks",
        claimedTenantId: "rick",
        defaultNamespace: "rick",
      },
      {
        id: "hist-owner-unproven",
        surface: "cc_task_commands",
        claimedTenantId: "michael",
        currentOperatorId: "michael",
      },
      {
        id: "hist-proven-a",
        surface: "cc_sessions",
        claimedTenantId: "tenant-a",
        provenBinding: true,
        evidence: {
          evidenceClass: "CRYPTOGRAPHIC_TENANT_BINDING",
          evidenceSource: "fixture-crypto",
          provenance: "signed-tenant-token",
          tenantIdentifier: "tenant-a",
          recordOrResourceId: "hist-proven-a",
          cryptographicOrDurableBinding: "sha256:fixture-binding-a",
          humanAcceptanceRequired: false,
          sufficientByItself: true,
        },
      },
      {
        id: "hist-contradict",
        surface: "cc_approvals",
        contradictoryTenants: ["tenant-a", "tenant-b"],
      },
      {
        id: "hist-mixed-1",
        surface: "hermes_json_shared_unscoped",
        mixedTrustGroup: true,
      },
      {
        id: "hist-xref",
        surface: "cc_tasks",
        crossTenantRef: true,
        claimedTenantId: "tenant-a",
        provenBinding: true,
      },
      {
        id: "hist-parent-child",
        surface: "cc_task_commands",
        ambiguousParentChild: true,
      },
      {
        id: "hist-dup-id",
        surface: "cc_sessions",
        duplicateHistoricalId: true,
      },
      {
        id: "hist-single-op",
        surface: "hermes_jsonl_legacy_unbound",
        singleOperatorOnly: true,
      },
      {
        id: "hist-quarantine",
        surface: "cc_audits",
        quarantine: true,
      },
    ],
  });

  const auditPath = path.join(root, "shared", "audits", "events.json");
  writeJson(auditPath, {
    events: [
      {
        id: "audit-1",
        action: "task.create",
        tenant_id: null,
        immutable: true,
        body: "original audit without tenant",
      },
    ],
  });

  const receiptPath = path.join(root, "shared", "receipts", "receipts.json");
  writeJson(receiptPath, {
    receipts: [
      {
        id: "receipt-1",
        action: "DRY_RUN",
        tenant_id: null,
        immutable: true,
        body: "original receipt without tenant",
      },
    ],
  });

  const ledgerKeysPath = path.join(root, "shared", "ledger", "keys.json");
  writeJson(ledgerKeysPath, {
    keys: [
      { kind: "processedKey", rawKey: "pk:legacy-1" },
      { kind: "claim", rawKey: "op:legacy-claim" },
      {
        kind: "processedKey",
        rawKey: "pk:same-raw",
        claimedTenantId: "tenant-a",
        provenBinding: true,
      },
      {
        kind: "processedKey",
        rawKey: "pk:same-raw",
        claimedTenantId: "tenant-b",
        provenBinding: true,
      },
      {
        kind: "claim",
        rawKey: "op:rick-unproven",
        claimedTenantId: "rick",
        provenBinding: false,
      },
      {
        kind: "idempotency",
        rawKey: "idem:legacy",
      },
      {
        kind: "recovery",
        rawKey: "rec:legacy",
      },
      {
        kind: "approval",
        rawKey: "appr:legacy",
      },
    ],
  });

  const mixedTrustPath = path.join(root, "mixed", "stream.json");
  writeJson(mixedTrustPath, {
    records: [
      { id: "mix-legacy", surface: "ago_durable_ledger" },
      {
        id: "mix-bound",
        surface: "ago_durable_ledger",
        claimedTenantId: "tenant-a",
        provenBinding: true,
        mixedTrustGroup: true,
      },
    ],
  });

  const crossTenantPath = path.join(root, "xref", "refs.json");
  writeJson(crossTenantPath, {
    records: [
      {
        id: "xref-a-to-b",
        surface: "cc_tasks",
        crossTenantRef: true,
        claimedTenantId: "tenant-a",
      },
      {
        id: "dup-hist-a",
        surface: "cc_sessions",
        duplicateHistoricalId: true,
      },
      {
        id: "dup-hist-a",
        surface: "cc_sessions",
        duplicateHistoricalId: true,
      },
    ],
  });

  const versionMarkerPath = path.join(root, D5_RECONCILE_PLAN_MARKER);
  const marker = createFixtureVersionMarker({
    component: "historical_reconciliation",
    migrationVersion: D5_MIGRATION_VERSION,
    designPhase: "TI-D5",
    locationClass: "FIXTURE",
  });
  writeVersionMarker(versionMarkerPath, marker);
  writeJson(path.join(root, "_migration", "schema-stamp.json"), {
    schema: D5_SCHEMA_VERSION,
    migrationVersion: D5_MIGRATION_VERSION,
    fixtureOnly: true,
  });

  const partialMarkerPath = path.join(root, "_migration", "partial-state.json");
  writeJson(partialMarkerPath, {
    state: "PARTIAL_RECONCILE",
    fixtureOnly: true,
    note: "synthetic partial reconcile for crash/restart tests",
  });

  const sourceHistoryHash = crypto
    .createHash("sha256")
    .update(fs.readFileSync(historyPath))
    .digest("hex");
  const sourceAuditHash = crypto
    .createHash("sha256")
    .update(fs.readFileSync(auditPath))
    .digest("hex");

  return {
    root,
    historyPath,
    auditPath,
    receiptPath,
    ledgerKeysPath,
    mixedTrustPath,
    crossTenantPath,
    versionMarkerPath,
    partialMarkerPath,
    sourceHistoryHash,
    sourceAuditHash,
  };
}

export function fixtureClassificationInputs(
  historyPath: string,
): ClassificationInput[] {
  const data = JSON.parse(fs.readFileSync(historyPath, "utf8")) as {
    records: Array<ClassificationInput & { id?: string }>;
  };
  return data.records.map((r) => ({
    ...r,
    recordId: r.recordId || r.id || "unknown",
    surface: r.surface,
  }));
}

export function fixtureLedgerKeys(
  ledgerKeysPath: string,
): LedgerKeyReconcileInput[] {
  const data = JSON.parse(fs.readFileSync(ledgerKeysPath, "utf8")) as {
    keys: LedgerKeyReconcileInput[];
  };
  return data.keys;
}

export function d5FixtureContainsSecrets(root: string): boolean {
  const walk = (dir: string): boolean => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (walk(p)) return true;
      } else {
        const text = fs.readFileSync(p, "utf8").toLowerCase();
        if (
          /api[_-]?key|secret|password|token_live|sk-[a-z0-9]{20,}/i.test(text)
        ) {
          return true;
        }
      }
    }
    return false;
  };
  return walk(root);
}

export function destroyD5Fixtures(bundle: D5FixtureBundle) {
  fs.rmSync(bundle.root, { recursive: true, force: true });
}

export function hashD5File(p: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");
}

export function isForbiddenLiveReconcilePath(p: string): boolean {
  const norm = path.normalize(p).replace(/\\/g, "/");
  return (
    norm.includes("app.db") ||
    norm.includes(".hermes/memory/") ||
    (norm.includes(".hermes/development/recovery/") &&
      !norm.includes("supervisor/reviews"))
  );
}

export function assertHarnessForbidsLiveReconcile(
  candidate: string,
): { ok: true } | { ok: false; reason: string } {
  if (isForbiddenLiveReconcilePath(candidate)) {
    return { ok: false, reason: "live_reconcile_path_forbidden" };
  }
  return { ok: true };
}
