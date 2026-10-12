/**
 * Break an entry import, confirm the alert, and confirm rollback.
 * This finishes immediately. The live loop repeats the same check within 10 minutes.
 */
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { rollbackInstall, runInstallSmoke, snapshotInstall } from "./rick-install-smoke.mjs";

test("a broken import alerts and rolls back", () => {
  const root = mkdtempSync(path.join(tmpdir(), "rick-smoke-"));
  const install = path.join(root, "install");
  const snapshot = path.join(root, "last-good");
  mkdirSync(install, { recursive: true });
  writeFileSync(path.join(install, "entry.js"), "export const ok = true;\n");
  snapshotInstall(install, snapshot);
  writeFileSync(path.join(install, "entry.js"), "import './missing.js';\n");
  const alerts = [];
  const started = Date.now();
  const result = runInstallSmoke({
    installDir: install,
    snapshotDir: snapshot,
    alert: (message) => alerts.push(message),
    check: () => [{ file: "entry.js", line: "Error: Cannot find module './missing.js'" }],
  });
  assert.equal(result.ok, false);
  assert.equal(result.rolledBack, true);
  assert.equal(alerts.length, 1);
  assert.match(alerts[0], /rolled back/);
  assert.match(readFileSync(path.join(install, "entry.js"), "utf8"), /ok = true/);
  assert.ok(Date.now() - started < 10 * 60 * 1000);
  console.log("INSTALL_SMOKE_DRILL=PASS");
});

test("rollback restores a snapshot over a broken tree", () => {
  const root = mkdtempSync(path.join(tmpdir(), "rick-rollback-"));
  const install = path.join(root, "install");
  const snapshot = path.join(root, "last-good");
  mkdirSync(install, { recursive: true });
  writeFileSync(path.join(install, "a.txt"), "good\n");
  snapshotInstall(install, snapshot);
  writeFileSync(path.join(install, "a.txt"), "bad\n");
  assert.equal(rollbackInstall(snapshot, install), true);
  assert.equal(readFileSync(path.join(install, "a.txt"), "utf8"), "good\n");
});
