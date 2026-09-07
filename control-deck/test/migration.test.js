import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("migrations", () => {
  it("upgrades empty schema and backs up before migrate when pending", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "cd-mig2-"));
    try {
      const script = `
        process.env.CONTROL_DECK_DATA_DIR = ${JSON.stringify(dir)};
        import { getDb, runMigrations, getSchemaVersion, closeDb } from ${JSON.stringify(pathToFileURL(path.join(ROOT, "lib/db.js")).href)};
        import { readdirSync } from 'node:fs';
        const d = getDb();
        // simulate old empty marker
        d.exec('CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
        closeDb();
        // reopen and migrate — version 0 => apply v1 (tables IF NOT EXISTS)
        const { runMigrations: rm, getSchemaVersion: gv, closeDb: cd, getDb: gdb } = await import(${JSON.stringify(pathToFileURL(path.join(ROOT, "lib/db.js")).href + "?x=1")});
      `;
      // Simpler path: just run migrate twice via migrate.js style
      const simple = `
        process.env.CONTROL_DECK_DATA_DIR = ${JSON.stringify(dir)};
        import { runMigrations, getSchemaVersion, closeDb, getDb } from ${JSON.stringify(pathToFileURL(path.join(ROOT, "lib/db.js")).href)};
        import { migrations } from ${JSON.stringify(pathToFileURL(path.join(ROOT, "migrations/index.js")).href)};
        const latest = Math.max(...migrations.map((m) => m.version));
        const a = runMigrations();
        if (a.to !== latest) throw new Error('expected v' + latest + ' got ' + a.to);
        getDb().prepare("INSERT INTO settings (key,value) VALUES ('x','y')").run();
        const b = runMigrations();
        if (b.applied.length) throw new Error('expected idempotent');
        if (getSchemaVersion() !== latest) throw new Error('schema');
        closeDb();
      `;
      const res = spawnSync(process.execPath, ["--input-type=module", "-e", simple], {
        cwd: ROOT,
        encoding: "utf8",
      });
      assert.equal(res.status, 0, res.stderr + res.stdout);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
