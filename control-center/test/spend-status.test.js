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
import { homePayload } from "../lib/app-api.js";
import { spendPanel } from "../lib/modern-home.js";
import { withTestServer, httpRequest, login } from "./helpers.js";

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

test("the phone Home payload carries the same spend text", () => {
  const f = bucketsFile();
  const home = homePayload({ RICK_SPEND_BUCKETS: f, HERMES_HOME: "/tmp/rick-no-such-hermes" });
  assert.match(home.spend, /Free credit: about \$7\.00/);
  assert.match(home.spend, /Grok Bot 0%/);
});

test("the Spend tile: one meter per bucket, an estimate label, and the stop message when launches are stopped", () => {
  const ok = spendPanel({ RICK_SPEND_BUCKETS: bucketsFile() });
  assert.equal((ok.match(/<progress /g) || []).length, 3);
  assert.match(ok, /Cursor spend <small>estimate<\/small>/);
  assert.match(ok, /asks you for a fresh reading at 70% of a bucket .* stops launching at 90%/);
  assert.doesNotMatch(ok, /Launches stopped/);
  const hot = spendPanel({ RICK_SPEND_BUCKETS: bucketsFile({ buckets: BUCKETS.buckets.map((b) => (b.id === "other_models" ? { ...b, pct: 92 } : b)), blocked: { code: "BUCKET_AT_STOP", reason: "Other Models is at 92%" } }) });
  assert.match(hot, /Launches stopped: Other Models is at 92%/);
  assert.match(hot, /value="92"/);
  assert.match(spendPanel({ RICK_SPEND_BUCKETS: "/nonexistent/BUCKETS.json" }), /no reading yet/);
  const asked = spendPanel({ RICK_SPEND_BUCKETS: bucketsFile({ ask: { code: "BUCKET_HIGH", reason: "Other Models is estimated at 75%. Please send a fresh Cursor dashboard reading" } }) });
  assert.match(asked, /<p class="spend-ask">Fresh reading needed: Other Models is estimated at 75%/);
  assert.doesNotMatch(asked, /Launches stopped/);
});

test("the real Home page shows the tile", async () => {
  const f = bucketsFile();
  await withTestServer(
    async ({ base }) => {
      const { cookie } = await login(base);
      const home = await httpRequest(base, "GET", "/", { headers: { cookie } });
      assert.equal(home.status, 200);
      assert.match(home.body, /<section class="panel spend"/);
      assert.match(home.body, /Cursor spend <small>estimate<\/small>/);
      assert.match(home.body, /Other Models/);
      const css = await httpRequest(base, "GET", "/home.css", { headers: { cookie } });
      assert.match(css.body, /"kpis kpis kpis"\s+"spend spend spend"/);
    },
    { serverEnv: { RICK_SPEND_BUCKETS: f } },
  );
});

test("the Spend tile shows both numbers for a bucket: Rick's estimate and what Michael's dashboard said (2026-10-18: estimate 6% while the dashboard said 48%)", () => {
  const f = bucketsFile({ buckets: [{ id: "cursor_models", label: "Cursor Models", pct: 1, readingPct: 1 }, { id: "other_models", label: "Other Models", pct: 52.1, readingPct: 48 }] });
  const text = spendBucketLines(readSpendBuckets(f)).join("\n");
  assert.match(text, /Cursor Models 1% \(dashboard\)/);
  assert.match(text, /Other Models 52\.1% \(estimate; dashboard said 48%\)/);
});
