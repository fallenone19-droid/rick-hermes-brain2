/**
 * Supply-chain checks (roadmap: "Pin dependency versions. Before install, check a new package for known-malicious names, typo-squats, and license. Weekly npm audit, pip-audit, and OSV
 * scan, with fixes queued as tasks"). Three jobs, all read-only and all fail-closed:
 *   1. pinning: every dependency is an exact version, the lockfile agrees with it, nothing comes from a URL or a branch;
 *   2. a NEW package (one the pull request adds) is refused for a known-malicious record (OSV MAL- advisories), a name one character away from a package we already use or a very
 *      popular one (typo-squat), a high or critical known vulnerability, or a license that is not allowed (unknown counts as not allowed, Michael's rule of 2026-10-15);
 *   3. the weekly scan: OSV for every pinned dependency, findings grouped per package with the fixed version, ready to be queued as roadmap tasks.
 * Network calls are injected (`osvBatch`, `registry`) so every rule is testable without a network; `scripts/rick-supply-chain.mts` supplies the real ones with timeouts.
 */
import { classifyLicense } from "../rick-asset-library/license-policy";

export type Dep = { name: string; spec: string; section: string; from: string };

const SECTIONS = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"] as const;
const EXACT = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

/** The dependencies a package.json declares. A text that is not JSON gives an error, never an empty list. */
export function manifestDeps(text: string, from = "package.json"): { deps: Dep[]; error: string | null } {
  let json: Record<string, Record<string, string> | undefined>;
  try {
    json = JSON.parse(text) as typeof json;
  } catch {
    return { deps: [], error: `${from} is not valid JSON` };
  }
  const deps: Dep[] = [];
  for (const section of SECTIONS) for (const [name, spec] of Object.entries(json[section] ?? {})) deps.push({ name, spec: String(spec), section, from });
  return { deps, error: null };
}

/** Pip requirements: `name==1.2.3` is pinned; anything else (>=, ~=, a bare name, a URL) is not. Comments, blank lines and option lines are skipped. */
export function requirementDeps(text: string, from = "requirements.txt"): Dep[] {
  const deps: Dep[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\s+#.*$/, "").trim();
    if (!line || line.startsWith("#") || line.startsWith("-")) continue;
    const m = /^([A-Za-z0-9][A-Za-z0-9._-]*)(?:\[[^\]]*\])?\s*(.*)$/.exec(line);
    deps.push({ name: (m?.[1] ?? line).toLowerCase(), spec: (m?.[2] ?? "").replace(/;.*$/, "").trim() || "*", section: "requirements", from });
  }
  return deps;
}

export type PinProblem = { dep: Dep; why: string };

/** Pure. Everything that is not an exact version. */
export function pinningProblems(deps: readonly Dep[]): PinProblem[] {
  const out: PinProblem[] = [];
  for (const dep of deps) {
    const spec = dep.spec.trim();
    if (dep.section === "requirements") {
      // == a version, or a git URL fixed to one 40-character commit (a commit cannot move)
      if (!/^==\s*\d+(\.\d+)*([.-]?[A-Za-z0-9]+)*$/.test(spec) && !/^@\s*git\+\S+@[0-9a-f]{40}$/i.test(spec)) out.push({ dep, why: `not pinned with == or a commit (${spec || "no version"})` });
      continue;
    }
    if (/^(git\+|github:|https?:|file:|link:|workspace:|[\w.-]+\/[\w.-]+$)/i.test(spec)) out.push({ dep, why: `comes from ${spec.slice(0, 40)} instead of a pinned release` });
    else if (/^npm:/.test(spec) && !EXACT.test(spec.replace(/^npm:.*@/, ""))) out.push({ dep, why: `alias is not pinned (${spec})` });
    else if (!EXACT.test(spec) && !/^npm:/.test(spec)) out.push({ dep, why: spec === "latest" || spec === "*" || spec === "" ? `floating version (${spec || "empty"})` : `a range, not an exact version (${spec})` });
  }
  return out;
}

