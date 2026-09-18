#!/usr/bin/env npx tsx
/**
 * Night Shift leftover fixture hygiene smoke (Phase 7).
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  cleanupLeftoverFixtureDirs,
  listLeftoverFixtureDirs,
} from "../src/lib/rick-night-shift/fixture-hygiene";

let passed = 0;
function ok(msg: string) {
  passed++;
  console.log(`ok  ${msg}`);
}

function main() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ns-fix-"));
  fs.mkdirSync(path.join(root, "fixture-audit-stage"));
  fs.mkdirSync(path.join(root, "fixture-pass-stage"));
  fs.mkdirSync(path.join(root, "rick-tenant-isolation-verification-stage1"));
  fs.writeFileSync(
    path.join(root, "rick-tenant-isolation-verification-stage1", "AUDIT.json"),
    "{}",
  );

  const found = listLeftoverFixtureDirs(root);
  assert.equal(found.length, 2);
  ok("lists only leftover fixture dirs");

  const dry = cleanupLeftoverFixtureDirs({ auditsRoot: root, dryRun: true });
  assert.equal(dry.removed.length, 0);
  assert.ok(fs.existsSync(path.join(root, "fixture-audit-stage")));
  ok("dry-run removes nothing");

  const live = cleanupLeftoverFixtureDirs({ auditsRoot: root, dryRun: false });
  assert.equal(live.removed.length, 2);
  assert.ok(!fs.existsSync(path.join(root, "fixture-audit-stage")));
  assert.ok(!fs.existsSync(path.join(root, "fixture-pass-stage")));
  assert.ok(
    fs.existsSync(
      path.join(root, "rick-tenant-isolation-verification-stage1", "AUDIT.json"),
    ),
  );
  ok("removes leftovers; preserves durable stage audit");

  // Live workspace cleanup (safe names only)
  const ws = cleanupLeftoverFixtureDirs({
    auditsRoot: path.resolve(".hermes/development/audits"),
    dryRun: false,
  });
  ok(
    `workspace leftover cleanup found=${ws.found.length} removed=${ws.removed.length}`,
  );

  fs.rmSync(root, { recursive: true, force: true });
  console.log(`\n=== night-shift fixture-hygiene smoke PASS (${passed}) ===`);
  console.log("FLAKE_CLEANUP_FIXTURE_DIRS = PASS");
}

main();
