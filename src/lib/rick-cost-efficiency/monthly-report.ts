import fs from "node:fs";
import path from "node:path";
import { REPORT_KIND, ROADMAP_ITEM } from "./contracts";
import { readLedgerLines } from "./ledger";
import type { FinishedProductCostLine, MonthlyCostEfficiencyReport, SavingsProposal } from "./types";

function monthKey(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "unknown";
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function filterMonth(
  lines: FinishedProductCostLine[],
  month: string,
): FinishedProductCostLine[] {
  return lines.filter((l) => monthKey(l.recordedAt) === month);
}

function buildProposals(lines: FinishedProductCostLine[]): SavingsProposal[] {
  const proposals: SavingsProposal[] = [];
  const cloudSteps = lines.flatMap((l) =>
    l.modelSteps.filter((s) => s.location === "cloud" && !s.premiumRequested),
  );
  if (cloudSteps.length >= 3) {
    proposals.push({
      id: "local-first-cloud-steps",
      priority: "high",
      title: "Move repeat cloud steps to local/Ollama",
      detail: `${cloudSteps.length} cloud model steps did not request premium — try local_fast or local_code first.`,
      evidence: `ledger cloud_steps=${cloudSteps.length}`,
    });
  }

  const oneOffs = lines.filter((l) => l.oneOffScript);
  if (oneOffs.length > 0) {
    proposals.push({
      id: "promote-one-offs-to-pipelines",
      priority: "medium",
      title: "Turn one-off scripts into reusable pipelines",
      detail: `${oneOffs.length} finished products used one-off scripts — register a pipelineId template.`,
      evidence: `one_off_count=${oneOffs.length}`,
    });
  }

  const noCache = lines.filter((l) => !l.promptCacheReuse);
  if (noCache.length >= 2) {
    proposals.push({
      id: "prompt-cache-prefix",
      priority: "medium",
      title: "Enable prompt caching on stable prefixes",
      detail: `${noCache.length} products did not record prompt cache reuse — split static playbook prefix from variable tail.`,
      evidence: `no_cache_count=${noCache.length}`,
    });
  }

  const dayHeavy = lines.filter((l) => !l.scheduledNightBatch && l.units >= 5);
  if (dayHeavy.length > 0) {
    proposals.push({
      id: "night-batch-heavy",
      priority: "low",
      title: "Batch heavy units overnight",
      detail: `${dayHeavy.length} multi-unit products ran without night-batch flag — queue on Night Shift.`,
      evidence: `daytime_bulk=${dayHeavy.length}`,
    });
  }

  const missingUsd = lines.filter((l) => l.estimatedUsd == null);
  if (missingUsd.length > 0 && lines.length > 0) {
    proposals.push({
      id: "track-finished-product-usd",
      priority: "low",
      title: "Record known API/platform USD per finished product",
      detail: `${missingUsd.length} lines lack estimatedUsd — log known fees; leave null when unknown.`,
      evidence: `unknown_usd=${missingUsd.length}`,
    });
  }

  if (proposals.length === 0) {
    proposals.push({
      id: "keep-course",
      priority: "low",
      title: "No urgent savings flags this month",
      detail: "Continue local-first routing, free tools, and ledger entries after each gate-ready product.",
      evidence: "heuristics clean",
    });
  }
  return proposals;
}

export function buildMonthlyReport(opts: {
  hermesHome: string;
  month: string;
  now?: Date;
}): MonthlyCostEfficiencyReport {
  const lines = filterMonth(readLedgerLines(opts.hermesHome), opts.month);
  const known = lines
    .map((l) => l.estimatedUsd)
    .filter((v): v is number => v != null && Number.isFinite(v));
  const estimatedUsdKnown =
    known.length > 0 ? known.reduce((a, b) => a + b, 0) : null;

  return {
    schemaVersion: 1,
    kind: REPORT_KIND,
    roadmapItem: ROADMAP_ITEM,
    month: opts.month,
    generatedAt: (opts.now ?? new Date()).toISOString(),
    linesRead: lines.length,
    productsTracked: new Set(lines.map((l) => l.productId)).size,
    estimatedUsdKnown,
    proposals: buildProposals(lines),
    note:
      lines.length === 0
        ? "No ledger lines this month — run rick-cost-efficiency-record after each finished product."
        : "Concrete proposals only — no invented dollar totals.",
  };
}

export function writeMonthlyReport(
  hermesHome: string,
  report: MonthlyCostEfficiencyReport,
): string {
  const dir = path.join(hermesHome, "rick-cost-efficiency", "reports");
  fs.mkdirSync(dir, { recursive: true });
  const out = path.join(dir, `${report.month}.json`);
  fs.writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  return out;
}

export function readLatestMonthlyReport(
  hermesHome: string,
): { path: string; report: MonthlyCostEfficiencyReport } | null {
  const dir = path.join(hermesHome, "rick-cost-efficiency", "reports");
  if (!fs.existsSync(dir)) return null;
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort();
  const last = files[files.length - 1];
  if (!last) return null;
  const full = path.join(dir, last);
  try {
    const report = JSON.parse(fs.readFileSync(full, "utf8")) as MonthlyCostEfficiencyReport;
    if (report.kind !== REPORT_KIND) return null;
    return { path: full, report };
  } catch {
    return null;
  }
}
