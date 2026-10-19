import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { checkNewPackage, editDistance, fixTasks, lockedVersions, lockfileProblems, manifestDeps, pinningProblems, requirementDeps, splitPinExceptions, typosquatSuspects, weeklyScan, type OsvBatch, type Registry } from "./supply-chain";

const pkg = (o: Record<string, unknown>) => JSON.stringify(o);

test("pinning: only an exact version passes; ranges, floating tags, URLs, branches and aliases to a range are all named", () => {
  const { deps, error } = manifestDeps(pkg({ dependencies: { a: "1.2.3", b: "^1.2.3", c: "~1.2.3", d: "latest", e: "*", f: "git+https://github.com/x/y.git", g: "github:x/y", h: "x/y", i: "file:../z", j: "1.2.3-beta.1", k: ">=1.0.0", l: "npm:real@^2.0.0", m: "" }, devDependencies: { n: "4" } }));
  assert.equal(error, null);
  const bad = pinningProblems(deps).map((p) => p.dep.name);
  assert.deepEqual(bad.sort(), ["b", "c", "d", "e", "f", "g", "h", "i", "k", "l", "m", "n"].sort());
  assert.ok(!bad.includes("a") && !bad.includes("j"), "exact and exact-prerelease pass");
  assert.match(manifestDeps("{not json").error ?? "", /not valid JSON/);
});

test("pinning, Python: == a version or a git URL fixed to a full commit passes; a bare name, a range or a branch does not", () => {
  const deps = requirementDeps(["# comment", "", "-r other.txt", "numpy==1.26.4", "requests>=2", "flask", "pkg[extra]==2.0.0", "git-only @ git+https://github.com/o/r.git@d108732cd57788ec86bc857d99a6cabd66663d68", "branchy @ git+https://github.com/o/r.git@main", "torch==2.14.1  # tested"].join("\n"));
  assert.deepEqual(pinningProblems(deps).map((p) => p.dep.name).sort(), ["branchy", "flask", "requests"]);
});

test("lockfile: a pinned version that the lockfile does not have, or that is missing from it, is a problem; an agreeing lockfile is not", () => {
  const lock = JSON.stringify({ lockfileVersion: 3, packages: { "": {}, "node_modules/a": { version: "1.2.3" }, "node_modules/@s/b": { version: "2.0.0" }, "node_modules/a/node_modules/nested": { version: "9.9.9" } } });
  const l = lockedVersions(lock);
  assert.equal(l.error, null);
  assert.equal(l.versions.get("@s/b"), "2.0.0");
  assert.equal(l.versions.has("nested"), false, "only top-level entries");
  const deps = manifestDeps(pkg({ dependencies: { a: "1.2.3", "@s/b": "2.0.1", c: "3.0.0" } })).deps;
  assert.deepEqual(lockfileProblems(deps, l.versions).map((p) => `${p.dep.name}: ${p.why}`), ["@s/b: pinned 2.0.1 but the lockfile has 2.0.0", "c: not in the lockfile"]);
  assert.match(lockedVersions("{bad").error ?? "", /not valid JSON/);
  assert.match(lockedVersions(JSON.stringify({ packages: {} })).error ?? "", /lists no packages/);
});

test("pin exceptions: a file with a written reason is 'waiting', anything else (no entry, a one-word reason) still fails", () => {
  const dep = { name: "x", spec: "*", section: "requirements", from: "a.txt" };
  const problems = [{ file: "a.txt", dep, why: "w" }, { file: "b.txt", dep, why: "w" }, { file: "c.txt", dep, why: "w" }];
  const r = splitPinExceptions(problems, { "a.txt": "Installed on the 3090 PC only, pinned at the first install.", "c.txt": "later" });
  assert.deepEqual(r.waiting.map((p) => p.file), ["a.txt"]);
  assert.deepEqual(r.failing.map((p) => p.file), ["b.txt", "c.txt"]);
});

