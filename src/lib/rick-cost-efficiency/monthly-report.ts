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
  const workers = lines.filter((l) => l.source === "worker_job");
  const wasted = workers.filter((l) => l.jobState && l.jobState !== "SUCCEEDED");
  if (wasted.length > 0) {
    const mins = wasted.reduce((a, l) => a + (l.workerMinutes ?? 0), 0);
    const byState = new Map<string, number>();
    for (const l of wasted) byState.set(l.jobState!, (byState.get(l.jobState!) ?? 0) + 1);
    proposals.push({
      id: "failed-or-cancelled-worker-runs",
      priority: wasted.length >= 5 ? "high" : "medium",
      title: "Find out why worker runs end cancelled or failed",
      detail: `${wasted.length} of ${workers.length} worker runs did not succeed (${[...byState].map(([s, n]) => `${n} ${s}`).join(", ")}); they ran ${Math.round(mins)} minutes of wall-clock time in total (time stuck waiting is included, so read it as an upper bound).`,
      evidence: `worker_jobs=${workers.length} not_succeeded=${wasted.length} minutes=${Math.round(mins)}`,
    });
  }
  const perItem = new Map<string, { runs: number; minutes: number }>();
  for (const l of workers) {
    const e = perItem.get(l.productKind) ?? { runs: 0, minutes: 0 };
    e.runs += 1;
    e.minutes += l.workerMinutes ?? 0;
    perItem.set(l.productKind, e);
  }
  const repeated = [...perItem].filter(([, e]) => e.runs >= 3).sort((a, b) => b[1].minutes - a[1].minutes).slice(0, 3);
  if (repeated.length) {
    proposals.push({
      id: "roadmap-items-needing-many-runs",
      priority: "medium",
      title: "Roadmap items that needed three or more worker runs",
      detail: repeated.map(([item, e]) => `${item}: ${e.runs} runs, ${Math.round(e.minutes)} min`).join("; ") + ". Each repeat is a task that did not land the first time: check the task text and the lesson list for it.",
      evidence: `items_with_3plus_runs=${repeated.length}`,
    });
  }
  const cloudSteps = lines.flatMap((l) =>
    l.modelSteps.filter((s) => s.location === "cloud" && s.premiumRequested === false),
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

  const oneOffs = lines.filter((l) => l.oneOffScript === true);
  if (oneOffs.length > 0) {
    proposals.push({
      id: "promote-one-offs-to-pipelines",
      priority: "medium",
      title: "Turn one-off scripts into reusable pipelines",
      detail: `${oneOffs.length} finished products used one-off scripts — register a pipelineId template.`,
      evidence: `one_off_count=${oneOffs.length}`,
    });
  }

  const noCache = lines.filter((l) => l.promptCacheReuse === false);
  if (noCache.length >= 2) {
    proposals.push({
      id: "prompt-cache-prefix",
      priority: "medium",
      title: "Enable prompt caching on stable prefixes",
      detail: `${noCache.length} products recorded no prompt cache reuse — split static playbook prefix from variable tail.`,
      evidence: `no_cache_count=${noCache.length}`,
    });
  }

  const dayHeavy = lines.filter((l) => l.scheduledNightBatch === false && l.units >= 5);
  if (dayHeavy.length > 0) {
    proposals.push({
      id: "night-batch-heavy",
      priority: "low",
      title: "Batch heavy units overnight",
      detail: `${dayHeavy.length} multi-unit products were recorded as not run on the night batch — queue on Night Shift.`,
      evidence: `daytime_bulk=${dayHeavy.length}`,
    });
  }

  const missingUsd = lines.filter((l) => l.estimatedUsd == null && l.source !== "worker_job" && l.source !== "inspector");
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

  const workers = lines.filter((l) => l.source === "worker_job");
  const wasted = workers.filter((l) => l.jobState && l.jobState !== "SUCCEEDED");
  const inspections = lines.filter((l) => l.source === "inspector");
  const sum = (xs: Array<number | null | undefined>) => xs.reduce<number>((a, b) => a + (typeof b === "number" && Number.isFinite(b) ? b : 0), 0);
  return {
    schemaVersion: 1,
    kind: REPORT_KIND,
    realTotals: {
      workerRuns: workers.length,
      workerMinutes: Math.round(sum(workers.map((l) => l.workerMinutes)) * 10) / 10,
      failedOrCancelledRuns: wasted.length,
      failedOrCancelledMinutes: Math.round(sum(wasted.map((l) => l.workerMinutes)) * 10) / 10,
      inspections: inspections.length,
      inspectorUsdListPrice: Math.round(sum(inspections.map((l) => l.inspectorUsd)) * 100) / 100,
      inspectorTokens: sum(inspections.map((l) => l.inspectorTokens)),
    },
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
        : "Totals come from real worker job and inspection records; flags nobody recorded are left out, and no dollar total is invented.",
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
