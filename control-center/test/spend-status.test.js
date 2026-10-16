import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { readSpendStatus, spendStatusRow } from "../lib/spend-status.js";

test("Health spend row reads the doctor's file and says when the cap stopped Rick", () => {
  const f = path.join(mkdtempSync(path.join(tmpdir(), "spend-")), "STATUS.json");
  assert.match(spendStatusRow(readSpendStatus(f)), /Not reported yet/);
  writeFileSync(f, JSON.stringify({ estimatedUsd: 12.5, capUsd: 45, launches: 25, reached: false }));
  assert.equal(spendStatusRow(readSpendStatus(f)), "about $12.50 of $45.00 (estimate, 25 launches)");
  writeFileSync(f, JSON.stringify({ estimatedUsd: 45, capUsd: 45, launches: 90, reached: true }));
  assert.match(spendStatusRow(readSpendStatus(f)), /^STOPPED: cap reached/);
});
