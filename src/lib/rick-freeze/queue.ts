/** Queue, lands journal, and repair tasks. No network. */

export const SUPERSEDED_PHONE_ITEMS = [
  "phone-mobile-layout",
  "rick-phone-auth",
  "rick-phone-pwa",
  "rick-phone-push",
  "rick-phone-approve",
  "rick-phone-chat",
  "phone-ntfy-open-approvals",
  "rick-phone-tailscale",
] as const;

export function gatesWaitingOnMichael(rows: Array<{ status?: string | null }>): Array<{ status?: string | null }> {
  return rows.filter((gate) => String(gate.status || "") === "PENDING");
}

export function invariantFromGates(opts: {
  workerRunning: boolean;
  gates: Array<{ status?: string | null }>;
  queueEmpty: boolean;
}): boolean {
  return opts.workerRunning || gatesWaitingOnMichael(opts.gates).length > 0 || opts.queueEmpty;
}

export type LandCommit = { committedAt: string; sha: string; subject: string };

/** One line per pull request, oldest first, from merged subjects like "(#505)". */
export function landsJournal(commits: LandCommit[]): string {
  const rows: Array<{ at: string; pr: string; sha: string }> = [];
  const seen = new Set<string>();
  const ordered = [...commits].sort((a, b) => a.committedAt.localeCompare(b.committedAt));
  for (const commit of ordered) {
    const match = commit.subject.match(/\(#(\d+)\)/);
    if (!match || seen.has(match[1])) continue;
    seen.add(match[1]);
    rows.push({ at: commit.committedAt, pr: match[1], sha: commit.sha.slice(0, 8) });
  }
  const lines = rows.map((row) => `- ${row.at} land: PR ${row.pr} landed on ${row.sha}`);
  return ["---", "title: Lands", "updated: 2026-10-11", "---", "", "# Lands", "", "## Journal", "", ...lines, ""].join("\n");
}

export function goalsToQueue(opts: { readyCount: number; existingItems: ReadonlySet<string>; goalsMarkdown: string }): Array<{ item: string; title: string }> {
  if (opts.readyCount >= 3) return [];
  const out: Array<{ item: string; title: string }> = [];
  for (const line of opts.goalsMarkdown.split(/\n/)) {
    const match = line.match(/^\d+\.\s+(.+?)\.?\s*$/);
    if (!match) continue;
    const title = match[1].trim();
    const item = "goal-" + title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);
    if (!item || opts.existingItems.has(item)) continue;
    out.push({ item, title });
    if (out.length >= 3 - opts.readyCount) break;
  }
  return out;
}

export function repairTaskFor(step: string, errorTail: string): { roadmap_item: string; title: string; idempotency_key: string; detail: string } {
  const slug = step.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "step";
  return {
    roadmap_item: `loop-repair-${slug}`,
    title: `Repair ${step}`,
    idempotency_key: `repair:${slug}`,
    detail: errorTail.slice(0, 500),
  };
}

export function statusBanner(heartbeatAgeMs: number | null): string {
  if (heartbeatAgeMs === null || heartbeatAgeMs > 12 * 60 * 1000) return "STALE";
  return "FRESH";
}
