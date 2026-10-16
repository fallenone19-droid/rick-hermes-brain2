import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { runPlatformPolicyPreSubmit } from "./check";
import { listStaleRuleIds, loadPolicyCatalog, resetPolicyCatalogCache } from "./catalog";
import { patchPlatformPolicySkillNote } from "./skill-note";
import { runPlatformPolicyWatch } from "./watch";

test("pre-submit blocks multi-account evasion signal", () => {
  const r = runPlatformPolicyPreSubmit({
    platform: "etsy",
    title: "Neutral planner pack",
    signals: ["multi_account_evade"],
    now: new Date("2026-10-16T12:00:00.000Z"),
  });
  assert.equal(r.status, "BLOCKED");
});

test("pre-submit flags undisclosed AI on KDP", () => {
  const r = runPlatformPolicyPreSubmit({
    platform: "amazon_kdp",
    title: "Activity book",
    usesAiContent: true,
    aiDisclosurePresent: false,
    now: new Date("2026-10-16T12:00:00.000Z"),
  });
  assert.equal(r.status, "REVIEW_REQUIRED");
});

test("pre-submit blocks regulated advice patterns on YouTube", () => {
  const r = runPlatformPolicyPreSubmit({
    platform: "youtube",
    title: "Daily stock pick signals",
    description: "Not investment advice but buy these tickers",
    now: new Date("2026-10-16T12:00:00.000Z"),
  });
  assert.equal(r.status, "BLOCKED");
});

test("watch pass writes state in temp dir", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "pp-watch-"));
  const statePath = path.join(dir, "state.json");
  const report = await runPlatformPolicyWatch({
    mode: "fixture",
    statePath,
    now: new Date("2026-10-16T12:00:00.000Z"),
  });
  assert.equal(report.rulesTotal, loadPolicyCatalog().rules.length);
  assert.ok(readFileSync(statePath, "utf8").includes("michael-rick-platform-policy-watch"));
});

test("skill note patch inserts rule table", () => {
  resetPolicyCatalogCache();
  const dir = mkdtempSync(path.join(tmpdir(), "pp-note-"));
  const notePath = path.join(dir, "platform-policy.md");
  writeFileSync(
    notePath,
    "---\ntitle: test\n---\n\n# Platform policy\n\n## Avenue playbooks\n\n| x |\n",
    "utf8",
  );
  const ok = patchPlatformPolicySkillNote({
    skillNotePath: notePath,
    catalog: loadPolicyCatalog(),
    now: new Date("2026-10-16T12:00:00.000Z"),
    who: "test",
    changeSummary: "unit test",
  });
  assert.equal(ok, true);
  const body = readFileSync(notePath, "utf8");
  assert.ok(body.includes("## Rule catalog (machine-checked)"));
  assert.ok(body.includes("global-no-multi-account-evasion") || body.includes("Never use multiple accounts"));
});

test("stale rules detected when checked date is old", () => {
  const stale = listStaleRuleIds(new Date("2027-02-01T12:00:00.000Z"));
  assert.ok(stale.length >= 1);
});
