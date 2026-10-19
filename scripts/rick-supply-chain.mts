#!/usr/bin/env -S npx tsx
/**
 * Supply-chain checks (read-only; the network calls have time limits and a failed lookup fails the check, it never passes it).
 *   npx tsx scripts/rick-supply-chain.mts pins [--repo <dir>]                     every dependency an exact version, the lockfile agrees (exit 1 otherwise)
 *   npx tsx scripts/rick-supply-chain.mts check-new --base origin/main [--repo]   each dependency the change ADDS: malicious, typo-squat, severe vulnerability, license (exit 1 otherwise)
 *   npx tsx scripts/rick-supply-chain.mts scan [--queue]                          the weekly scan: OSV for every pinned dependency; --queue writes one roadmap task per package that needs action
 * Test hooks: RICK_OSV_URL, RICK_NPM_REGISTRY_URL, RICK_PYPI_URL point the lookups at a stand-in server.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { checkNewPackage, fixTasks, lockedVersions, lockfileProblems, manifestDeps, pinningProblems, requirementDeps, splitPinExceptions, weeklyScan, type Dep, type OsvBatch, type OsvVuln, type Registry } from "../src/lib/rick-security/supply-chain";

const argv = process.argv.slice(2);
const cmd = argv[0];
const arg = (n: string) => {
  const i = argv.indexOf(n);
  return i >= 0 && argv[i + 1] ? argv[i + 1]! : null;
};
const repo = path.resolve(arg("--repo") || process.cwd());
const OSV = (process.env.RICK_OSV_URL || "https://api.osv.dev").replace(/\/$/, "");
const NPM = (process.env.RICK_NPM_REGISTRY_URL || "https://registry.npmjs.org").replace(/\/$/, "");
const PYPI = (process.env.RICK_PYPI_URL || "https://pypi.org").replace(/\/$/, "");

const git = (...a: string[]) => execFileSync("git", a, { cwd: repo, encoding: "utf8", maxBuffer: 256 * 1024 * 1024, timeout: 60_000 });
async function getJson(url: string, init?: RequestInit): Promise<{ status: number; json: unknown }> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) });
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  return { status: res.status, json };
}

const detailCache = new Map<string, OsvVuln>();
async function osvDetail(id: string, pkg: string): Promise<OsvVuln> {
  const key = `${id}|${pkg}`;
  if (detailCache.has(key)) return detailCache.get(key)!;
  const r = await getJson(`${OSV}/v1/vulns/${encodeURIComponent(id)}`);
  if (r.status !== 200 || !r.json || typeof r.json !== "object") throw new Error(`OSV detail for ${id}: HTTP ${r.status}`);
  const j = r.json as { summary?: string; database_specific?: { severity?: string }; affected?: Array<{ package?: { name?: string }; ranges?: Array<{ events?: Array<{ fixed?: string }> }> }> };
  const fixed = (j.affected ?? []).filter((a) => !a.package?.name || a.package.name.toLowerCase() === pkg.toLowerCase()).flatMap((a) => (a.ranges ?? []).flatMap((rg) => (rg.events ?? []).map((e) => e.fixed).filter((x): x is string => Boolean(x))));
  const v: OsvVuln = { id, summary: j.summary, severity: j.database_specific?.severity, fixed: [...new Set(fixed)] };
  detailCache.set(key, v);
  return v;
}
const osvBatch: OsvBatch = async (queries) => {
  const hits: string[][] = [];
  for (let i = 0; i < queries.length; i += 200) {
    const chunk = queries.slice(i, i + 200);
    const r = await getJson(`${OSV}/v1/querybatch`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ queries: chunk.map((q) => ({ package: { name: q.name, ecosystem: q.ecosystem }, version: q.version })) }) });
    const results = (r.json as { results?: Array<{ vulns?: Array<{ id: string }> }> } | null)?.results;
    if (r.status !== 200 || !Array.isArray(results) || results.length !== chunk.length) throw new Error(`OSV batch: HTTP ${r.status}`);
    for (const res of results) hits.push((res.vulns ?? []).map((v) => v.id));
  }
  // details (severity, fixed version) one after another with a few retries: a rate-limited or dropped request must not look like "no vulnerabilities"
  const out: OsvVuln[][] = [];
  for (let k = 0; k < queries.length; k++) {
    const row: OsvVuln[] = [];
    for (const id of hits[k]!) {
      let last: unknown;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          row.push(await osvDetail(id, queries[k]!.name));
          last = null;
          break;
        } catch (error) {
          last = error;
          await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
        }
      }
      if (last) throw last;
    }
    out.push(row);
  }
  return out;
};
const registry: Registry = async (eco, name, version) => {
  if (eco === "npm") {
    const r = await getJson(`${NPM}/${name.replace("/", "%2F")}/${encodeURIComponent(version)}`);
    if (r.status === 404) return { license: null, exists: false };
    if (r.status !== 200 || !r.json || typeof r.json !== "object") throw new Error(`registry: HTTP ${r.status}`);
    const lic = (r.json as { license?: string | { type?: string } }).license;
    return { license: typeof lic === "string" ? lic : lic?.type ?? null, exists: true };
  }
  const r = await getJson(`${PYPI}/pypi/${encodeURIComponent(name)}/${encodeURIComponent(version)}/json`);
  if (r.status === 404) return { license: null, exists: false };
  if (r.status !== 200 || !r.json || typeof r.json !== "object") throw new Error(`registry: HTTP ${r.status}`);
  const info = (r.json as { info?: { license?: string; license_expression?: string; classifiers?: string[] } }).info ?? {};
  const fromClassifier = (info.classifiers ?? []).find((c) => c.startsWith("License :: OSI Approved ::"))?.split("::").pop()?.trim() ?? null;
  return { license: info.license_expression || (info.license && info.license.length < 80 ? info.license : null) || fromClassifier, exists: true };
};

type Manifest = { file: string; deps: Array<Dep & { ecosystem: "npm" | "PyPI" }>; lock: string | null };
const tracked = () => git("ls-files", "-z").split("\0").filter((f) => /(^|\/)(package\.json|requirements[^/]*\.txt)$/.test(f) && !/(^|\/)node_modules\//.test(f));
function readManifests(): { manifests: Manifest[]; errors: string[] } {
  const manifests: Manifest[] = [];
  const errors: string[] = [];
  for (const file of tracked()) {
    let text: string;
    try {
      text = fs.readFileSync(path.join(repo, file), "utf8");
    } catch {
      continue;
    }
    if (file.endsWith("package.json")) {
      const r = manifestDeps(text, file);
      if (r.error) errors.push(r.error);
      const lockFile = path.join(path.dirname(path.join(repo, file)), "package-lock.json");
      manifests.push({ file, deps: r.deps.map((d) => ({ ...d, ecosystem: "npm" as const })), lock: fs.existsSync(lockFile) ? fs.readFileSync(lockFile, "utf8") : null });
    } else manifests.push({ file, deps: requirementDeps(text, file).map((d) => ({ ...d, ecosystem: "PyPI" as const })), lock: null });
  }
  return { manifests, errors };
}

async function main(): Promise<number> {
  if (cmd === "pins") {
    const { manifests, errors } = readManifests();
    const all: Array<{ file: string; dep: Dep; why: string }> = [];
    const other: string[] = [...errors];
    let deps = 0;
    for (const m of manifests) {
      deps += m.deps.length;
      for (const p of pinningProblems(m.deps)) all.push({ file: m.file, dep: p.dep, why: p.why });
      if (m.file.endsWith("package.json") && m.deps.some((d) => d.section !== "peerDependencies")) {
        if (!m.lock) other.push(`${m.file}: no package-lock.json next to it`);
        else {
          const l = lockedVersions(m.lock);
          if (l.error) other.push(`${m.file}: ${l.error}`);
          else for (const p of lockfileProblems(m.deps.filter((d) => d.section !== "peerDependencies"), l.versions)) all.push({ file: m.file, dep: p.dep, why: p.why });
        }
      }
    }
    let exceptions: Record<string, string> = {};
    try {
      exceptions = JSON.parse(fs.readFileSync(path.join(repo, "rick", "security", "pin-exceptions.json"), "utf8")) as Record<string, string>;
    } catch {
      exceptions = {};
    }
    const { failing, waiting } = splitPinExceptions(all, exceptions);
    const lines = [...other, ...failing.map((p) => `${p.file}: ${p.dep.name} ${p.why}`)];
    for (const l of lines) console.log(`  ${l}`);
    for (const w of waiting) console.log(`  waiting (${w.file}): ${w.dep.name} ${w.why}: ${w.reason}`);
    console.log(`SUPPLY_CHAIN_PINS=${lines.length ? "FAIL" : "PASS"} manifests=${manifests.length} dependencies=${deps} problems=${lines.length} waitingForTheInstall=${waiting.length}`);
    return lines.length ? 1 : 0;
  }
  if (cmd === "check-new") {
    const base = arg("--base") || "origin/main";
    const { manifests } = readManifests();
    let problems = 0;
    let checked = 0;
    const known = new Set<string>(manifests.flatMap((m) => m.deps.map((d) => d.name)));
    for (const m of manifests) {
      let before: Dep[] = [];
      try {
        const old = git("show", `${base}:${m.file}`);
        before = m.file.endsWith("package.json") ? manifestDeps(old, m.file).deps : requirementDeps(old, m.file);
      } catch {
        before = []; // a new manifest: every dependency in it is new
      }
      const had = new Set(before.map((d) => d.name));
      for (const d of m.deps.filter((x) => !had.has(x.name) && x.section !== "peerDependencies")) {
        checked += 1;
        const version = m.ecosystem === "npm" ? d.spec : d.spec.replace(/^==\s*/, "");
        const v = await checkNewPackage({ name: d.name, version, ecosystem: d.ecosystem }, [...known].filter((k) => k !== d.name), { osv: osvBatch, registry });
        if (!v.ok) {
          problems += 1;
          console.log(`  ${m.file}: NEW ${d.name} ${version}`);
          for (const p of v.problems) console.log(`    - ${p}`);
        }
      }
    }
    console.log(`SUPPLY_CHAIN_NEW=${problems ? "FAIL" : "PASS"} newDependencies=${checked} refused=${problems}`);
    return problems ? 1 : 0;
  }
  if (cmd === "scan") {
    const { manifests } = readManifests();
    const deps = manifests.flatMap((m) => m.deps).filter((d) => d.section !== "peerDependencies");
    const r = await weeklyScan(deps, osvBatch);
    for (const f of r.findings) console.log(`  ${f.malicious ? "MALICIOUS " : f.severe ? "SEVERE    " : "known     "} ${f.name} ${f.version} (${f.from}): ${f.vulns.map((v) => v.id).slice(0, 4).join(", ")}${f.fixedIn.length ? ` fixed in ${f.fixedIn.slice(0, 2).join(", ")}` : ""}`);
    const tasks = fixTasks(r.findings);
    let queued = 0;
    if (argv.includes("--queue") && tasks.length) {
      const order = await import("../control-center/lib/roadmap-order.js");
      const existing = new Set((order.readInbox(process.env) as Array<{ title?: string }>).map((e) => e.title));
      for (const t of tasks) {
        if (existing.has(t.title)) continue;
        const added = order.addInboxEntry({ title: t.title, description: t.description }, process.env) as { ok: boolean; error?: string };
        if (!added.ok) throw new Error(`could not queue "${t.title}": ${added.error}`);
        queued += 1;
      }
    }
    console.log(`SUPPLY_CHAIN_SCAN checked=${r.checked} skippedUnpinned=${r.skipped} findings=${r.findings.length} needAction=${tasks.length} queued=${queued}`);
    return r.findings.some((f) => f.malicious || f.severe) ? 1 : 0;
  }
  console.log("usage: rick-supply-chain.mts pins|check-new|scan (see the header of this file)");
  return 1;
}
main().then(
  (code) => process.exit(code),
  (error) => {
    console.log(`SUPPLY_CHAIN=FAIL ${error instanceof Error ? `${error.message}${(error as { cause?: { code?: string; message?: string } }).cause ? ` (${(error as { cause?: { code?: string; message?: string } }).cause?.code ?? ""} ${(error as { cause?: { message?: string } }).cause?.message ?? ""})` : ""}`.slice(0, 300) : String(error)}`);
    process.exit(1);
  },
);
