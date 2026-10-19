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
import { readManifests } from "../src/lib/rick-security/supply-chain-fs";
import { makeIo } from "../src/lib/rick-security/supply-chain-io";
import { checkChangedDependencies, knownDependencyNames, fixTasks, lockedVersions, lockfileProblems, pinningProblems, splitPinExceptions, weeklyScan, type ChangedManifest, type Dep } from "../src/lib/rick-security/supply-chain";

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

const git = (...a: string[]) => execFileSync("git", a, { cwd: repo, encoding: "utf8", maxBuffer: 256 * 1024 * 1024, timeout: 60_000, killSignal: "SIGKILL" });
const { osv: osvBatch, registry } = makeIo();

async function main(): Promise<number> {
  if (cmd === "pins") {
    const { manifests, errors } = readManifests(repo);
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
    const { manifests } = readManifests(repo);
    const changes: ChangedManifest[] = manifests.map((m) => {
      let before: string | null = null;
      try {
        before = git("show", `${base}:${m.file}`);
      } catch {
        before = null; // a new manifest: everything in it is new
      }
      return { file: m.file, before, after: fs.readFileSync(path.join(repo, m.file), "utf8") };
    });
    const known = [...new Set([...knownDependencyNames(changes), ...manifests.filter((m) => !changes.some((c) => c.file === m.file && c.before !== c.after)).flatMap((m) => m.deps.map((d) => d.name))])];
    const v = await checkChangedDependencies(changes, known, { osv: osvBatch, registry }, { max: 25 });
    for (const r of v.refusals) {
      console.log(`  ${r.file}: ${r.name} ${r.version}`);
      for (const p of r.problems) console.log(`    - ${p}`);
    }
    for (const u of v.unavailable) console.log(`  could not be checked: ${u}`);
    console.log(`SUPPLY_CHAIN_NEW=${v.ok ? "PASS" : "FAIL"} newOrChangedDependencies=${v.checked} refused=${v.refusals.length} unavailable=${v.unavailable.length}`);
    return v.ok ? 0 : 1;
  }
  if (cmd === "scan") {
    const { manifests } = readManifests(repo);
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
