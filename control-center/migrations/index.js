/**
 * Ordered migrations — Control Center Stage 1.
 */
export const migrations = [
  {
    version: 1,
    name: "001_initial",
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS settings (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS tasks (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          notes TEXT,
          project_id TEXT,
          status TEXT NOT NULL,
          queue_position INTEGER,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS projects (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          notes TEXT,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS sessions (
          sid TEXT PRIMARY KEY,
          user_agent TEXT,
          ip TEXT,
          created_at TEXT NOT NULL,
          last_seen_at TEXT NOT NULL,
          revoked_at TEXT
        );

        CREATE TABLE IF NOT EXISTS login_attempts (
          ip TEXT PRIMARY KEY,
          failures INTEGER NOT NULL DEFAULT 0,
          locked_until TEXT
        );

        CREATE TABLE IF NOT EXISTS audit_events (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          at TEXT NOT NULL,
          actor TEXT NOT NULL,
          action TEXT NOT NULL,
          target TEXT,
          detail TEXT,
          ip TEXT
        );

        CREATE TABLE IF NOT EXISTS receipts (
          id TEXT PRIMARY KEY,
          at TEXT NOT NULL,
          action TEXT NOT NULL,
          target TEXT,
          requested INTEGER NOT NULL DEFAULT 0,
          attempted INTEGER NOT NULL DEFAULT 0,
          verified INTEGER NOT NULL DEFAULT 0,
          verified_at TEXT,
          detail TEXT
        );

        CREATE TABLE IF NOT EXISTS approval_consumptions (
          token TEXT PRIMARY KEY,
          stage_id TEXT NOT NULL,
          task_id TEXT,
          approval_id TEXT,
          consumed_at TEXT NOT NULL,
          actor TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS system_events (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          kind TEXT NOT NULL,
          detail TEXT,
          at TEXT NOT NULL
        );
      `);
    },
  },
  {
    version: 2,
    name: "002_task_commands",
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS task_commands (
          id TEXT PRIMARY KEY,
          project_id TEXT,
          raw_text TEXT NOT NULL,
          interpreted_goal TEXT NOT NULL,
          sensitivity TEXT NOT NULL,
          lifecycle TEXT NOT NULL,
          plan_json TEXT NOT NULL,
          assigned_agents_json TEXT NOT NULL,
          current_step TEXT NOT NULL,
          child_workers_json TEXT NOT NULL,
          model_provider TEXT,
          model_id TEXT,
          tests_status TEXT NOT NULL,
          openai_review_state TEXT NOT NULL,
          repair_cycle INTEGER NOT NULL DEFAULT 0,
          artifacts_json TEXT NOT NULL,
          receipts_json TEXT NOT NULL,
          warnings_json TEXT NOT NULL,
          human_attention_required INTEGER NOT NULL DEFAULT 0,
          human_attention_reason TEXT,
          completion_result TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);
    },
  },
];
