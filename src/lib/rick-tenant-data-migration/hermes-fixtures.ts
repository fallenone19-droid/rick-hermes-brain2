/**
 * TI-D3 synthetic Hermes fixtures — temp copies only; no live .hermes mutation.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createFixtureVersionMarker, writeVersionMarker } from "./version-model";
import { D3_MIGRATION_VERSION, D3_SCHEMA_VERSION } from "./partition-design";

export type D3FixtureBundle = {
  root: string;
  workerStorePath: string;
  workerEventsPath: string;
  executionStorePath: string;
  softwareFactoryPath: string;
  scoutLedgerPath: string;
  developmentLedgerPath: string;
  mixedTrustWorkerPath: string;
  crossTenantRefPath: string;
  ambiguousTenantPath: string;
  versionMarkerPath: string;
  partialMarkerPath: string;
  backupDir: string;
};

function writeJson(p: string, data: unknown) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(data, null, 2), "utf8");
}

export function createD3SyntheticFixtures(baseDir?: string): D3FixtureBundle {
  const root =
    baseDir ?? fs.mkdtempSync(path.join(os.tmpdir(), "rick-ti-d3-fixtures-"));
  fs.mkdirSync(root, { recursive: true });

  const workerStorePath = path.join(root, "shared", "workers", "store.json");
  writeJson(workerStorePath, {
    tasks: [
      { id: "wt-legacy-1", status: "done" },
      { id: "wt-legacy-2", status: "open" },
      {
        id: "wt-bound-a",
        status: "done",
        tenant_id: "tenant-a",
        provenBinding: true,
      },
      {
        id: "wt-bound-b",
        status: "open",
        tenant_id: "tenant-b",
        provenBinding: true,
      },
    ],
    results: [],
    processedKeys: ["pk:a", "pk:b"],
  });

  const workerEventsPath = path.join(root, "shared", "workers", "events.jsonl");
  fs.mkdirSync(path.dirname(workerEventsPath), { recursive: true });
  fs.writeFileSync(
    workerEventsPath,
    [
      JSON.stringify({ event: "start", id: "e1" }),
      JSON.stringify({
        event: "tick",
        id: "e2",
        tenant_id: "tenant-a",
        provenBinding: true,
      }),
      JSON.stringify({
        event: "tick",
        id: "e3",
        tenant_id: "tenant-b",
        provenBinding: true,
      }),
      JSON.stringify({ event: "end", id: "e1" }),
    ].join("\n") + "\n",
    "utf8",
  );

  const executionStorePath = path.join(root, "shared", "execution", "store.json");
  writeJson(executionStorePath, {
    tasks: [{ id: "ex1" }],
    processedKeys: ["ex:1"],
  });

  const softwareFactoryPath = path.join(
    root,
    "shared",
    "software-factory",
    "store.json",
  );
  writeJson(softwareFactoryPath, { jobs: [{ id: "sf1" }] });

  const scoutLedgerPath = path.join(root, "shared", "scout", "ledger.jsonl");
  fs.mkdirSync(path.dirname(scoutLedgerPath), { recursive: true });
  fs.writeFileSync(
    scoutLedgerPath,
    JSON.stringify({ run: "fixture", step: 1 }) +
      "\n" +
      JSON.stringify({ run: "fixture", step: 2 }) +
      "\n",
    "utf8",
  );

  const developmentLedgerPath = path.join(
    root,
    "shared",
    "development",
    "ledger.jsonl",
  );
  fs.mkdirSync(path.dirname(developmentLedgerPath), { recursive: true });
  fs.writeFileSync(
    developmentLedgerPath,
    JSON.stringify({ kind: "dev-ledger", id: "d1" }) + "\n",
    "utf8",
  );

  // Mixed-trust: same file with bound + unbound looking entries already in worker store.
  const mixedTrustWorkerPath = path.join(root, "mixed", "workers", "store.json");
  writeJson(mixedTrustWorkerPath, {
    tasks: [
      { id: "mix-legacy", status: "open" },
      {
        id: "mix-bound",
        status: "done",
        tenant_id: "tenant-a",
        provenBinding: true,
      },
    ],
  });

  const crossTenantRefPath = path.join(root, "xref", "store.json");
  writeJson(crossTenantRefPath, {
    tasks: [
      {
        id: "owner-a",
        tenant_id: "tenant-a",
        provenBinding: true,
        ref: "owner-b",
      },
      {
        id: "owner-b",
        tenant_id: "tenant-b",
        provenBinding: true,
      },
    ],
  });

  const ambiguousTenantPath = path.join(root, "ambiguous", "store.json");
  writeJson(ambiguousTenantPath, {
    tasks: [{ id: "amb1", tenant_id: " Tenant-A " }],
  });

  const versionMarkerPath = path.join(
    root,
    "_migration",
    "version.json",
  );
  const marker = createFixtureVersionMarker({
    component: "worker_store",
    migrationVersion: D3_MIGRATION_VERSION,
    designPhase: "TI-D3",
    locationClass: "FIXTURE",
  });
  writeVersionMarker(versionMarkerPath, {
    ...marker,
    // keep fixtureOnly
  });
  // Also write schema stamp for design tests
  writeJson(path.join(root, "_migration", "schema-stamp.json"), {
    schema: D3_SCHEMA_VERSION,
    migrationVersion: D3_MIGRATION_VERSION,
    fixtureOnly: true,
  });

  const partialMarkerPath = path.join(root, "_migration", "partial-state.json");
  writeJson(partialMarkerPath, {
    state: "PARTIALLY_MIGRATED",
    fixtureOnly: true,
    note: "synthetic partial partition for reconcile tests",
  });

  const backupDir = path.join(root, "backups");
  fs.mkdirSync(backupDir, { recursive: true });
  fs.copyFileSync(
    workerStorePath,
    path.join(backupDir, "workers-store.json.bak"),
  );
  fs.copyFileSync(
    workerEventsPath,
    path.join(backupDir, "workers-events.jsonl.bak"),
  );

  return {
    root,
    workerStorePath,
    workerEventsPath,
    executionStorePath,
    softwareFactoryPath,
    scoutLedgerPath,
    developmentLedgerPath,
    mixedTrustWorkerPath,
    crossTenantRefPath,
    ambiguousTenantPath,
    versionMarkerPath,
    partialMarkerPath,
    backupDir,
  };
}

export function d3FixtureContainsSecrets(root: string): boolean {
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

export function destroyD3Fixtures(bundle: D3FixtureBundle) {
  fs.rmSync(bundle.root, { recursive: true, force: true });
}

export function hashFile(p: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");
}

export function isForbiddenLiveHermesPath(p: string): boolean {
  const norm = path.normalize(p).replace(/\\/g, "/");
  return (
    norm.includes(".hermes/memory/workers/") ||
    norm.includes(".hermes/memory/execution/") ||
    norm.includes(".hermes/memory/software-factory/") ||
    norm.includes(".hermes/memory/scout-runs/") ||
    (norm.includes(".hermes/development/") &&
      !norm.includes("supervisor/reviews"))
  );
}

export function assertHarnessForbidsLiveHermes(
  candidate: string,
): { ok: true } | { ok: false; reason: string } {
  if (isForbiddenLiveHermesPath(candidate)) {
    return { ok: false, reason: "live_hermes_forbidden" };
  }
  return { ok: true };
}
