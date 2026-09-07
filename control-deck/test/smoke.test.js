import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import { withTestServer, httpRequest } from "./helpers.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("smoke", () => {
  it("CONTROL DECK RUNS LOCALLY and serves overview after setup", async () => {
    await withTestServer(async ({ base, token }) => {
      const health = await httpRequest(base, "GET", "/api/analytics/health", {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(health.status, 200);

      const login = await httpRequest(base, "GET", "/login");
      assert.equal(login.status, 200);
      assert.match(login.body, /Sign in|password/i);

      const manifest = await httpRequest(base, "GET", "/manifest.webmanifest");
      assert.equal(manifest.status, 200);
      assert.match(manifest.body, /Control Deck/);

      const sw = await httpRequest(base, "GET", "/sw.js");
      assert.equal(sw.status, 200);
      assert.match(sw.body, /Never cache HTML/i);
    });
  });

  it("migrations apply to fresh database", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "cd-mig-"));
    try {
      const script = `
        process.env.CONTROL_DECK_DATA_DIR = ${JSON.stringify(dir)};
        import { runMigrations, getSchemaVersion, closeDb } from ${JSON.stringify(pathToFileURL(path.join(ROOT, "lib/db.js")).href)};
        const r = runMigrations();
        if (r.to < 1) throw new Error('no migrations');
        if (getSchemaVersion() !== r.to) throw new Error('version mismatch');
        // idempotent second run
        const r2 = runMigrations();
        if (r2.applied.length !== 0) throw new Error('not idempotent');
        closeDb();
      `;
      const res = spawnSync(process.execPath, ["--input-type=module", "-e", script], {
        cwd: ROOT,
        encoding: "utf8",
      });
      assert.equal(res.status, 0, res.stderr);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("Rick offline still leaves business API up", async () => {
    await withTestServer(
      async ({ base, token }) => {
        const biz = await httpRequest(base, "GET", "/api/analytics/businesses", {
          headers: { Authorization: `Bearer ${token}` },
        });
        assert.equal(biz.status, 200);
        assert.ok(biz.json.businesses.length >= 1);
      },
      { rickRoot: "/tmp/rick-does-not-exist-cd-test" },
    );
  });
});
