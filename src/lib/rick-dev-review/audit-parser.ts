/**
 * Extract PASS/FAIL evidence from stop packets / command results.
 */
import type { CommandResult, StopPacket } from "@/lib/rick-dev-orchestrator/contracts";
import type { ReviewEvidenceItem } from "./contracts";

function cmdOk(
  r: CommandResult | { command: string; result: string; ok?: boolean },
): "PASS" | "FAIL" | "UNKNOWN" {
  if ("ok" in r && typeof r.ok === "boolean") return r.ok ? "PASS" : "FAIL";
  if ("result" in r && typeof r.result === "string") {
    const t = r.result.toUpperCase();
    if (/\bPASS\b/.test(t) || t === "OK") return "PASS";
    if (/\bFAIL\b/.test(t) || /\bERROR\b/.test(t)) return "FAIL";
  }
  if ("exitCode" in r) {
    const code = (r as { exitCode?: unknown }).exitCode;
    if (typeof code === "number") return code === 0 ? "PASS" : "FAIL";
  }
  return "UNKNOWN";
}

export function parseCommandEvidence(
  kind: ReviewEvidenceItem["kind"],
  results: Array<CommandResult | { command: string; result: string; ok?: boolean }>,
): ReviewEvidenceItem[] {
  return results.map((r) => ({
    kind,
    label: "command" in r ? r.command : String(r),
    result: cmdOk(r),
    detail: "summary" in r ? String((r as CommandResult).summary || "") : undefined,
  }));
}

export function parseRegressionBundle(reg: {
  security?: string;
  autonomy?: string;
  relevantPriorStages?: string;
}): ReviewEvidenceItem[] {
  const out: ReviewEvidenceItem[] = [];
  const classify = (raw: string): ReviewEvidenceItem["result"] => {
    const t = String(raw).toUpperCase();
    if (/\bFAIL\b/.test(t)) return "FAIL";
    if (/\bPASS\b/.test(t) || t === "OK") return "PASS";
    if (
      !t.trim() ||
      /\bSKIP/.test(t) ||
      /^N\/?A$/.test(t.trim()) ||
      /NOT RUN/.test(t) ||
      /SEE RUN/.test(t) ||
      /NONE/.test(t) ||
      /NOT[_ ]?AVAILABLE/.test(t) ||
      /NOT[_ ]?REQUIRED/.test(t)
    ) {
      return "SKIPPED";
    }
    return "UNKNOWN";
  };
  if (reg.security != null) {
    out.push({
      kind: "security",
      label: "regression.security",
      result: classify(reg.security),
      detail: String(reg.security),
    });
  }
  if (reg.autonomy != null) {
    out.push({
      kind: "autonomy",
      label: "regression.autonomy",
      result: classify(reg.autonomy),
      detail: String(reg.autonomy),
    });
  }
  if (reg.relevantPriorStages != null) {
    const t = String(reg.relevantPriorStages).trim();
    const skip =
      !t ||
      /^n\/?a$/i.test(t) ||
      /^see run$/i.test(t) ||
      /^none$/i.test(t);
    out.push({
      kind: "regression",
      label: "regression.prior",
      result: skip ? "SKIPPED" : "UNKNOWN",
      detail: String(reg.relevantPriorStages),
    });
  }
  return out;
}

export function extractAuditEvidence(opts: {
  stopPacket?: StopPacket | null;
  smokeResults?: Array<CommandResult | { command: string; result: string }>;
  auditResults?: Array<CommandResult | { command: string; result: string }>;
  regressionResults?:
    | CommandResult[]
    | { security: string; autonomy: string; relevantPriorStages: string };
  securityState?: string;
  autonomyState?: string;
}): {
  evidence: ReviewEvidenceItem[];
  allSmokePass: boolean;
  allAuditPass: boolean;
  anyFail: boolean;
  anyUnknown: boolean;
} {
  const evidence: ReviewEvidenceItem[] = [];

  const smoke =
    opts.smokeResults ||
    opts.stopPacket?.smokeResults ||
    [];
  const audit =
    opts.auditResults ||
    opts.stopPacket?.auditResults ||
    [];

  evidence.push(...parseCommandEvidence("smoke", smoke));
  evidence.push(...parseCommandEvidence("audit", audit));

  const reg = opts.regressionResults || opts.stopPacket?.regressionResults;
  if (reg) {
    if (Array.isArray(reg)) {
      evidence.push(...parseCommandEvidence("regression", reg));
    } else {
      evidence.push(...parseRegressionBundle(reg));
    }
  }

  if (opts.securityState) {
    const t = opts.securityState.toUpperCase();
    const result = /\bFAIL\b/.test(t)
      ? "FAIL"
      : /\bPASS\b/.test(t)
        ? "PASS"
        : /NOT[_ ]?AVAILABLE|NOT[_ ]?REQUIRED|SKIP|N\/?A|NONE/.test(t)
          ? "SKIPPED"
          : "UNKNOWN";
    evidence.push({
      kind: "security",
      label: "securityState",
      result,
      detail: opts.securityState,
    });
  }
  if (opts.autonomyState) {
    const t = opts.autonomyState.toUpperCase();
    const result = /\bFAIL\b/.test(t)
      ? "FAIL"
      : /\bPASS\b/.test(t)
        ? "PASS"
        : /NOT[_ ]?AVAILABLE|NOT[_ ]?REQUIRED|SKIP|N\/?A|NONE/.test(t)
          ? "SKIPPED"
          : "UNKNOWN";
    evidence.push({
      kind: "autonomy",
      label: "autonomyState",
      result,
      detail: opts.autonomyState,
    });
  }

  const smokeItems = evidence.filter((e) => e.kind === "smoke");
  const auditItems = evidence.filter((e) => e.kind === "audit");
  const allSmokePass =
    smokeItems.length === 0 || smokeItems.every((e) => e.result === "PASS");
  const allAuditPass =
    auditItems.length === 0 || auditItems.every((e) => e.result === "PASS");
  const anyFail = evidence.some((e) => e.result === "FAIL");
  const anyUnknown = evidence.some((e) => e.result === "UNKNOWN");

  return { evidence, allSmokePass, allAuditPass, anyFail, anyUnknown };
}
