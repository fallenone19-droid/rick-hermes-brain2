#!/usr/bin/env npx tsx
/**
 * Build owned-audience manifest, newsletter drafts, and CTA audit into rick/income/owned-audience/generated/
 * roadmap_item=michael-income-owned-audience-2caff8
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runOwnedAudienceBootstrap } from "../src/lib/rick-income-owned-audience/bootstrap";
import { DEFAULT_FIXTURE_LIST } from "../src/lib/rick-income-owned-audience/contracts";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(repoRoot, "rick", "income", "owned-audience", "generated");

const run = runOwnedAudienceBootstrap({
  repoRoot,
  outputRoot: out,
  taskId: "rt_d829090e0e92",
  list: DEFAULT_FIXTURE_LIST,
});
console.log(`OK: owned-audience run ${run.runId} auditPass=${run.ctaAuditPass}`);
