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

import { readSpendBuckets, spendBucketLines } from "../lib/spend-status.js";

const BUCKETS = {
  asOf: "2026-10-18T00:18:00Z",
  ageHours: 3.2,
  label: "estimate",
  realSpendUsdAtReading: 41,
  credit: { totalUsd: 50, leftAtReadingUsd: 9, leftEstUsd: 7, expires: "2026-10-20T14:03:00Z", exhausted: false },
  buckets: [
    { id: "cursor_models", label: "Cursor Models", pct: 0 },
    { id: "other_models", label: "Other Models", pct: 0 },
    { id: "grok_bot", label: "Grok Bot", pct: 0 },
  ],
  onDemand: { usedUsd: 0, limitUsd: 20 },
  blocked: null,
  summary: "x",
};

function bucketsFile(extra = {}) {
  const f = path.join(mkdtempSync(path.join(tmpdir(), "buckets-")), "BUCKETS.json");
  writeFileSync(f, JSON.stringify({ ...BUCKETS, ...extra }));
  return f;
}

test("the spend lines say credit, the three buckets, on-demand, the real figure and that later launches are estimates", () => {
  const lines = spendBucketLines(readSpendBuckets(bucketsFile()));
  const text = lines.join("\n");
  assert.match(text, /Free credit: about \$7\.00 left of \$50\.00 \(estimate\)/);
  assert.match(text, /Pro\+ included usage, estimated \(ask at 70%, stop at 90%\): Cursor Models 0% · Other Models 0% · Grok Bot 0%/);
  assert.match(text, /On-demand: \$0\.00 of \$20\.00 hard limit/);
  assert.match(text, /Real spend at the last reading: \$41\.00/);
  assert.match(text, /later launches are estimates/);
  assert.doesNotMatch(text, /STOPPED/);
});

test("when launches are stopped the first line says why; no file says there is no reading", () => {
  const stopped = spendBucketLines(readSpendBuckets(bucketsFile({ blocked: { code: "BUCKET_AT_STOP", reason: "Other Models is at 91% of the Pro+ included usage" } })));
  assert.match(stopped[0], /^STOPPED: Other Models is at 91%/);
  assert.match(spendBucketLines(readSpendBuckets("/nonexistent/BUCKETS.json"))[0], /No Cursor usage reading yet/);
  const asked = spendBucketLines(readSpendBuckets(bucketsFile({ ask: { code: "READING_OLD", reason: "the last Cursor usage reading is 8 days old (more than 7). Please send a fresh dashboard reading" } })));
  assert.match(asked[0], /^FRESH READING NEEDED: the last Cursor usage reading is 8 days old/);
  assert.doesNotMatch(asked.join("\n"), /STOPPED/);
});

test("the Spend tile shows both numbers for a bucket: Rick's estimate and what Michael's dashboard said (2026-10-18: estimate 6% while the dashboard said 48%)", () => {
  const f = bucketsFile({ buckets: [{ id: "cursor_models", label: "Cursor Models", pct: 1, readingPct: 1 }, { id: "other_models", label: "Other Models", pct: 52.1, readingPct: 48 }] });
  const text = spendBucketLines(readSpendBuckets(f)).join("\n");
  assert.match(text, /Cursor Models 1% \(dashboard\)/);
  assert.match(text, /Other Models 52\.1% \(estimate; dashboard said 48%\)/);
});