test("typo-squats: one edit away from a known or very popular name, or the same letters with other separators, is a suspect; an equal name and an unrelated name are not", () => {
  assert.deepEqual(typosquatSuspects("lodahs", ["lodash"]), ["lodash"]);
  assert.deepEqual(typosquatSuspects("wss", ["ws"]), [], "a very short name is not guessed at");
  assert.deepEqual(typosquatSuspects("reacts", ["react"]), ["react"]);
  assert.deepEqual(typosquatSuspects("cross_env", ["cross-env"]), ["cross-env"]);
  assert.deepEqual(typosquatSuspects("lodash", ["lodash"]), [], "the package itself is not its own suspect");
  assert.deepEqual(typosquatSuspects("tailwind-merge", ["tailwindcss"]), []);
  assert.deepEqual(typosquatSuspects("expresss", ["express"]), ["express"]);
  assert.equal(editDistance("kitten", "sitting"), 3);
  assert.equal(editDistance("lodash", "lodahs"), 1, "a swap of two neighbours is one edit");
});

const io = (opts: { vulns?: Array<{ id: string; severity?: string }>; license?: string | null; exists?: boolean; osvThrows?: boolean; registryThrows?: boolean } = {}): { osv: OsvBatch; registry: Registry } => ({
  osv: async () => {
    if (opts.osvThrows) throw new Error("timeout");
    return [opts.vulns ?? []];
  },
  registry: async () => {
    if (opts.registryThrows) throw new Error("down");
    return { license: opts.license === undefined ? "MIT" : opts.license, exists: opts.exists ?? true };
  },
});
const NEW = { name: "left-pad-ish", version: "1.0.0", ecosystem: "npm" as const };

test("a new package is accepted only when nothing is wrong, and every problem is listed", async () => {
  assert.deepEqual(await checkNewPackage(NEW, ["react"], io()), { ok: true, problems: [] });
  const mal = await checkNewPackage(NEW, [], io({ vulns: [{ id: "MAL-2024-1" }] }));
  assert.equal(mal.ok, false);
  assert.match(mal.problems.join("\n"), /MALICIOUS \(MAL-2024-1\)/);
  assert.match((await checkNewPackage(NEW, [], io({ vulns: [{ id: "GHSA-x", severity: "HIGH" }] }))).problems.join("\n"), /high or critical/);
  assert.equal((await checkNewPackage(NEW, [], io({ vulns: [{ id: "GHSA-y", severity: "LOW" }] }))).ok, true, "a low-severity advisory alone does not refuse a new package");
  assert.match((await checkNewPackage({ ...NEW, name: "lodahs" }, [], io())).problems.join("\n"), /one step from lodash/);
  assert.match((await checkNewPackage({ ...NEW, version: "^1.0.0" }, [], io())).problems.join("\n"), /not an exact version/);
  const many = await checkNewPackage({ ...NEW, name: "reactt" }, [], io({ vulns: [{ id: "MAL-1" }], license: "GPL-3.0" }));
  assert.equal(many.problems.length >= 3, true);
});

test("licenses follow Michael's rule: copyleft and non-commercial are refused, and so is an unknown or missing license; MIT, Apache and BSD pass", async () => {
  for (const [license, ok] of [["MIT", true], ["Apache-2.0", true], ["BSD-3-Clause", true], ["ISC", true], ["GPL-3.0", false], ["AGPL-3.0", false], ["CC-BY-NC-4.0", false], [null, false], ["Some Custom License", false]] as const) {
    const v = await checkNewPackage(NEW, [], io({ license }));
    assert.equal(v.ok, ok, String(license));
    if (!ok) assert.match(v.problems.join("\n"), /license/);
  }
});

test("fail closed: a package that does not exist, or a lookup that cannot be made, is refused, never passed", async () => {
  assert.match((await checkNewPackage(NEW, [], io({ exists: false }))).problems.join("\n"), /no such package/);
  const a = await checkNewPackage(NEW, [], io({ osvThrows: true }));
  assert.equal(a.ok, false);
  assert.match(a.problems.join("\n"), /vulnerability database could not be asked/);
  const b = await checkNewPackage(NEW, [], io({ registryThrows: true }));
  assert.equal(b.ok, false);
  assert.match(b.problems.join("\n"), /registry could not be asked/);
});

