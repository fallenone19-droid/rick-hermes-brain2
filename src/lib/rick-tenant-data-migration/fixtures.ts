/**
 * Synthetic fixtures only — no secrets, no real customer data.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createFixtureVersionMarker, writeVersionMarker } from "./version-model";

export type FixtureBundle = {
  root: string;
  sqlitePath: string;
  workerStorePath: string;
  workerEventsPath: string;
  agoPath: string;
  recoveryDir: string;
  askQueuePath: string;
  executionStorePath: string;
  softwareFactoryPath: string;
  scoutLedgerPath: string;
  markerPath: string;
  mixedTrustSqlitePath: string;
  partialMigrationMarkerPath: string;
};

function writeJson(p: string, data: unknown) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(data, null, 2), "utf8");
}

export function createSyntheticFixtures(baseDir?: string): FixtureBundle {
  const root =
    baseDir ?? fs.mkdtempSync(path.join(os.tmpdir(), "rick-ti-d1-fixtures-"));
  fs.mkdirSync(root, { recursive: true });

  const sqlitePath = path.join(root, "legacy-unbound.db");
  const db = new DatabaseSync(sqlitePath);
  db.exec(`
    CREATE TABLE sessions (id TEXT PRIMARY KEY, token TEXT, created_at TEXT);
    CREATE TABLE tasks (id TEXT PRIMARY KEY, title TEXT, status TEXT);
    CREATE TABLE task_commands (id TEXT PRIMARY KEY, payload TEXT);
    CREATE TABLE audit_events (id INTEGER PRIMARY KEY, kind TEXT, detail TEXT);
    CREATE TABLE receipts (id TEXT PRIMARY KEY, hash TEXT);
    CREATE TABLE approval_consumptions (key TEXT PRIMARY KEY);
    CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT, applied_at TEXT);
    INSERT INTO schema_migrations VALUES (1, '001_init', '2026-01-01T00:00:00Z');
    INSERT INTO sessions VALUES ('s1', 'tok_fixture', '2026-01-01T00:00:00Z');
    INSERT INTO tasks VALUES ('t1', 'fixture task', 'open');
    INSERT INTO task_commands VALUES ('c1', '{}');
    INSERT INTO audit_events (kind, detail) VALUES ('fixture', 'synthetic');
    INSERT INTO receipts VALUES ('r1', 'hash_fixture');
    INSERT INTO approval_consumptions VALUES ('stage|task|approval');
  `);
  db.close();

  const mixedTrustSqlitePath = path.join(root, "mixed-hypothetical.db");
  const mdb = new DatabaseSync(mixedTrustSqlitePath);
  mdb.exec(`
    CREATE TABLE tasks (id TEXT PRIMARY KEY, title TEXT, tenant_id TEXT);
    INSERT INTO tasks VALUES ('old', 'legacy', NULL);
    INSERT INTO tasks VALUES ('new', 'bound-looking', 'hypothetical');
  `);
  mdb.close();

  const workerStorePath = path.join(root, "workers", "store.json");
  writeJson(workerStorePath, {
    tasks: [{ id: "wt1", status: "done" }],
    results: [],
    processedKeys: ["pk:a", "pk:a", "pk:b"],
  });

  const workerEventsPath = path.join(root, "workers", "events.jsonl");
  fs.mkdirSync(path.dirname(workerEventsPath), { recursive: true });
  fs.writeFileSync(
    workerEventsPath,
    '{"event":"start","id":"e1"}\n{"event":"end","id":"e1"}\n',
    "utf8",
  );

  const agoPath = path.join(root, "ago", "rick-ordered-execution-claims.json");
  writeJson(agoPath, { claims: { "claim:1": true, "claim:2": true } });

  const recoveryDir = path.join(root, "recovery");
  fs.mkdirSync(recoveryDir, { recursive: true });
  writeJson(path.join(recoveryDir, "record-1.json"), {
    id: "rec1",
    note: "synthetic recovery",
  });

  const askQueuePath = path.join(root, "ask-queue.json");
  writeJson(askQueuePath, { items: [{ id: "q1", text: "synthetic ask" }] });

  const executionStorePath = path.join(root, "execution", "store.json");
  writeJson(executionStorePath, {
    tasks: [],
    processedKeys: ["ex:1"],
  });

  const softwareFactoryPath = path.join(root, "software-factory", "store.json");
  writeJson(softwareFactoryPath, { jobs: [{ id: "sf1" }] });

  const scoutLedgerPath = path.join(root, "scout", "ledger.jsonl");
  fs.mkdirSync(path.dirname(scoutLedgerPath), { recursive: true });
  fs.writeFileSync(scoutLedgerPath, '{"run":"fixture"}\n', "utf8");

  const markerPath = path.join(root, "markers", "worker_store.version.json");
  const marker = createFixtureVersionMarker({
    component: "worker_store",
    migrationVersion: "d1-fixture-0",
    locationClass: "FIXTURE",
  });
  writeVersionMarker(markerPath, marker);

  const partialMigrationMarkerPath = path.join(
    root,
    "markers",
    "partial-state.json",
  );
  writeJson(partialMigrationMarkerPath, {
    state: "PARTIALLY_MIGRATED",
    fixtureOnly: true,
    note: "synthetic partial state for detection tests",
  });

  return {
    root,
    sqlitePath,
    workerStorePath,
    workerEventsPath,
    agoPath,
    recoveryDir,
    askQueuePath,
    executionStorePath,
    softwareFactoryPath,
    scoutLedgerPath,
    markerPath,
    mixedTrustSqlitePath,
    partialMigrationMarkerPath,
  };
}

export function fixtureContainsSecrets(root: string): boolean {
  const walk = (dir: string): boolean => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (walk(p)) return true;
      } else {
        const text = fs.readFileSync(p, "utf8").toLowerCase();
        if (
          /api[_-]?key|secret|password|token_live|sk-[a-z0-9]{20,}/i.test(text) &&
          !text.includes("tok_fixture")
        ) {
          return true;
        }
      }
    }
    return false;
  };
  return walk(root);
}

export function destroyFixtures(bundle: FixtureBundle) {
  fs.rmSync(bundle.root, { recursive: true, force: true });
}
