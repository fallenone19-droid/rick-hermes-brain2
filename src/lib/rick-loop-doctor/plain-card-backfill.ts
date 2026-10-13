/**
 * Gates made before the plain-English card existed (and any made while the card writer was down)
 * get their card added while they still wait for Michael. Only the card fields are written; the
 * fields the approval is bound to (head, diff, base, patch id, status) are never touched.
 */
import { classifyRiskFloor, parseChangedFilesFromDiff, type PlainCard, type RiskColor } from "../rick-discord-human-gate/plain-card";

export type BackfillGate = {
  gate_id?: string;
  status?: string;
  pr_number?: number | null;
  roadmap_item?: string | null;
  created_at?: string;
  plain_summary?: unknown;
};

export type BackfillWriter = (input: {
  stageId: string;
  goal: string;
  supervisorSummary: string;
  changedFiles: string[];
  exactDiff: string;
  prDescription?: string;
  floor: { risk: RiskColor; reasons: string[] };
}) => Promise<{ ok: true; card: PlainCard } | { ok: false; problems: string[] }>;

export const BACKFILL_MAX_PER_PASS = 2;
export const BACKFILL_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export function gatesNeedingCards(gates: BackfillGate[], now: Date, openPrs: Set<number>): BackfillGate[] {
  return gates
    .filter((g) => g.gate_id && String(g.status).toUpperCase() === "PENDING" && !g.plain_summary)
    .filter((g) => g.pr_number != null && openPrs.has(Number(g.pr_number)))
    .filter((g) => now.getTime() - Date.parse(g.created_at || "") < BACKFILL_MAX_AGE_MS)
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
    .slice(0, BACKFILL_MAX_PER_PASS);
}

export type BackfillResult = { gateId: string; ok: boolean; detail: string };

function safeText(read: () => string): string {
  try {
    return read();
  } catch {
    return "";
  }
}

export async function backfillPlainCards(opts: {
  gates: BackfillGate[];
  now: Date;
  openPrs: Set<number>;
  readDiff: (pr: number) => string;
  readDescription?: (pr: number) => string;
  write: (gateId: string, fields: { plain_summary: PlainCard; risk_color: RiskColor; changed_files: string[] }) => void;
  writer: BackfillWriter;
}): Promise<BackfillResult[]> {
  const results: BackfillResult[] = [];
  for (const gate of gatesNeedingCards(opts.gates, opts.now, opts.openPrs)) {
    const gateId = String(gate.gate_id);
    try {
      const diff = opts.readDiff(Number(gate.pr_number));
      const files = parseChangedFilesFromDiff(diff);
      const floor = classifyRiskFloor(files, diff);
      const written = await opts.writer({
        stageId: String(gate.roadmap_item || `pr-${gate.pr_number}`),
        goal: String(gate.roadmap_item || `pull request ${gate.pr_number}`),
        supervisorSummary: String(gate.roadmap_item || ""),
        changedFiles: files,
        exactDiff: diff,
        prDescription: opts.readDescription ? safeText(() => opts.readDescription!(Number(gate.pr_number))) : undefined,
        floor,
      });
      if (!written.ok) {
        results.push({ gateId, ok: false, detail: written.problems.join("; ").slice(0, 160) });
        continue;
      }
      opts.write(gateId, { plain_summary: written.card, risk_color: written.card.risk, changed_files: files.slice(0, 60) });
      results.push({ gateId, ok: true, detail: written.card.risk });
    } catch (error) {
      results.push({ gateId, ok: false, detail: String(error instanceof Error ? error.message : error).slice(0, 160) });
    }
  }
  return results;
}
