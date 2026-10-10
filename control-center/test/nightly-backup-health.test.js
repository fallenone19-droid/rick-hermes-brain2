/**
 * Health shows last nightly backup from whitelist status file.
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { withTestServer, httpRequest, login } from "./helpers.js";

describe("control-center Health last backup", () => {
  let tmp;
  let prevHermes;

  before(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cc-backup-health-"));
    prevHermes = process.env.HERMES_HOME;
    process.env.HERMES_HOME = tmp;
    const dir = path.join(tmp, "rick-nightly-backup");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, "LAST_STATUS.json"),
      JSON.stringify(
        {
          schemaVersion: 1,
          kind: "rick.nightly_backup.v1",
          ok: true,
          finishedAt: "2026-10-10T20:00:00.000Z",
          stamp: "2026-10-10T20-00-00Z",
          retentionDays: 14,
          secondaryCopied: true,
          restoreDrill: { ok: true },
          envKeyNames: ["OLLAMA_API_KEY"],
        },
        null,
        2,
      ) + "\n",
    );
  });

  after(() => {
    if (prevHermes === undefined) delete process.env.HERMES_HOME;
    else process.env.HERMES_HOME = prevHermes;
  });

  it("renders Last backup row without secret values", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const health = await httpRequest(base, "GET", "/health", {
        headers: { cookie },
      });
      assert.equal(health.status, 200);
      assert.match(health.body, /Last backup/);
      assert.match(health.body, /PASS/);
      assert.match(health.body, /Backup retention/);
      assert.match(health.body, /14 days/);
      assert.doesNotMatch(health.body, /sk-[A-Za-z0-9]{8,}/);
    });
  });
});