test("weekly scan: only pinned dependencies are checked; findings are grouped per package, malicious first, with the fixed versions; a short answer from OSV is an error", async () => {
  const deps = [
    ...manifestDeps(pkg({ dependencies: { a: "1.0.0", b: "2.0.0", c: "^3.0.0", d: "4.0.0" } }), "package.json").deps.map((d) => ({ ...d, ecosystem: "npm" as const })),
    ...requirementDeps("py==1.1.1\nloose").map((d) => ({ ...d, ecosystem: "PyPI" as const })),
  ];
  const osv: OsvBatch = async (qs) => qs.map((q) => (q.name === "b" ? [{ id: "GHSA-1", severity: "CRITICAL", fixed: ["2.0.1"] }] : q.name === "d" ? [{ id: "MAL-9" }] : q.name === "py" ? [{ id: "PYSEC-1", severity: "LOW", fixed: ["1.1.2"] }] : []));
  const r = await weeklyScan(deps, osv);
  assert.equal(r.checked, 4, "a, b, d and py; c and loose are not pinned");
  assert.equal(r.skipped, 2);
  assert.deepEqual(r.findings.map((f) => f.name), ["d", "b", "py"]);
  assert.deepEqual(r.findings.map((f) => [f.malicious, f.severe]), [[true, false], [false, true], [false, false]]);
  assert.deepEqual(r.findings[1]!.fixedIn, ["2.0.1"]);
  await assert.rejects(weeklyScan(deps, async () => []), /OSV_RESULT_COUNT_MISMATCH/);
  const tasks = fixTasks(r.findings);
  assert.deepEqual(tasks.map((t) => t.title), ["MALICIOUS package: d 4.0.0", "Vulnerable package: b 2.0.0"], "the low-severity one needs no task");
  assert.match(tasks[1]!.description, /Fixed in: 2\.0\.1/);
});

// ---- the real script, with a stand-in OSV / registry server and a temporary git repository ----

