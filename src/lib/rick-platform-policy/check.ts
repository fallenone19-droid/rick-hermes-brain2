import {
  ROADMAP_ITEM,
  type PlatformPolicyHit,
  type PlatformPolicyPreSubmitInput,
  type PlatformPolicyPreSubmitResult,
  type PlatformPolicyCheckStatus,
} from "./contracts";
import { signalsFromFacts } from "./facts";
import { listStaleRuleIds, loadPolicyCatalog, rulesForPlatform } from "./catalog";

function compilePatterns(patterns: string[] | undefined): RegExp[] {
  if (!patterns?.length) return [];
  return patterns.map((p) => new RegExp(p, "i"));
}

function textBlob(input: PlatformPolicyPreSubmitInput): string {
  return [input.title, input.description ?? "", ...(input.tags ?? [])].join(" ");
}

export function runPlatformPolicyPreSubmit(
  input: PlatformPolicyPreSubmitInput,
): PlatformPolicyPreSubmitResult {
  const now = input.now ?? new Date();
  const catalog = loadPolicyCatalog();
  const hits: PlatformPolicyHit[] = [];
  const signals = new Set([...(input.signals ?? []), ...signalsFromFacts(input.platform, input.facts)]);

  if (input.multipleAccountsToEvadeLimits) {
    signals.add("multi_account_evade");
  }
  if (input.usesAiContent && !input.aiDisclosurePresent) {
    signals.add("uses_ai_undisclosed");
  }

  const blob = textBlob(input);

  for (const rule of rulesForPlatform(input.platform, catalog)) {
    const ps = rule.preSubmit;
    if (!ps) continue;

    for (const sig of ps.blockSignals ?? []) {
      if (signals.has(sig)) {
        hits.push({
          ruleId: rule.id,
          platform: rule.platform,
          severity: "block",
          summary: rule.summary,
          matched: `signal:${sig}`,
        });
      }
    }
    for (const sig of ps.reviewSignals ?? []) {
      if (signals.has(sig)) {
        hits.push({
          ruleId: rule.id,
          platform: rule.platform,
          severity: "review",
          summary: rule.summary,
          matched: `signal:${sig}`,
        });
      }
    }
    for (const re of compilePatterns(ps.blockPatterns)) {
      const m = blob.match(re);
      if (m) {
        hits.push({
          ruleId: rule.id,
          platform: rule.platform,
          severity: "block",
          summary: rule.summary,
          matched: `pattern:${m[0]}`,
        });
      }
    }
    for (const re of compilePatterns(ps.reviewPatterns)) {
      const m = blob.match(re);
      if (m) {
        hits.push({
          ruleId: rule.id,
          platform: rule.platform,
          severity: "review",
          summary: rule.summary,
          matched: `pattern:${m[0]}`,
        });
      }
    }
  }

  const staleRuleIds = listStaleRuleIds(now, catalog);
  let status: PlatformPolicyCheckStatus = "PASS";
  if (hits.some((h) => h.severity === "block")) status = "BLOCKED";
  else if (hits.some((h) => h.severity === "review")) status = "REVIEW_REQUIRED";

  const noteParts: string[] = [];
  if (status === "BLOCKED") {
    noteParts.push("Platform policy BLOCKED — fix blockers before any human publish gate.");
  } else if (status === "REVIEW_REQUIRED") {
    noteParts.push("Platform policy needs human review before submit.");
  } else {
    noteParts.push("Platform policy pre-submit screen PASS (catalog heuristics only; not legal advice).");
  }
  if (staleRuleIds.length) {
    noteParts.push(
      `${staleRuleIds.length} catalog rule(s) are STALE (>90d); run rick-platform-policy-watch before relying on them for money decisions.`,
    );
  }

  return {
    schemaVersion: 1,
    roadmapItem: ROADMAP_ITEM,
    platform: input.platform,
    status,
    catalogId: catalog.catalogId,
    catalogSnapshotDate: catalog.snapshotDate,
    checkedAt: now.toISOString(),
    hits,
    staleRuleIds,
    note: noteParts.join(" "),
  };
}
