# Migrations

## Runner

`lib/db.js` → `runMigrations()`:

1. Ensure `schema_migrations` table
2. Select pending ordered migrations (`version > current`)
3. **Backup** DB before applying (`app.backup.migrate.<ts>.db`)
4. Apply each migration in a transaction; record version

## Commands

```bash
npm run migrate
# or
node scripts/migrate.js
```

## Idempotency

Re-running migrations applies zero pending versions when already current. Table DDL uses `IF NOT EXISTS`.

## Rollback

Stage 1 strategy: restore from pre-migrate backup file. Down migrations are not auto-applied (SQLite file restore is the supported rollback).

## Versions

| Version | Name | Notes |
|---------|------|-------|
| 1 | `001_initial` | Core business + security + rick_cache tables |
| 2 | `002_creator_manual_imports` | creator_metrics, manual_metrics, imports |

## Tests

See `test/migration.test.js` and `test/smoke.test.js`.
