/**
 * The doctor's landing-check step: for each gate consumed recently and not checked yet, run the verifier, write one journal row, and return one plain line for the
 * doctor log. A few per pass; never throws; changes nothing but the journal. Design credit: BOUNDARY (MIT, Copyright (c) 2026 Null007Void), see verify.ts.
 */
import fs from "node:fs";
import path from "node:path";
import { appendLandingRow, findGates, summaryLine, verifyPullRequest, type GitReader } from "./verify";

export const JOURNAL_FILE = path.join("rick-loop-doctor", "landing-verifier.jsonl");

function checkedGateIds(hermesHome: string): Set<string> {
  const seen = new Set<string>();
  try {
    for (const l of fs.readFileSync(path.join(hermesHome, JOURNAL_FILE), "utf8").split("\n").filter(Boolean)) {
      try {
        const id = (JSON.parse(l) as { gateId?: string }).gateId;
        if (id) seen.add(id);
      } catch {
        /* a half-written row is skipped */
      }
    }
  } catch {
    /* no journal yet */
  }
  return seen;
}

export function landingVerifyStep(opts: { hermesHome: string; git: GitReader; now: Date; maxPerPass?: number; maxAgeDays?: number }): string[] {
  const lines: string[] = [];
  try {
    const cutoff = new Date(opts.now.getTime() - (opts.maxAgeDays ?? 3) * 86_400_000).toISOString();
    const done = checkedGateIds(opts.hermesHome);
    const todo = findGates(opts.hermesHome)
      .filter((g) => g.status === "CONSUMED" && g.gate_id && !done.has(g.gate_id) && String(g.consumed_at ?? "") >= cutoff)
      .sort((a, b) => String(a.consumed_at).localeCompare(String(b.consumed_at)))
      .slice(0, opts.maxPerPass ?? 3);
    for (const g of todo) {
      const pr = Number(g.pr_number);
      const v = verifyPullRequest({ hermesHome: opts.hermesHome, pr, git: opts.git });
      // verifyPullRequest picks the pull request's newest consumed gate; journal it under the gate that was actually checked
      appendLandingRow(opts.hermesHome, pr, { ...v, gateId: v.gateId ?? g.gate_id ?? null }, opts.now);
      lines.push(summaryLine(pr, v));
    }
  } catch (e) {
    lines.push(`Landing check skipped: ${String(e instanceof Error ? e.message : e).slice(0, 100)}`);
  }
  return lines;
}
