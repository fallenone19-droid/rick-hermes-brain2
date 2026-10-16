import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { PolicyCatalog, PolicyCatalogRule, PolicyRuleStatus } from "./contracts";

const here = path.dirname(fileURLToPath(import.meta.url));

let cached: PolicyCatalog | null = null;

export function loadPolicyCatalog(): PolicyCatalog {
  if (cached) return cached;
  const raw = readFileSync(path.join(here, "data", "platform-rules-v1.json"), "utf8");
  cached = JSON.parse(raw) as PolicyCatalog;
  return cached;
}

export function ruleAgeDays(rule: PolicyCatalogRule, now: Date): number {
  const checked = Date.parse(`${rule.dateChecked}T12:00:00.000Z`);
  if (!Number.isFinite(checked)) return 9999;
  return Math.floor((now.getTime() - checked) / 86_400_000);
}

export function ruleFreshnessStatus(
  rule: PolicyCatalogRule,
  now: Date,
): PolicyRuleStatus {
  const age = ruleAgeDays(rule, now);
  if (age > rule.recheckDays) return "STALE";
  return "CURRENT";
}

export function listStaleRuleIds(now: Date, catalog = loadPolicyCatalog()): string[] {
  return catalog.rules
    .filter((r) => ruleFreshnessStatus(r, now) === "STALE")
    .map((r) => r.id);
}

export function rulesForPlatform(
  platform: PolicyCatalogRule["platform"],
  catalog = loadPolicyCatalog(),
): PolicyCatalogRule[] {
  return catalog.rules.filter(
    (r) => r.platform === platform || r.id === "global-no-multi-account-evasion",
  );
}

/** Reset cache for tests */
export function resetPolicyCatalogCache(): void {
  cached = null;
}