/** The version each top-level dependency resolves to in a package-lock.json (lockfileVersion 2 or 3). */
export function lockedVersions(lockText: string): { versions: Map<string, string>; error: string | null } {
  try {
    const lock = JSON.parse(lockText) as { packages?: Record<string, { version?: string }> };
    const versions = new Map<string, string>();
    for (const [key, value] of Object.entries(lock.packages ?? {})) {
      const m = /^node_modules\/((?:@[^/]+\/)?[^/]+)$/.exec(key);
      if (m && value.version) versions.set(m[1]!, value.version);
    }
    if (!versions.size) return { versions, error: "the lockfile lists no packages" };
    return { versions, error: null };
  } catch {
    return { versions: new Map(), error: "the lockfile is not valid JSON" };
  }
}

/** Pure. A dependency whose lockfile version differs from the pinned one, or that is missing from the lockfile. */
export function lockfileProblems(deps: readonly Dep[], locked: ReadonlyMap<string, string>): PinProblem[] {
  const out: PinProblem[] = [];
  for (const dep of deps) {
    if (dep.section === "requirements" || !EXACT.test(dep.spec)) continue;
    const got = locked.get(dep.name);
    if (got === undefined) out.push({ dep, why: "not in the lockfile" });
    else if (got !== dep.spec) out.push({ dep, why: `pinned ${dep.spec} but the lockfile has ${got}` });
  }
  return out;
}

/** Files that cannot be pinned yet, with the reason in plain words. Their problems are reported as waiting, not as failures. */
export type PinExceptions = Record<string, string>;
/** The only unpinned file: the image requirements are installed on the 3090 PC only and must be pinned to the versions tested there. */
export const PIN_EXCEPTIONS: PinExceptions = {
  "rick/toolkit/image/requirements.txt": "Installed on the 3090 PC only: its own header says to pin everything to the versions tested there, which cannot be tested before that PC exists. Pin it with the first install.",
};
export function splitPinExceptions(problems: readonly (PinProblem & { file: string })[], exceptions: PinExceptions): { failing: Array<PinProblem & { file: string }>; waiting: Array<PinProblem & { file: string; reason: string }> } {
  const failing: Array<PinProblem & { file: string }> = [];
  const waiting: Array<PinProblem & { file: string; reason: string }> = [];
  for (const p of problems) {
    const reason = exceptions[p.file];
    if (typeof reason === "string" && reason.trim().length >= 20) waiting.push({ ...p, reason });
    else failing.push(p);
  }
  return { failing, waiting };
}

// ---- typo-squats ----

/** A short list of very popular packages: a new name one edit away from one of these (and not equal to it) is a typo-squat suspect. */
export const POPULAR_PACKAGES = [
  "react", "react-dom", "lodash", "express", "axios", "chalk", "commander", "debug", "moment", "request", "async", "underscore", "webpack", "typescript", "eslint", "prettier", "jest", "mocha",
  "next", "vue", "angular", "jquery", "bluebird", "uuid", "dotenv", "cors", "mongoose", "mysql", "redis", "socket.io", "yargs", "inquirer", "glob", "minimist", "semver", "rimraf", "mkdirp",
  "colors", "node-fetch", "cross-env", "body-parser", "cookie-parser", "passport", "jsonwebtoken", "bcrypt", "zod", "tailwindcss", "vite", "rollup", "babel-core", "tsx", "ws", "ethers", "web3",
  "requests", "numpy", "pandas", "urllib3", "boto3", "django", "flask", "pillow", "scipy", "tensorflow", "torch", "transformers", "cryptography", "setuptools", "pyyaml", "beautifulsoup4",
];

/** Edit distance where swapping two neighbouring letters counts as ONE edit (the usual typo-squat: "lodahs" for "lodash"). */
export function editDistance(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)] as number[]);
  for (let j = 1; j <= b.length; j++) dp[0]![j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i]![j] = Math.min(dp[i - 1]![j]! + 1, dp[i]![j - 1]! + 1, dp[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) dp[i]![j] = Math.min(dp[i]![j]!, dp[i - 2]![j - 2]! + 1);
    }
  }
  return dp[a.length]![b.length]!;
}

// The scope stays part of the name: @types/react is a different package from react (it is the official type package), not a spelling of it.
const bare = (n: string) => n.toLowerCase().replace(/[-_.]/g, "");