async function stub(): Promise<{ url: string; close: () => Promise<void> }> {
  const server = http.createServer((req, res) => {
    const url = req.url ?? "";
    const send = (code: number, body: unknown) => {
      res.writeHead(code, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      if (url === "/v1/querybatch") {
        const qs = (JSON.parse(body) as { queries: Array<{ package: { name: string } }> }).queries;
        return send(200, { results: qs.map((q) => ({ vulns: q.package.name === "evil-pkg" ? [{ id: "MAL-1" }] : q.package.name === "old-lib" ? [{ id: "GHSA-OLD" }] : undefined })) });
      }
      if (url.startsWith("/v1/vulns/GHSA-OLD")) return send(200, { id: "GHSA-OLD", summary: "bad", database_specific: { severity: "HIGH" }, affected: [{ package: { name: "old-lib" }, ranges: [{ events: [{ introduced: "0" }, { fixed: "2.0.1" }] }] }] });
      if (url.startsWith("/v1/vulns/MAL-1")) return send(200, { id: "MAL-1", summary: "malware" });
      const m = /^\/(.+)\/(\d[^/]*)$/.exec(url);
      if (m) return m[1] === "ghost-pkg" ? send(404, {}) : send(200, { license: m[1] === "gpl-pkg" ? "GPL-3.0" : "MIT" });
      send(404, {});
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => new Promise((r) => server.close(() => r())) };
}

function runScript(args: string[], env: Record<string, string>): Promise<{ code: number | null; out: string }> {
  return new Promise((resolve) => {
    const child = spawn(path.join(process.cwd(), "node_modules", ".bin", "tsx"), [path.join(process.cwd(), "scripts", "rick-supply-chain.mts"), ...args], { env: { HOME: process.env.HOME ?? "", PATH: "/usr/bin:/bin", ...env }, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("close", (code) => resolve({ code, out }));
  });
}

test("the real script: pins passes then fails on a range; check-new refuses a malicious, a typo-squat, a copyleft, a missing package and a severe vulnerability, and passes a clean one; scan finds a severe package and queues one task once", { timeout: 180_000 }, async () => {
  const s = await stub();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "supply-"));
  const git = (...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const write = (rel: string, text: string) => fs.writeFileSync(path.join(dir, rel), text);
  const lockFor = (deps: Record<string, string>) => JSON.stringify({ lockfileVersion: 3, packages: { "": {}, ...Object.fromEntries(Object.entries(deps).map(([n, v]) => [`node_modules/${n}`, { version: v }])) } });
  const env = { RICK_OSV_URL: s.url, RICK_NPM_REGISTRY_URL: s.url, RICK_PYPI_URL: s.url, RICK_ROADMAP_INBOX_FILE: path.join(dir, "inbox.json") };
  try {
    git("init", "-q", "-b", "main");
    write("package.json", pkg({ name: "t", dependencies: { react: "19.0.0" } }));
    write("package-lock.json", lockFor({ react: "19.0.0" }));
    git("add", ".");
    git("commit", "-q", "-m", "base");
    git("update-ref", "refs/remotes/origin/main", "HEAD");
    const ok = await runScript(["pins", "--repo", dir], env);
    assert.equal(ok.code, 0, ok.out);
    assert.match(ok.out, /SUPPLY_CHAIN_PINS=PASS/);
    // a range, and a lockfile that disagrees
    write("package.json", pkg({ name: "t", dependencies: { react: "^19.0.0", zod: "4.0.0" } }));
    git("commit", "-q", "-am", "ranges");
    const bad = await runScript(["pins", "--repo", dir], env);
    assert.equal(bad.code, 1);
    assert.match(bad.out, /react a range, not an exact version/);
    assert.match(bad.out, /zod not in the lockfile/);
    // new packages
    for (const [name, version, expected] of [["evil-pkg", "1.0.0", /MALICIOUS/], ["reactt", "1.0.0", /typo-squat/], ["gpl-pkg", "1.0.0", /license GPL-3\.0 is not allowed/], ["ghost-pkg", "1.0.0", /no such package/], ["old-lib", "1.0.0", /high or critical/], ["nice-new", "1.0.0", null]] as const) {
      write("package.json", pkg({ name: "t", dependencies: { react: "19.0.0", [name]: version } }));
      write("package-lock.json", lockFor({ react: "19.0.0", [name]: version }));
      const r = await runScript(["check-new", "--base", "origin/main", "--repo", dir], env);
      if (expected) {
        assert.equal(r.code, 1, `${name}: ${r.out}`);
        assert.match(r.out, expected, `${name}: ${r.out}`);
        assert.match(r.out, /SUPPLY_CHAIN_NEW=FAIL/);
      } else {
        assert.equal(r.code, 0, `${name}: ${r.out}`);
        assert.match(r.out, /SUPPLY_CHAIN_NEW=PASS newDependencies=1 refused=0/);
      }
      git("add", "-A");
    }
    // the weekly scan finds the severe package, and --queue writes one task, once
    write("package.json", pkg({ name: "t", dependencies: { react: "19.0.0", "old-lib": "1.0.0" } }));
    write("package-lock.json", lockFor({ react: "19.0.0", "old-lib": "1.0.0" }));
    git("add", "-A");
    git("commit", "-q", "-m", "old lib");
    const scan = await runScript(["scan", "--queue", "--repo", dir], env);
    assert.equal(scan.code, 1, scan.out);
    assert.match(scan.out, /SEVERE\s+old-lib 1\.0\.0 .*GHSA-OLD fixed in 2\.0\.1/);
    assert.match(scan.out, /SUPPLY_CHAIN_SCAN checked=2 .*findings=1 needAction=1 queued=1/);
    const again = await runScript(["scan", "--queue", "--repo", dir], env);
    assert.match(again.out, /queued=0/, "the same task is not queued twice");
    const inbox = JSON.parse(fs.readFileSync(path.join(dir, "inbox.json"), "utf8")) as { entries: Array<{ title: string; description: string }> };
    assert.equal(inbox.entries.length, 1);
    assert.match(inbox.entries[0]!.title, /Vulnerable package: old-lib 1\.0\.0/);
    // an unreachable database is a failure, not a clean scan
    const down = await runScript(["scan", "--repo", dir], { ...env, RICK_OSV_URL: "http://127.0.0.1:1" });
    assert.equal(down.code, 1);
    assert.match(down.out, /SUPPLY_CHAIN=FAIL/);
  } finally {
    await s.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
