/**
 * Ordered migrations — idempotent via schema_migrations table.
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

        CREATE TABLE IF NOT EXISTS businesses (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          type TEXT NOT NULL DEFAULT 'store',
          rick_entity_id TEXT,
          brand_group_id TEXT,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS platform_connections (
          platform TEXT PRIMARY KEY,
          status TEXT NOT NULL,
          data_mode TEXT NOT NULL DEFAULT 'UNAVAILABLE',
          last_attempt TEXT,
          last_success TEXT,
          freshness TEXT,
          last_error TEXT,
          records_received INTEGER DEFAULT 0,
          detail TEXT
        );

        CREATE TABLE IF NOT EXISTS sales (
          id TEXT PRIMARY KEY,
          business_id TEXT NOT NULL,
          platform TEXT NOT NULL,
          date TEXT NOT NULL,
          orders REAL,
          units REAL,
          revenue_cents INTEGER,
          fees_cents INTEGER,
          fulfillment_cents INTEGER,
          refunds_cents INTEGER,
          source TEXT NOT NULL,
          source_ref TEXT NOT NULL UNIQUE,
          upstream_source TEXT,
          upstream_record_id TEXT,
          retrieved_at TEXT,
          product_id TEXT,
          campaign_id TEXT,
          content_id TEXT
        );

        CREATE TABLE IF NOT EXISTS content_metrics (
          id TEXT PRIMARY KEY,
          business_id TEXT NOT NULL,
          platform TEXT NOT NULL,
          content_id TEXT,
          date TEXT NOT NULL,
          views REAL,
          watch_time REAL,
          engagement REAL,
          followers_gained REAL,
          creator_revenue_cents INTEGER,
          source TEXT NOT NULL,
          source_ref TEXT NOT NULL UNIQUE,
          upstream_source TEXT,
          retrieved_at TEXT,
          published_at TEXT
        );

        CREATE TABLE IF NOT EXISTS ad_campaigns (
          id TEXT PRIMARY KEY,
          business_id TEXT NOT NULL,
          platform TEXT NOT NULL,
          name TEXT,
          status TEXT,
          date TEXT NOT NULL,
          spend_cents INTEGER,
          impressions REAL,
          clicks REAL,
          conversions REAL,
          attributed_revenue_cents INTEGER,
          source TEXT NOT NULL,
          source_ref TEXT NOT NULL UNIQUE,
          upstream_source TEXT,
          retrieved_at TEXT,
          campaign_id TEXT
        );

        CREATE TABLE IF NOT EXISTS goals (
          id TEXT PRIMARY KEY,
          business_id TEXT NOT NULL,
          metric_name TEXT NOT NULL,
          target_value REAL NOT NULL,
          period_start TEXT NOT NULL,
          period_end TEXT NOT NULL,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS sync_runs (
          id TEXT PRIMARY KEY,
          kind TEXT NOT NULL,
          started_at TEXT NOT NULL,
          finished_at TEXT,
          ok INTEGER NOT NULL,
          records_received INTEGER DEFAULT 0,
          records_written INTEGER DEFAULT 0,
          records_rejected INTEGER DEFAULT 0,
          errors TEXT,
          duration_ms INTEGER
        );

        CREATE TABLE IF NOT EXISTS system_events (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          kind TEXT NOT NULL,
          detail TEXT,
          at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS security_events (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          kind TEXT NOT NULL,
          detail TEXT,
          at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS licenses (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          status TEXT NOT NULL,
          trial_started_at TEXT,
          license_key TEXT,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS rick_cache (
          key TEXT PRIMARY KEY,
          payload TEXT NOT NULL,
          fetched_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS login_attempts (
          ip TEXT PRIMARY KEY,
          failures INTEGER NOT NULL DEFAULT 0,
          locked_until TEXT
        );
      `);
    },
  },
  {
    version: 2,
    name: "002_creator_manual_imports",
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS creator_metrics (
          id TEXT PRIMARY KEY,
          business_id TEXT NOT NULL,
          platform TEXT NOT NULL,
          date TEXT NOT NULL,
          followers REAL,
          subscribers REAL,
          creator_revenue_cents INTEGER,
          source TEXT NOT NULL,
          source_ref TEXT NOT NULL UNIQUE,
          upstream_source TEXT,
          retrieved_at TEXT
        );

        CREATE TABLE IF NOT EXISTS manual_metrics (
          id TEXT PRIMARY KEY,
          business_id TEXT NOT NULL,
          metric_name TEXT NOT NULL,
          value REAL,
          unit TEXT,
          period_start TEXT NOT NULL,
          period_end TEXT NOT NULL,
          note TEXT,
          source TEXT NOT NULL DEFAULT 'MANUAL',
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS imports (
          id TEXT PRIMARY KEY,
          platform TEXT NOT NULL,
          filename TEXT,
          status TEXT NOT NULL,
          records_received INTEGER DEFAULT 0,
          records_written INTEGER DEFAULT 0,
          records_rejected INTEGER DEFAULT 0,
          created_at TEXT NOT NULL,
          detail TEXT
        );
      `);
    },
  },
  {
    version: 3,
    name: "003_live_read_connectors",
    up(db) {
      const cols = db
        .prepare(`PRAGMA table_info(platform_connections)`)
        .all()
        .map((c) => c.name);
      const add = (name, ddl) => {
        if (!cols.includes(name)) db.exec(`ALTER TABLE platform_connections ADD COLUMN ${ddl}`);
      };
      add("live_verified", "live_verified INTEGER DEFAULT 0");
      add("account_id", "account_id TEXT");
      add("records_accepted", "records_accepted INTEGER DEFAULT 0");
      add("records_rejected", "records_rejected INTEGER DEFAULT 0");
      add("records_duplicate", "records_duplicate INTEGER DEFAULT 0");
      add("cursor", "cursor TEXT");
      add("last_error_code", "last_error_code TEXT");

      db.exec(`
        CREATE TABLE IF NOT EXISTS source_observations (
          id TEXT PRIMARY KEY,
          platform TEXT NOT NULL,
          source_ref TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'ACTIVE',
          payload TEXT,
          retrieved_at TEXT NOT NULL,
          data_mode TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_source_obs_ref ON source_observations(source_ref);
        CREATE TABLE IF NOT EXISTS sync_cursors (
          platform TEXT PRIMARY KEY,
          cursor TEXT,
          updated_at TEXT NOT NULL
        );
      `);
    },
  },
];