/** Pure. The base score of a CVSS v3.x vector ("CVSS:3.1/AV:N/..."), or undefined for anything else (v2, v4, garbage). */
export function cvssV3Score(vector: string): number | undefined {
  if (!/^CVSS:3\.[01]\//.test(vector)) return undefined;
  const m = new Map(vector.split("/").slice(1).map((p) => p.split(":") as [string, string]));
  const pick = (k: string, t: Record<string, number>) => t[m.get(k) ?? ""];
  const changed = m.get("S") === "C";
  const av = pick("AV", { N: 0.85, A: 0.62, L: 0.55, P: 0.2 });
  const ac = pick("AC", { L: 0.77, H: 0.44 });
  const pr = pick("PR", { N: 0.85, L: changed ? 0.68 : 0.62, H: changed ? 0.5 : 0.27 });
  const ui = pick("UI", { N: 0.85, R: 0.62 });
  const cia = ["C", "I", "A"].map((k) => pick(k, { H: 0.56, L: 0.22, N: 0 }));
  if ([av, ac, pr, ui, ...cia].some((x) => x === undefined) || (m.get("S") !== "U" && !changed)) return undefined;
  const iss = 1 - (1 - cia[0]!) * (1 - cia[1]!) * (1 - cia[2]!);
  const impact = changed ? 7.52 * (iss - 0.029) - 3.25 * (iss - 0.02) ** 15 : 6.42 * iss;
  if (impact <= 0) return 0;
  const raw = Math.min((changed ? 1.08 : 1) * (impact + 8.22 * av! * ac! * pr! * ui!), 10);
  const int = Math.round(raw * 100000);
  return int % 10000 === 0 ? int / 100000 : (Math.floor(int / 10000) + 1) / 10;
}

/** Pure. A severity word for an OSV record: its own database severity, else the one its CVSS v3 score gives (many PYSEC records carry only a vector). */
export function severityWord(dbSeverity: string | undefined, cvss: ReadonlyArray<{ type?: string; score?: string }> | undefined): string | undefined {
  if (dbSeverity) return dbSeverity;
  const scores = (cvss ?? []).map((c) => cvssV3Score(c.score ?? "")).filter((x): x is number => x !== undefined);
  if (!scores.length) return undefined;
  const top = Math.max(...scores);
  return top >= 9 ? "CRITICAL" : top >= 7 ? "HIGH" : top >= 4 ? "MODERATE" : "LOW";
}

/** Pure. Known names this one is suspiciously close to: one edit away (names of 5+ letters), or the same letters with the separators changed. Equal names are not suspects; a scope is part of the name. */
export function typosquatSuspects(name: string, known: readonly string[]): string[] {
  const n = name.toLowerCase();
  const out = new Set<string>();
  for (const k of known) {
    const kl = k.toLowerCase();
    if (kl === n) continue;
    const bn = bare(n);
    const bk = bare(kl);
    if (bn === bk) out.add(k);
    else if (bn.length >= 5 && bk.length >= 5 && editDistance(bn, bk) <= 1) out.add(k);
    else if (bn.length >= 8 && bk.length >= 8 && editDistance(bn, bk) <= 2 && bn[0] === bk[0]) out.add(k);
  }
  return [...out];
}

// ---- OSV ----

export type OsvVuln = { id: string; summary?: string; severity?: string; fixed?: string[] };
export type OsvQuery = { ecosystem: "npm" | "PyPI"; name: string; version: string };
/** One result per query, in order. A failed lookup must THROW (the caller fails closed): an empty list means "nothing known", never "could not ask". */
export type OsvBatch = (queries: OsvQuery[]) => Promise<OsvVuln[][]>;
export type Registry = (ecosystem: "npm" | "PyPI", name: string, version: string) => Promise<{ license: string | null; exists: boolean }>;

const isMalicious = (v: OsvVuln) => /^MAL-/.test(v.id);
const isSevere = (v: OsvVuln) => /^(HIGH|CRITICAL)$/i.test(v.severity ?? "");

export type NewPackageVerdict = { ok: boolean; problems: string[]; /** a lookup could not be made (network down): not a verdict on the package itself */ unavailable: boolean };

/** The check on ONE new dependency before it may be installed. Every problem is listed; any problem refuses. */
export async function checkNewPackage(dep: { name: string; version: string; ecosystem: "npm" | "PyPI" }, known: readonly string[], io: { osv: OsvBatch; registry: Registry }): Promise<NewPackageVerdict> {
  const problems: string[] = [];
  let unavailable = false;
  const suspects = typosquatSuspects(dep.name, [...known, ...POPULAR_PACKAGES]);
  if (suspects.length) problems.push(`the name is one step from ${suspects.slice(0, 3).join(", ")} (typo-squat?)`);
  if (!EXACT.test(dep.version) && dep.ecosystem === "npm") problems.push(`${dep.version} is not an exact version`);
  let vulns: OsvVuln[] = [];
  try {
    vulns = (await io.osv([{ ecosystem: dep.ecosystem, name: dep.name, version: dep.version }]))[0] ?? [];
  } catch (error) {
    unavailable = true;
    problems.push(`the vulnerability database could not be asked (${error instanceof Error ? error.message.slice(0, 80) : "error"}): a package is not added unchecked`);
  }
  const mal = vulns.filter(isMalicious);
  if (mal.length) problems.push(`recorded as MALICIOUS (${mal.map((v) => v.id).slice(0, 3).join(", ")})`);
  const severe = vulns.filter((v) => !isMalicious(v) && isSevere(v));
  if (severe.length) problems.push(`known ${severe.length} high or critical vulnerabilit${severe.length === 1 ? "y" : "ies"} (${severe.map((v) => v.id).slice(0, 3).join(", ")})`);
  try {
    const meta = await io.registry(dep.ecosystem, dep.name, dep.version);
    if (!meta.exists) problems.push("the registry has no such package and version");
    else {
      const verdict = classifyLicense(meta.license);
      if (verdict === "disallowed") problems.push(`license ${meta.license} is not allowed`);
      else if (verdict === "unknown") problems.push(`license ${meta.license ?? "(none declared)"} is unknown, and unknown is not allowed`);
    }
  } catch (error) {
    unavailable = true;
    problems.push(`the registry could not be asked (${error instanceof Error ? error.message.slice(0, 80) : "error"}): a package is not added unchecked`);
  }
  return { ok: problems.length === 0, problems, unavailable };
}

export type Finding = { ecosystem: "npm" | "PyPI"; name: string; version: string; from: string; vulns: OsvVuln[]; malicious: boolean; severe: boolean; fixedIn: string[] };

/** The weekly scan: OSV for every pinned dependency. Unpinned ones cannot be checked and are reported by the pinning check. */
export async function weeklyScan(deps: ReadonlyArray<Dep & { ecosystem: "npm" | "PyPI" }>, osv: OsvBatch): Promise<{ findings: Finding[]; checked: number; skipped: number }> {
  const pinned = deps.filter((d) => (d.ecosystem === "npm" ? EXACT.test(d.spec) : /^==\s*\S+/.test(d.spec)));
  const queries = pinned.map((d) => ({ ecosystem: d.ecosystem, name: d.name, version: d.ecosystem === "npm" ? d.spec : d.spec.replace(/^==\s*/, "") }));
  const results = queries.length ? await osv(queries) : [];
  if (results.length !== queries.length) throw new Error("OSV_RESULT_COUNT_MISMATCH");
  const findings: Finding[] = [];
  results.forEach((vulns, i) => {
    if (!vulns.length) return;
    const q = queries[i]!;
    findings.push({ ...q, from: pinned[i]!.from, vulns, malicious: vulns.some(isMalicious), severe: vulns.some(isSevere), fixedIn: [...new Set(vulns.flatMap((v) => v.fixed ?? []))].sort() });
  });
  findings.sort((a, b) => Number(b.malicious) - Number(a.malicious) || Number(b.severe) - Number(a.severe) || a.name.localeCompare(b.name));
  return { findings, checked: queries.length, skipped: deps.length - pinned.length };
}

/** One roadmap task per package with a finding that needs action (malicious, or high/critical): plain words, with the fix when OSV names one. */
export function fixTasks(findings: readonly Finding[]): Array<{ title: string; description: string }> {
  return findings
    .filter((f) => f.malicious || f.severe)
    .map((f) => ({
      title: `${f.malicious ? "MALICIOUS package" : "Vulnerable package"}: ${f.name} ${f.version}`.slice(0, 200),
      description: `${f.malicious ? "OSV records this package as malicious" : `OSV lists ${f.vulns.length} known vulnerabilit${f.vulns.length === 1 ? "y" : "ies"}, at least one high or critical`} (${f.vulns.map((v) => v.id).slice(0, 4).join(", ")}). Found in ${f.from}. ${f.fixedIn.length ? `Fixed in: ${f.fixedIn.slice(0, 3).join(", ")}.` : "OSV names no fixed version: look for a replacement."} Update or remove it in one small pull request; the license rule applies to any replacement.`.slice(0, 1900),
    }));
}

// ---- what a change adds or changes ----

export type ChangedManifest = { file: string; before: string | null; after: string | null };
export type CheckedDep = Dep & { ecosystem: "npm" | "PyPI"; version: string };

/** Pure. The dependencies a change ADDS or whose version it CHANGES (a bump to a vulnerable or malicious version is as risky as a new package). Removed ones are not checked. */
export function changedDependencies(files: readonly ChangedManifest[]): CheckedDep[] {
  const out: CheckedDep[] = [];
  for (const f of files) {
    if (f.after === null) continue;
    const isNpm = /(^|\/)package\.json$/.test(f.file);
    const parse = (text: string | null): Dep[] => (text === null ? [] : isNpm ? manifestDeps(text, f.file).deps : requirementDeps(text, f.file));
    const before = new Map(parse(f.before).map((d) => [`${d.section}:${d.name}`, d.spec]));
    for (const d of parse(f.after)) {
      if (d.section === "peerDependencies") continue;
      if (before.get(`${d.section}:${d.name}`) === d.spec) continue;
      out.push({ ...d, ecosystem: isNpm ? "npm" : "PyPI", version: isNpm ? d.spec : d.spec.replace(/^==\s*/, "") });
    }
  }
  return out;
}

export type ChangeVerdict = { ok: boolean; checked: number; refusals: Array<{ file: string; name: string; version: string; problems: string[] }>; unavailable: string[] };

/** The gate's check on a pull request: every dependency it adds or changes. More than `max` is a refusal about the pull request (split it), never "unavailable": an outage on our side is retried forever, and a pull request this big would never be gated or closed. */
export async function checkChangedDependencies(files: readonly ChangedManifest[], known: readonly string[], io: { osv: OsvBatch; registry: Registry }, opts: { max?: number } = {}): Promise<ChangeVerdict> {
  const changed = changedDependencies(files);
  const max = opts.max ?? 40;
  const refusals: ChangeVerdict["refusals"] = [];
  const unavailable: string[] = [];
  if (changed.length > max) return { ok: false, checked: 0, refusals: [{ file: changed[0]!.from, name: "(too many)", version: "", problems: [`${changed.length} dependencies changed in one pull request; at most ${max} are checked at once: split it into smaller pull requests`] }], unavailable };
  for (const d of changed) {
    const v = await checkNewPackage({ name: d.name, version: d.version, ecosystem: d.ecosystem }, known, io);
    if (v.ok) continue;
    if (v.unavailable) unavailable.push(`${d.name} ${d.version}: ${v.problems.join("; ")}`);
    else refusals.push({ file: d.from, name: d.name, version: d.version, problems: v.problems });
  }
  return { ok: !refusals.length && !unavailable.length, checked: changed.length, refusals, unavailable };
}

/** Every dependency name the manifests had BEFORE the change: what a new name is compared against for typo-squats. */
export function knownDependencyNames(files: readonly ChangedManifest[]): string[] {
  const names = new Set<string>();
  for (const f of files) {
    if (f.before === null) continue;
    const deps = /(^|\/)package\.json$/.test(f.file) ? manifestDeps(f.before, f.file).deps : requirementDeps(f.before, f.file);
    for (const d of deps) names.add(d.name);
  }
  return [...names];
}
