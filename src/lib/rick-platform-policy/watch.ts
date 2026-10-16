import type { PlatformId, PlatformPolicyWatchReport } from "./contracts";
import { ROADMAP_ITEM } from "./contracts";
import { listStaleRuleIds, loadPolicyCatalog, ruleFreshnessStatus } from "./catalog";
import { defaultPlatformPolicySkillNotePath, patchPlatformPolicySkillNote } from "./skill-note";
import { defaultWatchStatePath, writeWatchState } from "./persistence";

const OFFICIAL_HEAD_URLS: Partial<Record<PlatformId, string>> = {
  youtube: "https://support.google.com/youtube/answer/1311392",
  amazon_kdp: "https://kdp.amazon.com/en_US/help/topic/G202131170",
  etsy: "https://www.etsy.com/legal/policy/sellers/etsy-creativity-standards/10017512284",
};

async function headReachable(url: string, timeoutMs: number): Promise<boolean> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { method: "HEAD", signal: ctrl.signal });
    return res.status > 0 && res.status < 500;
  } catch {
    return false;
  } finally {
    clearTimeout(t);
  }
}

export type RunPlatformPolicyWatchOpts = {
  mode?: "fixture" | "live";
  now?: Date;
  statePath?: string;
  writeSkillNote?: boolean;
  skillNotePath?: string;
  headTimeoutMs?: number;
};

export async function runPlatformPolicyWatch(
  opts: RunPlatformPolicyWatchOpts = {},
): Promise<PlatformPolicyWatchReport> {
  const now = opts.now ?? new Date();
  const mode = opts.mode ?? "fixture";
  const catalog = loadPolicyCatalog();
  const staleRuleIds = listStaleRuleIds(now, catalog);
  const dueForRecheck = catalog.rules
    .filter((r) => ruleFreshnessStatus(r, now) === "STALE")
    .map((r) => r.id);

  const platforms = [...new Set(catalog.rules.map((r) => r.platform))] as PlatformId[];

  let liveNote = "";
  if (mode === "live") {
    const timeout = opts.headTimeoutMs ?? 12_000;
    const checks: string[] = [];
    for (const [platform, url] of Object.entries(OFFICIAL_HEAD_URLS)) {
      const ok = await headReachable(url!, timeout);
      checks.push(`${platform}=${ok ? "reachable" : "unreachable"}`);
    }
    liveNote = `Live HEAD probes: ${checks.join("; ")}. (Does not parse page text — human/browser re-check still required for STALE rules.)`;
  }

  const statePath = opts.statePath ?? defaultWatchStatePath();
  let skillNoteWritten = false;
  if (opts.writeSkillNote) {
    try {
      skillNoteWritten = patchPlatformPolicySkillNote({
        skillNotePath: opts.skillNotePath ?? defaultPlatformPolicySkillNotePath(),
        catalog,
        now,
        who: "rick-platform-policy-watch",
        changeSummary: `Refreshed rule catalog table; stale=${staleRuleIds.length}`,
      });
    } catch {
      skillNoteWritten = false;
    }
  }

  const report: PlatformPolicyWatchReport = {
    schemaVersion: 1,
    roadmapItem: ROADMAP_ITEM,
    ranAt: now.toISOString(),
    mode,
    catalogId: catalog.catalogId,
    rulesTotal: catalog.rules.length,
    staleCount: staleRuleIds.length,
    dueForRecheck,
    staleRuleIds,
    platforms,
    skillNoteWritten,
    statePath,
    note: [
      mode === "fixture"
        ? "Fixture watch pass (bundled catalog only; live official page fetch ships switched OFF unless --mode live)."
        : liveNote || "Live watch pass completed.",
      staleRuleIds.length
        ? `${staleRuleIds.length} rules are STALE — schedule browser re-check before money decisions.`
        : "No STALE rules in bundled catalog dates.",
      "NEVER use multiple accounts to evade limits.",
    ].join(" "),
  };

  try {
    writeWatchState(statePath, report);
  } catch {
    report.statePath = null;
  }

  return report;
}
