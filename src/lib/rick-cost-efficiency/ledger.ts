import fs from "node:fs";
import path from "node:path";
import { LEDGER_FILENAME, ROADMAP_ITEM } from "./contracts";
import type { FinishedProductCostLine } from "./types";

export function costEfficiencyHome(hermesHome: string): string {
  return path.join(hermesHome, "rick-cost-efficiency");
}

export function ledgerPath(hermesHome: string): string {
  return path.join(costEfficiencyHome(hermesHome), LEDGER_FILENAME);
}

function ensureDir(dir: string): void {
  fs.mkdirSync(dir, { recursive: true });
}

export function appendFinishedProductCost(
  hermesHome: string,
  line: Omit<FinishedProductCostLine, "schemaVersion" | "roadmapItem" | "recordedAt"> & {
    recordedAt?: string;
  },
): FinishedProductCostLine {
  const full: FinishedProductCostLine = {
    schemaVersion: 1,
    roadmapItem: ROADMAP_ITEM,
    recordedAt: line.recordedAt ?? new Date().toISOString(),
    ...line,
  };
  const dir = costEfficiencyHome(hermesHome);
  ensureDir(dir);
  fs.appendFileSync(ledgerPath(hermesHome), `${JSON.stringify(full)}\n`, "utf8");
  return full;
}

export function readLedgerLines(hermesHome: string): FinishedProductCostLine[] {
  const file = ledgerPath(hermesHome);
  if (!fs.existsSync(file)) return [];
  const out: FinishedProductCostLine[] = [];
  for (const raw of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    try {
      const parsed = JSON.parse(line) as FinishedProductCostLine;
      if (parsed.schemaVersion === 1) out.push(parsed);
    } catch {
      // skip corrupt lines
    }
  }
  return out;
}
