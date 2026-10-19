/**
 * Config separation audit (Michael, 2026-10-19: productize-Rick prep). Finds the values in Rick's own code that belong to Michael's setup, not to a product:
 * his Windows user folder, the vault, the Hermes home, the repo path, his GitHub names, his account and Discord identifiers. A sellable Rick needs each of these to come from
 * one config file, not from the code. This module only COUNTS and CLASSIFIES (read-only); the ratchet in scripts/rick-personal-config-scan.mts stops the count growing in runtime code.
 */

export type PersonalKind = "windows-user-path" | "vault-path" | "hermes-home-path" | "repo-path" | "github-name" | "person-name" | "discord-id";
export type FileArea = "runtime" | "test" | "docs-and-data";

const RULES: Array<{ kind: PersonalKind; re: RegExp }> = [
  { kind: "windows-user-path", re: /(?:\/mnt\/c\/Users\/falle|C:\\{1,2}Users\\{1,2}falle|\\Users\\falle)/gi },
  { kind: "vault-path", re: /OneDrive[\\/]{1,2}Desktop[\\/]{1,2}RickVault/gi },
  { kind: "hermes-home-path", re: /(?:AppData[\\/]{1,2}Local[\\/]{1,2}hermes|%LOCALAPPDATA%[\\/]{1,2}hermes)/gi },
  { kind: "repo-path", re: /(?:\/home\/omni\/rick-[A-Za-z0-9_-]+|\/home\/omni\b)/g },
  { kind: "github-name", re: /(?:michael-hall\/rick-hermes-brain2|fallenone19-droid)/gi },
  { kind: "person-name", re: /\bfalle\b/gi },
  { kind: "discord-id", re: /\b1[0-9]{17,18}\b/g },
];

export type Hit = { kind: PersonalKind; value: string };

/** All personal values in one text. A value counts once per occurrence; the same text is never counted under two kinds (the first matching kind wins for an overlapping span). */
export function personalHits(text: string): Hit[] {
  const taken: Array<[number, number]> = [];
  const hits: Array<Hit & { at: number }> = [];
  for (const { kind, re } of RULES) {
    re.lastIndex = 0;
    for (const m of text.matchAll(new RegExp(re.source, re.flags))) {
      const at = m.index ?? 0;
      const end = at + m[0].length;
      if (taken.some(([a, b]) => at < b && end > a)) continue;
      taken.push([at, end]);
      hits.push({ kind, value: m[0], at });
    }
  }
  return hits.sort((a, b) => a.at - b.at).map(({ kind, value }) => ({ kind, value }));
}

/** The audit's own files name the patterns they look for; they are not scanned. */
export function isAuditFile(rel: string): boolean {
  const p = rel.replace(/\\/g, "/");
  return p.startsWith("src/lib/rick-productize/") || p === "scripts/rick-personal-config-scan.mts" || p.startsWith("rick/productize/");
}

/** Where a file sits: code that runs in the product, its tests, or documents and data (notes, plans, evidence, skills, the vault copy). */
export function fileArea(rel: string): FileArea {
  const p = rel.replace(/\\/g, "/");
  if (/(^|\/)(test|tests|__tests__)\//.test(p) || /\.(test|spec)\.[cm]?[jt]sx?$/.test(p) || /(^|\/)[^/]*-smoke\.[cm]?[jt]s$/.test(p) || /-smoke\.(ts|mts|mjs|js)$/.test(p)) return "test";
  if (/\.(md|txt|json|yaml|yml|csv|html|svg)$/i.test(p) && !/^control-center\/(lib|public)\//.test(p)) return "docs-and-data";
  if (/^(rick|skills|RickVault|docs|lessons|_to_delete|\.hermes|\.cursor)\//.test(p)) return "docs-and-data";
  if (/^(src|control-center|scripts|desktop|\.hermes)\/|\.(ts|mts|js|mjs|cjs|ps1|sh|py)$/.test(p)) return "runtime";
  return "docs-and-data";
}

export type FileCount = { file: string; area: FileArea; total: number; byKind: Partial<Record<PersonalKind, number>> };
export type ScanReport = {
  files: FileCount[];
  totals: { filesWithHits: number; hits: number; byArea: Record<FileArea, { files: number; hits: number }>; byKind: Partial<Record<PersonalKind, number>> };
};

export function scanFiles(files: ReadonlyArray<{ path: string; text: string }>): ScanReport {
  const out: FileCount[] = [];
  for (const f of files) {
    const hits = personalHits(f.text);
    if (!hits.length) continue;
    const byKind: Partial<Record<PersonalKind, number>> = {};
    for (const h of hits) byKind[h.kind] = (byKind[h.kind] ?? 0) + 1;
    out.push({ file: f.path, area: fileArea(f.path), total: hits.length, byKind });
  }
  out.sort((a, b) => b.total - a.total || a.file.localeCompare(b.file));
  const byArea: ScanReport["totals"]["byArea"] = { runtime: { files: 0, hits: 0 }, test: { files: 0, hits: 0 }, "docs-and-data": { files: 0, hits: 0 } };
  const byKind: Partial<Record<PersonalKind, number>> = {};
  for (const f of out) {
    byArea[f.area].files += 1;
    byArea[f.area].hits += f.total;
    for (const [k, n] of Object.entries(f.byKind)) byKind[k as PersonalKind] = (byKind[k as PersonalKind] ?? 0) + (n ?? 0);
  }
  return { files: out, totals: { filesWithHits: out.length, hits: out.reduce((s, f) => s + f.total, 0), byArea, byKind } };
}

export type Baseline = { generatedAt: string; note: string; runtime: Record<string, number> };

/** The ratchet: runtime code may not gain a personal value, in an old file or a new one. Returns the problems (empty = fine). Fewer hits are always fine. */
export function ratchetProblems(report: ScanReport, baseline: Baseline): string[] {
  const problems: string[] = [];
  for (const f of report.files.filter((x) => x.area === "runtime")) {
    const allowed = baseline.runtime[f.file];
    if (allowed === undefined) problems.push(`${f.file}: new personal values in a runtime file that had none (${f.total}): put them in the config instead`);
    else if (f.total > allowed) problems.push(`${f.file}: ${f.total} personal values, ${allowed} allowed: put the new ones in the config instead`);
  }
  return problems;
}

export function baselineFrom(report: ScanReport, now: Date = new Date()): Baseline {
  const runtime: Record<string, number> = {};
  for (const f of report.files.filter((x) => x.area === "runtime")) runtime[f.file] = f.total;
  return { generatedAt: now.toISOString(), note: "Personal values (Michael's paths, names and ids) allowed per runtime file today. The number may only go DOWN: scripts/rick-personal-config-scan.mts --check fails if a file gains one.", runtime };
}
