import { createHash } from "node:crypto";
import type { PlatformId, PlatformPolicyWatchReport, PolicyPageCheck } from "./contracts";
import { ROADMAP_ITEM } from "./contracts";
import { listStaleRuleIds, loadPolicyCatalog, ruleFreshnessStatus } from "./catalog";
import { defaultPlatformPolicySkillNotePath, patchPlatformPolicySkillNote } from "./skill-note";
import { defaultWatchStatePath, readWatchState, writeWatchState } from "./persistence";

const MIN_READABLE_CHARS = 500;

/** The visible text of an HTML page, whitespace collapsed, so a layout-only change does not look like a rule change. */
export function visibleText(html: string): string {
  return html
    .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export type FetchLike = (url: string, init: { signal: AbortSignal; headers: Record<string, string> }) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;

async function fetchTextHash(opts: { url: string; fetchImpl?: FetchLike; timeoutMs: number }): Promise<{ hash: string; chars: number } | null> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), opts.timeoutMs);
  try {
    const res = await (opts.fetchImpl ?? (fetch as unknown as FetchLike))(opts.url, { signal: ctrl.signal, headers: { "user-agent": "Mozilla/5.0 (compatible; RickPolicyWatch/2)", accept: "text/html" } });
    if (!res.ok) return null;
    const text = visibleText(await res.text());
    if (text.length < MIN_READABLE_CHARS) return { hash: "", chars: text.length };
    return { hash: createHash("sha256").update(text).digest("hex"), chars: text.length };
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

/**
 * Really fetches one rule page and compares its text with the hash from the last run. The page is fetched TWICE in a row: if the two
 * copies differ from each other (timestamps, tokens, rotating text) the page is UNSTABLE and cannot be compared, which is reported
 * instead of a false "CHANGED" on every run.
 */
export async function checkRulePage(opts: { url: string; ruleIds: string[]; previousHash: string | null; fetchImpl?: FetchLike; timeoutMs: number; now: Date }): Promise<PolicyPageCheck> {
  const base = { url: opts.url, ruleIds: opts.ruleIds, fetchedAt: opts.now.toISOString() };
  const first = await fetchTextHash(opts);
  if (!first || !first.hash) return { ...base, status: "UNREADABLE", textHash: null, chars: first?.chars ?? 0 };
  const second = await fetchTextHash(opts);
  if (!second || second.hash !== first.hash) return { ...base, status: "UNSTABLE", textHash: null, chars: first.chars };
  const status = opts.previousHash == null ? "FIRST_SEEN" : opts.previousHash === first.hash ? "UNCHANGED" : "CHANGED";
  return { ...base, status, textHash: first.hash, chars: first.chars };
}

export type RunPlatformPolicyWatchOpts = {
  mode?: "fixture" | "live";
  now?: Date;
  statePath?: string;
  writeSkillNote?: boolean;
  skillNotePath?: string;
  /** Per-page fetch timeout. */
  headTimeoutMs?: number;
  fetchImpl?: FetchLike;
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

  const statePath = opts.statePath ?? defaultWatchStatePath();
  const prevState = readWatchState(statePath);
  // A fixture pass fetches nothing, so it must not erase what the last live pass learned: it carries the page hashes forward.
  let pageChecks: PolicyPageCheck[] = mode === "live" ? [] : (prevState?.pageChecks ?? []);
  if (mode === "live") {
    const previous = new Map((prevState?.pageChecks ?? []).map((p) => [p.url, p.textHash]));
    const byUrl = new Map<string, string[]>();
    for (const r of catalog.rules) if (/^https:\/\//.test(r.source)) byUrl.set(r.source, [...(byUrl.get(r.source) ?? []), r.id]);
    // All pages at once: the scheduled doctor has a hard time limit per pass.
    const checks = await Promise.all(
      [...byUrl].map(async ([url, ruleIds]) => {
        const prev = previous.get(url) ?? null;
        const check = await checkRulePage({ url, ruleIds, previousHash: prev, fetchImpl: opts.fetchImpl, timeoutMs: opts.headTimeoutMs ?? 15_000, now });
        // An unreadable page keeps the last good hash, so one blocked fetch does not hide a later real change.
        return (check.status === "UNREADABLE" || check.status === "UNSTABLE") && prev ? { ...check, textHash: prev } : check;
      }),
    );
    pageChecks.push(...checks);
  }
  // A changed page stays "pending review" every run until a person re-reads the rule and bumps its dateChecked in the catalog.
  const today = now.toISOString().slice(0, 10);
  const newlyChanged = mode === "live" ? pageChecks.filter((p) => p.status === "CHANGED").flatMap((p) => p.ruleIds) : [];
  const pendingMap = new Map((prevState?.pendingReview ?? []).map((p) => [p.ruleId, p.since]));
  for (const id of newlyChanged) if (!pendingMap.has(id)) pendingMap.set(id, today);
  const dateChecked = new Map(catalog.rules.map((r) => [r.id, r.dateChecked]));
  const pendingReview = [...pendingMap].filter(([id, since]) => (dateChecked.get(id) ?? "") <= since).map(([ruleId, since]) => ({ ruleId, since }));
  const changedRuleIds = pendingReview.map((p) => p.ruleId);
  const count = (s: PolicyPageCheck["status"]) => pageChecks.filter((p) => p.status === s).length;
  const liveNote = `Live pass: fetched ${pageChecks.length} official rule page(s): ${count("UNCHANGED")} unchanged, ${count("CHANGED")} CHANGED, ${count("FIRST_SEEN")} first seen, ${count("UNREADABLE")} unreadable (blocked or empty), ${count("UNSTABLE")} unstable (text differs between two fetches; manual re-read). Rules cite pages only when the source is a link; the check compares page text with the last run, it does not understand the rules. A CHANGED page means a person must re-read the rule.`;

  let skillNoteWritten = false;
  if (opts.writeSkillNote) {
    try {
      skillNoteWritten = patchPlatformPolicySkillNote({
        skillNotePath: opts.skillNotePath ?? defaultPlatformPolicySkillNotePath(),
        catalog,
        now,
        who: "rick-platform-policy-watch",
        changeSummary: `Refreshed rule catalog table; stale=${staleRuleIds.length}; changed pages=${changedRuleIds.length}${mode === "live" ? "" : " (no pages fetched)"}`,
        changedRuleIds,
        pageChecks,
      });
    } catch {
      skillNoteWritten = false;
    }
  }

  const report: PlatformPolicyWatchReport = {
    schemaVersion: 1,
    roadmapItem: ROADMAP_ITEM,
    ranAt: now.toISOString(),
    lastAttemptAt: mode === "live" ? now.toISOString() : (prevState?.lastAttemptAt ?? null),
    lastLiveAt: mode === "live" && pageChecks.some((p) => p.status !== "UNREADABLE" && p.status !== "UNSTABLE") ? now.toISOString() : (prevState?.lastLiveAt ?? null),
    mode,
    catalogId: catalog.catalogId,
    rulesTotal: catalog.rules.length,
    staleCount: staleRuleIds.length,
    dueForRecheck,
    staleRuleIds,
    platforms,
    pageChecks,
    changedRuleIds,
    pendingReview,
    skillNoteWritten,
    statePath,
    note: [
      mode === "fixture"
        ? "STALENESS REMINDER ONLY: nothing was fetched. This pass only compares the catalog's own check dates with today; it does not know whether any platform rule changed. Run with --mode live to fetch the rule pages."
        : liveNote || "Live watch pass completed.",
      staleRuleIds.length
        ? `${staleRuleIds.length} rules are STALE (a person has not re-read them in the catalog's window).`
        : "No catalog rule is past its re-check date.",
      changedRuleIds.length ? `CHANGED rule pages, still waiting for a person to re-read them: ${[...new Set(changedRuleIds)].join(", ")}.` : "",
      "NEVER use multiple accounts to evade limits.",
    ].filter(Boolean).join(" "),
  };

  try {
    writeWatchState(statePath, report);
  } catch {
    report.statePath = null;
  }

  return report;
}
