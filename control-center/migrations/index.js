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
  {
    version: 3,
    name: "003_tenant_schema_design",
    /**
     * TI-D6B — tenant columns/indexes/empty provenance.
     * Boot apply is GATED: requires RICK_TI_D6B_LIVE_DDL=1 or explicit
     * runMigrations({ allowTenantSchemaV3: true }) for fixture/copy runners.
     * Default Control Center boot MUST NOT auto-apply v3 to live app.db.
     */
    up(db) {
      const tables = [
        "projects",
        "tasks",
        "sessions",
        "task_commands",
        "audit_events",
        "receipts",
        "approval_consumptions",
      ];
      for (const t of tables) {
        db.exec(`ALTER TABLE ${t} ADD COLUMN tenant_id TEXT;`);
        db.exec(
          `ALTER TABLE ${t} ADD COLUMN tenant_binding_status TEXT NOT NULL DEFAULT 'LEGACY_UNBOUND';`,
        );
      }
      db.exec(
        `CREATE UNIQUE INDEX IF NOT EXISTS idx_projects_tenant_id ON projects (tenant_id, id);`,
      );
      db.exec(
        `CREATE INDEX IF NOT EXISTS idx_projects_tenant_name ON projects (tenant_id, name);`,
      );
      db.exec(
        `CREATE INDEX IF NOT EXISTS idx_tasks_tenant_status_queue ON tasks (tenant_id, status, queue_position);`,
      );
      db.exec(
        `CREATE INDEX IF NOT EXISTS idx_tasks_tenant_project ON tasks (tenant_id, project_id);`,
      );
      db.exec(
        `CREATE INDEX IF NOT EXISTS idx_sessions_tenant_last_seen ON sessions (tenant_id, last_seen_at);`,
      );
      db.exec(
        `CREATE INDEX IF NOT EXISTS idx_task_commands_tenant_lifecycle ON task_commands (tenant_id, lifecycle);`,
      );
      db.exec(
        `CREATE INDEX IF NOT EXISTS idx_task_commands_tenant_project ON task_commands (tenant_id, project_id);`,
      );
      db.exec(
        `CREATE INDEX IF NOT EXISTS idx_audit_events_tenant_at ON audit_events (tenant_id, at);`,
      );
      db.exec(
        `CREATE INDEX IF NOT EXISTS idx_audit_events_tenant_action ON audit_events (tenant_id, action);`,
      );
      db.exec(
        `CREATE INDEX IF NOT EXISTS idx_receipts_tenant_at ON receipts (tenant_id, at);`,
      );
      db.exec(
        `CREATE UNIQUE INDEX IF NOT EXISTS idx_approval_consumptions_tenant_key_candidate ON approval_consumptions (tenant_id, stage_id, task_id, approval_id);`,
      );
      db.exec(`
        CREATE TABLE IF NOT EXISTS tenant_row_provenance (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          source_table TEXT NOT NULL,
          source_row_id TEXT NOT NULL,
          tenant_id TEXT,
          tenant_binding_status TEXT NOT NULL DEFAULT 'LEGACY_UNBOUND',
          evidence_ref TEXT,
          recorded_at TEXT NOT NULL,
          populated_under_phase TEXT NOT NULL DEFAULT 'TI-D5'
        );
      `);
      db.exec(
        `CREATE UNIQUE INDEX IF NOT EXISTS idx_provenance_source ON tenant_row_provenance (source_table, source_row_id);`,
      );
    },
  },
  {
    version: 4,
    name: "004_stage_b_user_state",
    up(db) {
      // Extended task fields (Stage B) — additive; legacy rows keep NULLs.
      const taskCols = [
        ["description", "TEXT"],
        ["priority", "TEXT"],
        ["when_text", "TEXT"],
        ["goal_id", "TEXT"],
        ["authority_class", "TEXT"],
        ["workflow_state", "TEXT"],
      ];
      for (const [col, typ] of taskCols) {
        try {
          db.exec(`ALTER TABLE tasks ADD COLUMN ${col} ${typ};`);
        } catch {
          /* column may already exist */
        }
      }

      db.exec(`
        CREATE TABLE IF NOT EXISTS money_goals (
          goal_id TEXT PRIMARY KEY,
          goal_name TEXT NOT NULL,
          target_amount REAL NOT NULL,
          currency TEXT NOT NULL DEFAULT 'USD',
          time_period TEXT NOT NULL,
          start_date TEXT,
          deadline TEXT,
          scope TEXT NOT NULL,
          scope_ref TEXT,
          status TEXT NOT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS manual_income_entries (
          entry_id TEXT PRIMARY KEY,
          source_id TEXT NOT NULL,
          source_label TEXT NOT NULL,
          amount REAL NOT NULL,
          entry_date TEXT NOT NULL,
          revenue_kind TEXT NOT NULL,
          expense_amount REAL NOT NULL DEFAULT 0,
          currency TEXT NOT NULL DEFAULT 'USD',
          notes TEXT,
          is_manual INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS chat_threads (
          thread_id TEXT PRIMARY KEY,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS chat_messages (
          message_id TEXT PRIMARY KEY,
          thread_id TEXT NOT NULL,
          role TEXT NOT NULL,
          content TEXT NOT NULL,
          meta_json TEXT,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS activity_events (
          event_id TEXT PRIMARY KEY,
          kind TEXT NOT NULL,
          summary TEXT NOT NULL,
          detail_json TEXT,
          created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_manual_income_date ON manual_income_entries (entry_date);
        CREATE INDEX IF NOT EXISTS idx_chat_messages_thread ON chat_messages (thread_id, created_at);
        CREATE INDEX IF NOT EXISTS idx_activity_events_at ON activity_events (created_at);
        CREATE INDEX IF NOT EXISTS idx_money_goals_status ON money_goals (status);
      `);
    },
  },
  {
    version: 5,
    name: "005_stage_c_ops",
    up(db) {
      // Additive task lifecycle columns
      for (const [col, typ] of [
        ["cancelled_at", "TEXT"],
        ["archived_at", "TEXT"],
      ]) {
        try {
          db.exec(`ALTER TABLE tasks ADD COLUMN ${col} ${typ};`);
        } catch {
          /* exists */
        }
      }

      // Activity filter columns (nullable; older rows remain queryable by kind/created_at)
      for (const [col, typ] of [
        ["project_id", "TEXT"],
        ["task_id", "TEXT"],
        ["status", "TEXT"],
      ]) {
        try {
          db.exec(`ALTER TABLE activity_events ADD COLUMN ${col} ${typ};`);
        } catch {
          /* exists */
        }
      }

      db.exec(`
        CREATE TABLE IF NOT EXISTS provider_connection_meta (
          source_id TEXT PRIMARY KEY,
          connection_status TEXT NOT NULL,
          account_label TEXT,
          scope_summary TEXT,
          last_sync_at TEXT,
          last_success_at TEXT,
          last_error TEXT,
          freshness TEXT,
          currency TEXT,
          meta_json TEXT,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS provider_sync_runs (
          sync_id TEXT PRIMARY KEY,
          source_id TEXT NOT NULL,
          started_at TEXT NOT NULL,
          finished_at TEXT,
          result TEXT NOT NULL,
          records_received INTEGER NOT NULL DEFAULT 0,
          period_covered TEXT,
          error_class TEXT,
          detail_json TEXT
        );

        CREATE TABLE IF NOT EXISTS task_transitions (
          transition_id TEXT PRIMARY KEY,
          task_id TEXT NOT NULL,
          old_state TEXT NOT NULL,
          new_state TEXT NOT NULL,
          actor TEXT NOT NULL,
          reason TEXT,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS bound_approvals (
          approval_id TEXT PRIMARY KEY,
          action_type TEXT NOT NULL,
          resource_target TEXT NOT NULL,
          project TEXT,
          task_id TEXT,
          requested_action TEXT NOT NULL,
          authority_class TEXT NOT NULL,
          requested_at TEXT NOT NULL,
          requested_by TEXT NOT NULL,
          expected_effect TEXT,
          bounds_json TEXT NOT NULL,
          expiration TEXT,
          status TEXT NOT NULL,
          decision TEXT,
          decided_at TEXT,
          decided_by TEXT,
          pr_number TEXT,
          pr_head TEXT,
          diff_hash TEXT,
          review_id TEXT,
          costs_money INTEGER NOT NULL DEFAULT 0,
          publishes INTEGER NOT NULL DEFAULT 0,
          changes_security INTEGER NOT NULL DEFAULT 0,
          reversible INTEGER NOT NULL DEFAULT 1,
          detail_json TEXT
        );

        CREATE INDEX IF NOT EXISTS idx_provider_sync_source ON provider_sync_runs (source_id, started_at);
        CREATE INDEX IF NOT EXISTS idx_task_transitions_task ON task_transitions (task_id, created_at);
        CREATE INDEX IF NOT EXISTS idx_bound_approvals_status ON bound_approvals (status, requested_at);
        CREATE INDEX IF NOT EXISTS idx_activity_project ON activity_events (project_id);
        CREATE INDEX IF NOT EXISTS idx_activity_task ON activity_events (task_id);
      `);
    },
  },
  {
    version: 6,
    name: "006_stage_d_ops",
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS prepared_action_packets (
          action_id TEXT PRIMARY KEY,
          action_type TEXT NOT NULL,
          target TEXT NOT NULL,
          project TEXT,
          task_id TEXT,
          approval_id TEXT,
          preconditions_json TEXT,
          expected_effect TEXT,
          rollback_info TEXT,
          status TEXT NOT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          detail_json TEXT
        );

        CREATE TABLE IF NOT EXISTS financial_metric_provenance (
          metric_id TEXT PRIMARY KEY,
          source_provider TEXT NOT NULL,
          source_account_label TEXT,
          data_period TEXT,
          fetched_at TEXT NOT NULL,
          last_successful_sync TEXT,
          freshness TEXT NOT NULL,
          data_class TEXT NOT NULL,
          currency TEXT,
          amount REAL,
          field_name TEXT NOT NULL,
          availability TEXT NOT NULL,
          created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_prepared_actions_status ON prepared_action_packets (status, updated_at);
        CREATE INDEX IF NOT EXISTS idx_fin_prov_provider ON financial_metric_provenance (source_provider, fetched_at);
      `);
    },
  },
  {
    version: 7,
    name: "007_stage_e_ops",
    up(db) {
      // Additive columns on prepared_action_packets for v2
      for (const [col, typ] of [
        ["authority_class", "TEXT"],
        ["approval_requirements_json", "TEXT"],
        ["bound_approval_ids_json", "TEXT"],
        ["material_fingerprint", "TEXT"],
      ]) {
        try {
          db.exec(`ALTER TABLE prepared_action_packets ADD COLUMN ${col} ${typ};`);
        } catch {
          /* exists */
        }
      }

      db.exec(`
        CREATE TABLE IF NOT EXISTS provider_revenue_records (
          record_id TEXT PRIMARY KEY,
          provider_id TEXT NOT NULL,
          stable_key TEXT NOT NULL,
          period TEXT NOT NULL,
          amount REAL,
          currency TEXT,
          data_class TEXT NOT NULL,
          validation_status TEXT NOT NULL,
          freshness TEXT NOT NULL,
          fetched_at TEXT NOT NULL,
          revised_at TEXT,
          is_current INTEGER NOT NULL DEFAULT 1,
          account_label TEXT,
          detail_json TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE UNIQUE INDEX IF NOT EXISTS idx_provider_rev_stable
          ON provider_revenue_records (provider_id, stable_key);

        CREATE INDEX IF NOT EXISTS idx_provider_rev_period
          ON provider_revenue_records (provider_id, period, is_current);

        CREATE TABLE IF NOT EXISTS report_snapshots (
          snapshot_id TEXT PRIMARY KEY,
          report_id TEXT NOT NULL,
          report_type TEXT NOT NULL,
          period TEXT NOT NULL,
          created_at TEXT NOT NULL,
          data_as_of TEXT NOT NULL,
          source_summary_json TEXT,
          result_json TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_report_snapshots_type
          ON report_snapshots (report_type, created_at);
      `);
    },
  },
  {
    version: 8,
    name: "008_chat_requests",
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS chat_requests (
          request_id TEXT PRIMARY KEY,
          client_request_id TEXT NOT NULL,
          thread_id TEXT NOT NULL,
          user_message_id TEXT,
          assistant_message_id TEXT,
          route_kind TEXT,
          state TEXT NOT NULL,
          attempt_count INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          terminal_at TEXT,
          last_error_code TEXT,
          last_error TEXT,
          message_bind_hash TEXT NOT NULL,
          retry_class TEXT NOT NULL DEFAULT 'NONE',
          tenant_bind_key TEXT NOT NULL DEFAULT '',
          route_class TEXT,
          lact_request_id TEXT
        );

        CREATE UNIQUE INDEX IF NOT EXISTS idx_chat_requests_client_id
          ON chat_requests (client_request_id);

        CREATE INDEX IF NOT EXISTS idx_chat_requests_state
          ON chat_requests (state, updated_at);

        CREATE INDEX IF NOT EXISTS idx_chat_requests_thread
          ON chat_requests (thread_id, created_at);
      `);
    },
  },
  {
    version: 9,
    name: "009_wake_intents",
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS wake_intents (
          id TEXT PRIMARY KEY,
          event_id TEXT NOT NULL,
          event_type TEXT NOT NULL,
          resource_type TEXT NOT NULL,
          resource_id TEXT NOT NULL,
          dedupe_key TEXT NOT NULL,
          payload TEXT NOT NULL DEFAULT '{}',
          tenant_bind_key TEXT NOT NULL,
          target_key TEXT NOT NULL,
          state TEXT NOT NULL,
          attempt_count INTEGER NOT NULL DEFAULT 0,
          claim_token TEXT,
          claim_owner_instance_id TEXT,
          claim_expires_at TEXT,
          coalesce_count INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          claimed_at TEXT,
          completed_at TEXT,
          last_error TEXT,
          result_ref TEXT
        );

        CREATE UNIQUE INDEX IF NOT EXISTS idx_wake_intents_dedupe
          ON wake_intents (dedupe_key);

        CREATE UNIQUE INDEX IF NOT EXISTS idx_wake_intents_event_id
          ON wake_intents (event_id);

        CREATE INDEX IF NOT EXISTS idx_wake_intents_state
          ON wake_intents (state, created_at, id);

        CREATE INDEX IF NOT EXISTS idx_wake_intents_target_active
          ON wake_intents (target_key, state, claim_expires_at);

        CREATE TABLE IF NOT EXISTS wake_evaluation_results (
          event_id TEXT PRIMARY KEY,
          wake_intent_id TEXT NOT NULL,
          result_json TEXT NOT NULL,
          completed_at TEXT NOT NULL,
          tenant_bind_key TEXT NOT NULL,
          target_key TEXT NOT NULL
        );
      `);
    },
  },
  {
    version: 10,
    name: "010_chat_threads_new_chat_archive",
    up(db) {
      // Roadmap #10 Slice-1 — USER/OPS metadata + active USER pointer.
      // Additive only. Never rename cc_chat_primary. Never rewrite messages.
      // Synthetic fixtures may jump from schema_migrations=8 without v4 tables —
      // create the base chat_threads shape before ALTER/backfill.
      db.exec(`
        CREATE TABLE IF NOT EXISTS chat_threads (
          thread_id TEXT PRIMARY KEY,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS chat_messages (
          message_id TEXT PRIMARY KEY,
          thread_id TEXT NOT NULL,
          role TEXT NOT NULL,
          content TEXT NOT NULL,
          meta_json TEXT,
          created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_chat_messages_thread
          ON chat_messages (thread_id, created_at);
      `);

      for (const [col, typ] of [
        ["status", "TEXT"],
        ["thread_kind", "TEXT"],
        ["title", "TEXT"],
        ["archived_at", "TEXT"],
        ["archived_reason", "TEXT"],
        ["tenant_bind_key", "TEXT"],
      ]) {
        try {
          db.exec(`ALTER TABLE chat_threads ADD COLUMN ${col} ${typ};`);
        } catch {
          /* exists */
        }
      }

      db.exec(`
        CREATE TABLE IF NOT EXISTS chat_active_pointers (
          tenant_bind_key TEXT NOT NULL PRIMARY KEY,
          thread_id TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_chat_threads_kind_status
          ON chat_threads (thread_kind, status, updated_at);

        CREATE INDEX IF NOT EXISTS idx_chat_threads_tenant_kind_status
          ON chat_threads (tenant_bind_key, thread_kind, status, updated_at);
      `);

      const now = new Date().toISOString();
      const legacyBind = "LEGACY_UNBOUND:";

      // Ensure legacy primary exists (pre-v4 installs may have skipped it).
      const primary = db
        .prepare("SELECT thread_id FROM chat_threads WHERE thread_id = ?")
        .get("cc_chat_primary");
      if (!primary) {
        db.prepare(
          `INSERT INTO chat_threads (
             thread_id, created_at, updated_at, status, thread_kind, title,
             archived_at, archived_reason, tenant_bind_key
           ) VALUES (?, ?, ?, 'ACTIVE', 'USER', ?, NULL, NULL, ?)`,
        ).run(
          "cc_chat_primary",
          now,
          now,
          "Primary chat (legacy)",
          legacyBind,
        );
      }

      // Backfill all existing thread rows as USER + ACTIVE + legacy bind.
      // Do not invent ARCHIVED here — New Chat owns archive transitions.
      db.prepare(
        `UPDATE chat_threads
         SET status = COALESCE(NULLIF(TRIM(status), ''), 'ACTIVE'),
             thread_kind = COALESCE(NULLIF(TRIM(thread_kind), ''), 'USER'),
             tenant_bind_key = COALESCE(NULLIF(tenant_bind_key, ''), ?),
             title = CASE
               WHEN thread_id = 'cc_chat_primary'
                 AND (title IS NULL OR TRIM(title) = '')
               THEN 'Primary chat (legacy)'
               ELSE title
             END
         WHERE thread_id != 'cc_chat_ops'`,
      ).run(legacyBind);

      // Server-owned OPS thread — never a USER Sessions rail entry.
      const ops = db
        .prepare("SELECT thread_id FROM chat_threads WHERE thread_id = ?")
        .get("cc_chat_ops");
      if (!ops) {
        db.prepare(
          `INSERT INTO chat_threads (
             thread_id, created_at, updated_at, status, thread_kind, title,
             archived_at, archived_reason, tenant_bind_key
           ) VALUES (?, ?, ?, 'ACTIVE', 'OPS', ?, NULL, NULL, ?)`,
        ).run("cc_chat_ops", now, now, "Control Center OPS diagnostics", legacyBind);
      } else {
        db.prepare(
          `UPDATE chat_threads
           SET thread_kind = 'OPS',
               status = COALESCE(NULLIF(TRIM(status), ''), 'ACTIVE'),
               tenant_bind_key = COALESCE(NULLIF(tenant_bind_key, ''), ?),
               title = COALESCE(NULLIF(TRIM(title), ''), 'Control Center OPS diagnostics')
           WHERE thread_id = 'cc_chat_ops'`,
        ).run(legacyBind);
      }

      // Active USER pointer → legacy primary (idempotent).
      const ptr = db
        .prepare(
          "SELECT thread_id FROM chat_active_pointers WHERE tenant_bind_key = ?",
        )
        .get(legacyBind);
      if (!ptr) {
        db.prepare(
          `INSERT INTO chat_active_pointers (tenant_bind_key, thread_id, updated_at)
           VALUES (?, 'cc_chat_primary', ?)`,
        ).run(legacyBind, now);
      }
    },
  },
  {
    version: 11,
    name: "011_income_experiments",
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS income_experiments (
          experiment_id TEXT PRIMARY KEY,
          kind TEXT NOT NULL,
          title TEXT NOT NULL,
          avenue TEXT NOT NULL,
          ref_url TEXT,
          started_on TEXT NOT NULL,
          check_on TEXT NOT NULL,
          status TEXT NOT NULL,
          decision TEXT,
          decision_notes TEXT,
          decided_at TEXT,
          metrics_json TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_income_experiments_status_check
          ON income_experiments (status, check_on);
      `);
    },
  },
  {
    version: 12,
    name: "012_chat_threads_shelf_trash",
    up(db) {
      // Conversations sidebar: Archive (shelved_at) hides a finished chat from the main list;
      // Delete (trashed_at) puts it in the trash for 30 days. Additive only; no message is touched.
      for (const col of ["shelved_at", "trashed_at"]) {
        try {
          db.exec(`ALTER TABLE chat_threads ADD COLUMN ${col} TEXT;`);
        } catch {
          /* exists, or the table is not there in a synthetic fixture */
        }
      }
    },
  },

  {
    version: 13,
    name: "013_chat_files",
    up(db) {
      // Files attached in Rick Chat. The bytes live on disk under the data folder (chat-files/<file_id>); this row is
      // who owns it and what it is. Additive only.
      db.exec(`
        CREATE TABLE IF NOT EXISTS chat_files (
          file_id TEXT PRIMARY KEY,
          tenant_bind_key TEXT NOT NULL,
          name TEXT NOT NULL,
          ext TEXT NOT NULL,
          mime TEXT NOT NULL,
          kind TEXT NOT NULL,
          size_bytes INTEGER NOT NULL,
          sha256 TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_chat_files_tenant
          ON chat_files (tenant_bind_key, created_at);
      `);
    },
  },

  {
    version: 14,
    name: "014_chat_jobs",
    up(db) {
      // Jobs sidebar: a job is a named, repo-backed lane with its own thread
      // and its own note log. Deliberately separate from chat_threads'
      // USER/OPS ACTIVE-pointer lifecycle (never archived, never pointed at
      // by chat_active_pointers) so switching jobs cannot trip the single
      // active-thread guards that protect the USER chat.
      db.exec(`
        CREATE TABLE IF NOT EXISTS chat_jobs (
          job_id TEXT PRIMARY KEY,
          tenant_bind_key TEXT NOT NULL,
          name TEXT NOT NULL,
          slug TEXT NOT NULL,
          thread_id TEXT NOT NULL,
          repo_path TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'OPEN',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_chat_jobs_tenant
          ON chat_jobs (tenant_bind_key, status, created_at);
        CREATE UNIQUE INDEX IF NOT EXISTS idx_chat_jobs_tenant_slug
          ON chat_jobs (tenant_bind_key, slug);

        CREATE TABLE IF NOT EXISTS chat_job_notes (
          note_id TEXT PRIMARY KEY,
          job_id TEXT NOT NULL,
          role TEXT NOT NULL DEFAULT 'note',
          content TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_chat_job_notes_job
          ON chat_job_notes (job_id, created_at);
      `);
    },
  },

  {
    version: 15,
    name: "015_chat_jobs_source_thread",
    up(db) {
      // Chat → Jobs auto-lane: which main chat thread (if any) a job was started from, so the chat can show
      // "Job: <name>" and the job can show "started from your chat conversation". Nullable: a job made from the
      // Jobs page's own "+ New Job" form (or any job created before this migration) has no source thread.
      // Additive only; never reuses/overwrites an older job for the same thread (see findLatestJobForSourceThread).
      db.exec(`
        ALTER TABLE chat_jobs ADD COLUMN source_chat_thread_id TEXT;
        CREATE INDEX IF NOT EXISTS idx_chat_jobs_source_thread
          ON chat_jobs (source_chat_thread_id, created_at);
      `);
    },
  },

  {
    version: 16,
    name: "016_assistant_memory_and_reminders",
    up(db) {
      // Durable memory across chat threads (Morty had it since 2026-12-20; Rick gets it 2026-12-22, missing tools item 8):
      // a fact saved in one conversation is visible in a brand-new one. Per tenant_bind_key; one owner, not a notes system.
      // The reminders table comes along for parity with Morty's lib/assistant-memory.js (no delivery loop yet).
      db.exec(`
        CREATE TABLE IF NOT EXISTS assistant_memory (
          memory_id TEXT PRIMARY KEY,
          tenant_bind_key TEXT NOT NULL,
          content TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_assistant_memory_tenant
          ON assistant_memory (tenant_bind_key, created_at);

        CREATE TABLE IF NOT EXISTS assistant_reminders (
          reminder_id TEXT PRIMARY KEY,
          tenant_bind_key TEXT NOT NULL,
          message TEXT NOT NULL,
          due_at TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'PENDING',
          created_at TEXT NOT NULL,
          sent_at TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_assistant_reminders_due
          ON assistant_reminders (status, due_at);
      `);
    },
  },
  {
    version: 17,
    name: "017_project_memory",
    up(db) {
      // Notes tied to one project folder (Michael, 2026-12-22, missing tools item 8): decisions, conventions, gotchas and
      // todos the assistant saves while working, shown again whenever that folder comes up. project_key is the real path,
      // lower-cased, so every spelling of the folder finds the same notes. Per tenant_bind_key like assistant_memory.
      db.exec(`
        CREATE TABLE IF NOT EXISTS project_memory (
          memory_id TEXT PRIMARY KEY,
          tenant_bind_key TEXT NOT NULL,
          project_key TEXT NOT NULL,
          folder TEXT NOT NULL,
          kind TEXT NOT NULL DEFAULT 'fact',
          content TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_project_memory_project
          ON project_memory (tenant_bind_key, project_key, created_at);
      `);
    },
  },

  {
    version: 18,
    name: "018_model_escalations",
    up(db) {
      // ask_stronger_model ledger (Michael, 2026-12-23, missing tools item 9): one row per ask, also the daily budget.
      db.exec(`
        CREATE TABLE IF NOT EXISTS model_escalations (
          escalation_id TEXT PRIMARY KEY,
          tenant_bind_key TEXT NOT NULL DEFAULT '',
          caller TEXT NOT NULL DEFAULT '',
          at TEXT NOT NULL,
          model TEXT NOT NULL DEFAULT '',
          question TEXT NOT NULL DEFAULT '',
          prompt_tokens INTEGER NOT NULL DEFAULT 0,
          completion_tokens INTEGER NOT NULL DEFAULT 0,
          ok INTEGER NOT NULL DEFAULT 0,
          error TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_model_escalations_at ON model_escalations (at);
      `);
    },
  },
];
