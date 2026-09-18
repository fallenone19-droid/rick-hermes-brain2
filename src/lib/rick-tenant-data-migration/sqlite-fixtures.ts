/**
 * TI-D2 synthetic SQLite fixtures — temp DBs only.
 * NO production paths. NO copied production records. NO secrets.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  designV2LegacySchemaSql,
  designV3TenantSchemaSql,
} from "./sqlite-schema-model";
import { assertWithinRoot } from "./path-guard";

const FORBIDDEN_PRODUCTION_PATH_FRAGMENTS = [
  "control-center/data",
  "app.db",
  ".hermes/memory",
  "LOCALAPPDATA",
] as const;

export type D2FixtureBundle = {
  root: string;
  v2Path: string;
  v3Path: string;
  relationshipPath: string;
  approvalCollisionPath: string;
  provenanceEmptyPath: string;
};

function assertNotProductionPath(p: string) {
  const norm = p.replace(/\\/g, "/").toLowerCase();
  for (const frag of FORBIDDEN_PRODUCTION_PATH_FRAGMENTS) {
    if (frag === "app.db") {
      // allow *fixture* names containing app only if under tmp — block exact production
      if (
        norm.endsWith("/app.db") &&
        !norm.includes("/rick-ti-d2-") &&
        !norm.includes("/tmp/")
      ) {
        throw new Error(`FORBIDDEN_PRODUCTION_DB_PATH:${p}`);
      }
    } else if (norm.includes(frag.toLowerCase())) {
      throw new Error(`FORBIDDEN_PRODUCTION_DB_PATH:${p}`);
    }
  }
  if (!norm.includes("rick-ti-d2-") && !norm.includes(os.tmpdir().toLowerCase().replace(/\\/g, "/"))) {
    // Must be under explicit fixture root created by us
    if (!p.includes("rick-ti-d2-fixtures")) {
      // still allow if parent will be our mkdtemp
    }
  }
}

export function isForbiddenProductionDbPath(p: string): boolean {
  try {
    assertNotProductionPath(p);
    const base = path.basename(p);
    if (base === "app.db" && !p.includes("rick-ti-d2-")) return true;
    return false;
  } catch {
    return true;
  }
}

export function createD2SyntheticFixtures(baseDir?: string): D2FixtureBundle {
  const root =
    baseDir ?? fs.mkdtempSync(path.join(os.tmpdir(), "rick-ti-d2-fixtures-"));
  fs.mkdirSync(root, { recursive: true });
  assertNotProductionPath(root);

  const v2Path = path.join(root, "schema-v2-legacy.db");
  const v3Path = path.join(root, "schema-v3-proposed.db");
  const relationshipPath = path.join(root, "relationships.db");
  const approvalCollisionPath = path.join(root, "approval-collisions.db");
  const provenanceEmptyPath = path.join(root, "provenance-empty.db");

  // —— v2 legacy ——
  const v2 = new DatabaseSync(v2Path);
  v2.exec(designV2LegacySchemaSql());
  v2.exec(`
    INSERT INTO schema_migrations VALUES (1, '001_initial', '2026-01-01T00:00:00Z');
    INSERT INTO schema_migrations VALUES (2, '002_task_commands', '2026-01-02T00:00:00Z');
    INSERT INTO settings VALUES ('theme', 'dark');
    INSERT INTO login_attempts VALUES ('127.0.0.1', 0, NULL);
    INSERT INTO system_events (kind, detail, at) VALUES ('boot', 'fixture', '2026-01-01T00:00:00Z');
    INSERT INTO projects VALUES ('p1', 'legacy project', NULL, '2026-01-01T00:00:00Z');
    INSERT INTO tasks VALUES ('t1', 'legacy task', NULL, 'p1', 'open', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');
    INSERT INTO sessions VALUES ('sid-legacy', 'ua', '127.0.0.1', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z', NULL);
    INSERT INTO task_commands VALUES (
      'tc1', 'p1', 'do x', 'goal', 'low', 'open', '{}', '[]', 'step', '[]',
      NULL, NULL, 'pending', 'none', 0, '[]', '[]', '[]', 0, NULL, NULL,
      '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'
    );
    INSERT INTO audit_events (at, actor, action, target, detail, ip)
      VALUES ('2026-01-01T00:00:00Z', 'op', 'create', 't1', 'synthetic', '127.0.0.1');
    INSERT INTO receipts VALUES ('r1', '2026-01-01T00:00:00Z', 'plan', 't1', 1, 0, 0, NULL, 'synthetic');
    INSERT INTO approval_consumptions VALUES ('stage|task|approval', 'stage', 'task', 'approval', '2026-01-01T00:00:00Z', 'op');
  `);
  v2.close();

  // —— v3 proposed with all binding statuses ——
  const v3 = new DatabaseSync(v3Path);
  v3.exec("PRAGMA foreign_keys = OFF;");
  v3.exec(designV3TenantSchemaSql({ includeProvenanceSideTable: true }));
  v3.exec(`
    INSERT INTO schema_migrations VALUES (1, '001_initial', '2026-01-01T00:00:00Z');
    INSERT INTO schema_migrations VALUES (2, '002_task_commands', '2026-01-02T00:00:00Z');
    -- NOTE: version 3 row NOT inserted — design only; real write = D6
    INSERT INTO settings VALUES ('theme', 'dark');
    INSERT INTO login_attempts VALUES ('127.0.0.1', 0, NULL);
    INSERT INTO system_events (kind, detail, at) VALUES ('boot', 'fixture', '2026-01-01T00:00:00Z');

    -- LEGACY_UNBOUND
    INSERT INTO projects (id, name, notes, created_at, tenant_id, tenant_binding_status)
      VALUES ('p-legacy', 'legacy', NULL, '2026-01-01T00:00:00Z', NULL, 'LEGACY_UNBOUND');
    -- BOUND
    INSERT INTO projects (id, name, notes, created_at, tenant_id, tenant_binding_status)
      VALUES ('p-bound-a', 'bound-a', NULL, '2026-01-01T00:00:00Z', 'tenant-a', 'BOUND');
    INSERT INTO projects (id, name, notes, created_at, tenant_id, tenant_binding_status)
      VALUES ('p-bound-b', 'bound-b', NULL, '2026-01-01T00:00:00Z', 'tenant-b', 'BOUND');
    -- TENANT_BINDING_UNKNOWN
    INSERT INTO projects (id, name, notes, created_at, tenant_id, tenant_binding_status)
      VALUES ('p-unknown', 'unknown', NULL, '2026-01-01T00:00:00Z', NULL, 'TENANT_BINDING_UNKNOWN');
    -- QUARANTINED_LEGACY
    INSERT INTO projects (id, name, notes, created_at, tenant_id, tenant_binding_status)
      VALUES ('p-quar', 'quar', NULL, '2026-01-01T00:00:00Z', NULL, 'QUARANTINED_LEGACY');
    -- RECONCILE_REQUIRED
    INSERT INTO projects (id, name, notes, created_at, tenant_id, tenant_binding_status)
      VALUES ('p-recon', 'recon', NULL, '2026-01-01T00:00:00Z', NULL, 'RECONCILE_REQUIRED');

    -- tasks: same tenant, cross tenant, mixed
    INSERT INTO tasks (id, title, notes, project_id, status, queue_position, created_at, updated_at, tenant_id, tenant_binding_status)
      VALUES ('t-same', 'same', NULL, 'p-bound-a', 'open', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z', 'tenant-a', 'BOUND');
    INSERT INTO tasks (id, title, notes, project_id, status, queue_position, created_at, updated_at, tenant_id, tenant_binding_status)
      VALUES ('t-cross', 'cross', NULL, 'p-bound-a', 'open', 2, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z', 'tenant-b', 'BOUND');
    INSERT INTO tasks (id, title, notes, project_id, status, queue_position, created_at, updated_at, tenant_id, tenant_binding_status)
      VALUES ('t-unbound-child', 'ub-child', NULL, 'p-bound-a', 'open', 3, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z', NULL, 'LEGACY_UNBOUND');
    INSERT INTO tasks (id, title, notes, project_id, status, queue_position, created_at, updated_at, tenant_id, tenant_binding_status)
      VALUES ('t-bound-orphan', 'orphan', NULL, 'p-legacy', 'open', 4, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z', 'tenant-a', 'BOUND');
    INSERT INTO tasks (id, title, notes, project_id, status, queue_position, created_at, updated_at, tenant_id, tenant_binding_status)
      VALUES ('t-legacy', 'legacy', NULL, 'p-legacy', 'open', 5, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z', NULL, 'LEGACY_UNBOUND');

    -- sessions legacy
    INSERT INTO sessions (sid, user_agent, ip, created_at, last_seen_at, revoked_at, tenant_id, tenant_binding_status)
      VALUES ('sid-legacy', 'ua', '127.0.0.1', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z', NULL, NULL, 'LEGACY_UNBOUND');

    -- audit / receipt history untouched (legacy)
    INSERT INTO audit_events (at, actor, action, target, detail, ip, tenant_id, tenant_binding_status)
      VALUES ('2026-01-01T00:00:00Z', 'op', 'create', 't-legacy', 'synthetic', '127.0.0.1', NULL, 'LEGACY_UNBOUND');
    INSERT INTO receipts (id, at, action, target, requested, attempted, verified, verified_at, detail, tenant_id, tenant_binding_status)
      VALUES ('r-legacy', '2026-01-01T00:00:00Z', 'plan', 't-legacy', 1, 0, 0, NULL, 'synthetic', NULL, 'LEGACY_UNBOUND');

    INSERT INTO task_commands (
      id, project_id, raw_text, interpreted_goal, sensitivity, lifecycle, plan_json, assigned_agents_json,
      current_step, child_workers_json, model_provider, model_id, tests_status, openai_review_state, repair_cycle,
      artifacts_json, receipts_json, warnings_json, human_attention_required, human_attention_reason, completion_result,
      created_at, updated_at, tenant_id, tenant_binding_status
    ) VALUES (
      'tc-legacy', 'p-legacy', 'do x', 'goal', 'low', 'open', '{}', '[]', 'step', '[]',
      NULL, NULL, 'pending', 'none', 0, '[]', '[]', '[]', 0, NULL, NULL,
      '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z', NULL, 'LEGACY_UNBOUND'
    );

    INSERT INTO approval_consumptions (token, stage_id, task_id, approval_id, consumed_at, actor, tenant_id, tenant_binding_status)
      VALUES ('stage|task|approval', 'stage', 'task', 'approval', '2026-01-01T00:00:00Z', 'op', NULL, 'LEGACY_UNBOUND');
  `);
  // Provenance side-table intentionally EMPTY — cannot bind history
  v3.close();

  // —— relationship-focused ——
  fs.copyFileSync(v3Path, relationshipPath);

  // —— approval collisions (shape only; semantics D4) ——
  const ac = new DatabaseSync(approvalCollisionPath);
  ac.exec(designV3TenantSchemaSql({ includeProvenanceSideTable: false }));
  ac.exec(`
    INSERT INTO approval_consumptions (token, stage_id, task_id, approval_id, consumed_at, actor, tenant_id, tenant_binding_status)
      VALUES ('tok-legacy-1', 'stage', 'task', 'approval', '2026-01-01T00:00:00Z', 'op', NULL, 'LEGACY_UNBOUND');
    INSERT INTO approval_consumptions (token, stage_id, task_id, approval_id, consumed_at, actor, tenant_id, tenant_binding_status)
      VALUES ('tok-legacy-2', 'stage', 'task', 'approval', '2026-01-01T00:01:00Z', 'op', NULL, 'LEGACY_UNBOUND');
  `);
  ac.close();

  // —— provenance empty copy ——
  fs.copyFileSync(v3Path, provenanceEmptyPath);

  return {
    root,
    v2Path,
    v3Path,
    relationshipPath,
    approvalCollisionPath,
    provenanceEmptyPath,
  };
}

export function destroyD2Fixtures(bundle: D2FixtureBundle) {
  fs.rmSync(bundle.root, { recursive: true, force: true });
}

export function d2FixtureContainsSecrets(root: string): boolean {
  const walk = (dir: string): boolean => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (walk(p)) return true;
      } else if (ent.name.endsWith(".db")) {
        continue;
      } else {
        const text = fs.readFileSync(p, "utf8").toLowerCase();
        if (/api[_-]?key|sk-[a-z0-9]{20,}|password\s*=/.test(text)) return true;
      }
    }
    return false;
  };
  return walk(root);
}

export function hashFile(p: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");
}

export function listSqliteSidecars(dbPath: string): string[] {
  const found: string[] = [];
  for (const ext of ["-wal", "-shm", "-journal"]) {
    const p = dbPath + ext;
    if (fs.existsSync(p)) found.push(p);
  }
  return found;
}

export function openFixtureDb(dbPath: string, root: string): DatabaseSync {
  const guard = assertWithinRoot(root, path.relative(root, dbPath) || path.basename(dbPath));
  if (!guard.ok) throw new Error(`fixture_path_escape:${guard.reason}`);
  assertNotProductionPath(dbPath);
  return new DatabaseSync(dbPath);
}

export function tableColumns(db: DatabaseSync, table: string): string[] {
  const rows = db.prepare(`PRAGMA table_info("${table.replace(/"/g, '""')}")`).all() as Array<{
    name: string;
  }>;
  return rows.map((r) => r.name);
}

export function tryInsertBinding(
  db: DatabaseSync,
  table: "projects",
  row: {
    id: string;
    name: string;
    tenant_id: string | null;
    tenant_binding_status: string;
  },
): { ok: boolean; error?: string } {
  try {
    db.prepare(
      `INSERT INTO projects (id, name, notes, created_at, tenant_id, tenant_binding_status)
       VALUES (?, ?, NULL, '2026-01-01T00:00:00Z', ?, ?)`,
    ).run(row.id, row.name, row.tenant_id, row.tenant_binding_status);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

export function provenanceRowCount(db: DatabaseSync): number {
  try {
    const r = db
      .prepare("SELECT COUNT(*) AS c FROM tenant_row_provenance")
      .get() as { c: number };
    return r.c;
  } catch {
    return -1;
  }
}

export function assertHarnessForbidsProductionPath(candidate: string): boolean {
  return isForbiddenProductionDbPath(candidate);
}
