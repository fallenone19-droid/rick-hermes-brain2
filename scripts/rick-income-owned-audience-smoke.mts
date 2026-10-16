#!/usr/bin/env npx tsx
/**
 * Smoke: owned-audience bootstrap + unit tests (temp dir).
 * roadmap_item=michael-income-owned-audience-2caff8
 */
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { allCtaAuditsPass, auditIncomeProductCtas } from "../src/lib/rick-income-owned-audience/audit";
import { runOwnedAudienceBootstrap } from "../src/lib/rick-income-owned-audience/bootstrap";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const audit = auditIncomeProductCtas(repoRoot);
if (!allCtaAuditsPass(audit)) {
  console.error("FAIL CTA audit", audit.filter((r) => !r.pass));
  process.exit(1);
}

const dir = mkdtempSync(path.join(tmpdir(), "oab-smoke-"));
const run = runOwnedAudienceBootstrap({
  repoRoot,
  outputRoot: dir,
  taskId: "rt_d829090e0e92",
});
if (!run.ctaAuditPass) {
  console.error("FAIL bootstrap audit");
  process.exit(1);
}
if (!existsSync(path.join(dir, "newsletter-drafts", "welcome-issue-001.md"))) {
  console.error("FAIL missing welcome issue");
  process.exit(1);
}
const welcome = readFileSync(
  path.join(dir, "newsletter-drafts", "welcome-issue-001.md"),
  "utf8",
);
if (!welcome.includes("owned-audience-cta-v1")) {
  console.error("FAIL welcome missing marker");
  process.exit(1);
}
console.log(`OK: smoke run ${run.runId}`);
console.log("ok income-owned-audience smoke");
