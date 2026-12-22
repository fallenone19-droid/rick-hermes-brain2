import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { publishFailureKind } from "../rick-loop-doctor/decide";
import { runWeeklySupplyChainScanIfDue } from "./supply-chain-weekly";
import { makeIo } from "./supply-chain-io";
import { PIN_EXCEPTIONS, changedDependencies, cvssV3Score, severityWord, checkChangedDependencies, checkNewPackage, editDistance, fixTasks, lockedVersions, lockfileProblems, manifestDeps, pinningProblems, requirementDeps, splitPinExceptions, typosquatSuspects, weeklyScan, type OsvBatch, type Registry } from "./supply-chain";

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

test("the one built-in pin exception is the image requirements, with a written reason, so the pin check passes on this repository", () => {
  assert.deepEqual(Object.keys(PIN_EXCEPTIONS), ["rick/toolkit/image/requirements.txt"]);
  assert.ok(PIN_EXCEPTIONS["rick/toolkit/image/requirements.txt"]!.length >= 20);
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
  assert.deepEqual(await checkNewPackage(NEW, ["react"], io()), { ok: true, problems: [], unavailable: false });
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

async function stub(opts: { flakyDetails?: number; detailsDown?: boolean } = {}): Promise<{ url: string; close: () => Promise<void>; detailCalls: () => number }> {
  let detailCalls = 0;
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
        return send(200, { results: qs.map((q) => ({ vulns: q.package.name === "evil-pkg" ? [{ id: "MAL-1" }] : q.package.name === "old-lib" ? [{ id: "GHSA-OLD" }] : q.package.name === "pysec-lib" ? [{ id: "PYSEC-1" }] : undefined })) });
      }
      if (url.startsWith("/v1/vulns/GHSA-OLD")) {
        detailCalls += 1;
        if (opts.detailsDown || detailCalls <= (opts.flakyDetails ?? 0)) return send(503, {});
      }
      if (url.startsWith("/v1/vulns/GHSA-OLD")) return send(200, { id: "GHSA-OLD", summary: "bad", database_specific: { severity: "HIGH" }, affected: [{ package: { name: "old-lib" }, ranges: [{ events: [{ introduced: "0" }, { fixed: "2.0.1" }] }] }] });
      if (url.startsWith("/v1/vulns/PYSEC-1")) return send(200, { id: "PYSEC-1", summary: "record with only a CVSS vector", severity: [{ type: "CVSS_V3", score: "CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H" }], affected: [{ package: { name: "pysec-lib" }, ranges: [{ events: [{ fixed: "3.0" }] }] }] });
      if (url.startsWith("/v1/vulns/MAL-1")) return send(200, { id: "MAL-1", summary: "malware" });
      const m = /^\/(.+)\/(\d[^/]*)$/.exec(url);
      if (m) return m[1] === "ghost-pkg" ? send(404, {}) : send(200, { license: m[1] === "gpl-pkg" ? "GPL-3.0" : "MIT" });
      send(404, {});
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => new Promise((r) => server.close(() => r())), detailCalls: () => detailCalls };
}

function runScript(args: string[], env: Record<string, string>): Promise<{ code: number | null; out: string }> {
  return new Promise((resolve) => {
    const child = spawn(path.join(process.cwd(), "node_modules", ".bin", "tsx"), [path.join(process.cwd(), "scripts", "rick-supply-chain.mts"), ...args], { env: { HOME: process.env.HOME ?? "", PATH: "/usr/bin:/bin", ...env } as unknown as NodeJS.ProcessEnv, stdio: ["ignore", "pipe", "pipe"] });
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
        assert.match(r.out, /SUPPLY_CHAIN_NEW=PASS newOrChangedDependencies=1 refused=0 unavailable=0/);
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

test("changedDependencies: a dependency the change ADDS or whose version it CHANGES is checked (a bump counts); unchanged, removed and peer ones are not; a deleted manifest adds nothing", () => {
  const before = pkg({ dependencies: { keep: "1.0.0", bump: "1.0.0", gone: "1.0.0" }, devDependencies: { dev: "1.0.0" } });
  const after = pkg({ dependencies: { keep: "1.0.0", bump: "1.0.1", added: "2.0.0" }, devDependencies: { dev: "1.0.0", devadded: "3.0.0" }, peerDependencies: { peer: "^1" } });
  const got = changedDependencies([{ file: "package.json", before, after }]).map((d) => `${d.name}@${d.version}`);
  assert.deepEqual(got.sort(), ["added@2.0.0", "bump@1.0.1", "devadded@3.0.0"]);
  assert.deepEqual(changedDependencies([{ file: "package.json", before, after: null }]), []);
  assert.deepEqual(changedDependencies([{ file: "req.txt", before: "a==1.0\nb==2.0\n", after: "a==1.0\nb==2.1\nc==3.0\n" }]).map((d) => `${d.name}@${d.version}`).sort(), ["b@2.1", "c@3.0"]);
  assert.equal(changedDependencies([{ file: "new/package.json", before: null, after: pkg({ dependencies: { x: "1.0.0" } }) }]).length, 1, "a new manifest: everything in it is new");
});

test("checkChangedDependencies: refusals and 'could not be checked' are kept apart; more than the allowed number is a refusal to split the pull request, never silently skipped", async () => {
  const after = pkg({ dependencies: { a: "1.0.0", b: "1.0.0" } });
  const files = [{ file: "package.json", before: pkg({ dependencies: {} }), after }];
  const bad = await checkChangedDependencies(files, [], { osv: async (qs) => qs.map((q) => (q.name === "a" ? [{ id: "MAL-1" }] : [])), registry: async () => ({ license: "MIT", exists: true }) });
  assert.equal(bad.ok, false);
  assert.deepEqual(bad.refusals.map((r) => r.name), ["a"]);
  assert.deepEqual(bad.unavailable, []);
  const down = await checkChangedDependencies(files, [], { osv: async () => { throw new Error("offline"); }, registry: async () => ({ license: "MIT", exists: true }) });
  assert.equal(down.ok, false);
  assert.deepEqual(down.refusals, [], "an outage is not a verdict on the package");
  assert.equal(down.unavailable.length, 2);
  const many = await checkChangedDependencies(files, [], { osv: async (qs) => qs.map(() => []), registry: async () => ({ license: "MIT", exists: true }) }, { max: 1 });
  assert.equal(many.ok, false);
  assert.deepEqual(many.unavailable, []);
  assert.match(many.refusals[0]!.problems[0]!, /at most 1 are checked at once/);
  const fine = await checkChangedDependencies(files, [], { osv: async (qs) => qs.map(() => []), registry: async () => ({ license: "MIT", exists: true }) });
  assert.deepEqual({ ok: fine.ok, checked: fine.checked }, { ok: true, checked: 2 });
});

test("the real lookups: a flaky vulnerability-detail answer is retried and still found; one that never answers is an ERROR, never 'no vulnerabilities'", { timeout: 60_000 }, async () => {
  const flaky = await stub({ flakyDetails: 2 });
  const dead = await stub({ detailsDown: true });
  try {
    const sleep = async () => {};
    const ok = await makeIo({ env: { RICK_OSV_URL: flaky.url } as unknown as NodeJS.ProcessEnv, sleep }).osv([{ ecosystem: "npm", name: "old-lib", version: "1.0.0" }]);
    assert.deepEqual(ok[0]!.map((v) => [v.id, v.severity, v.fixed]), [["GHSA-OLD", "HIGH", ["2.0.1"]]]);
    assert.equal(flaky.detailCalls(), 3, "two failures then the answer");
    await assert.rejects(makeIo({ env: { RICK_OSV_URL: dead.url } as unknown as NodeJS.ProcessEnv, sleep }).osv([{ ecosystem: "npm", name: "old-lib", version: "1.0.0" }]), /OSV detail for GHSA-OLD/);
    await assert.rejects(makeIo({ env: { RICK_OSV_URL: "http://127.0.0.1:1" } as unknown as NodeJS.ProcessEnv, sleep, timeoutMs: 2000 }).osv([{ ecosystem: "npm", name: "x", version: "1.0.0" }]));
  } finally {
    await flaky.close();
    await dead.close();
  }
});

function weeklyRepo(deps: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "supply-weekly-"));
  execFileSync("git", ["init", "-q", "-b", "main"], { cwd: dir });
  fs.writeFileSync(path.join(dir, "package.json"), pkg({ name: "t", dependencies: deps }));
  execFileSync("git", ["add", "."], { cwd: dir });
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "x"], { cwd: dir });
  return dir;
}

test("the doctor's weekly scan: runs when due, queues one task per package that needs action (never twice), stamps the result, then waits a week; a scan that cannot be made is not stamped as done and is retried within the hour", { timeout: 60_000 }, async () => {
  const dir = weeklyRepo({ "old-lib": "1.0.0", react: "19.0.0" });
  const hermes = fs.mkdtempSync(path.join(os.tmpdir(), "supply-hermes-"));
  const queued: string[] = [];
  const osv = async (qs: Array<{ name: string }>) => qs.map((q) => (q.name === "old-lib" ? [{ id: "GHSA-OLD", severity: "HIGH", fixed: ["2.0.1"] }] : []));
  const addTask = (t: { title: string }) => (queued.push(t.title), true);
  const t0 = new Date("2026-10-19T12:00:00Z");
  try {
    const line = await runWeeklySupplyChainScanIfDue({ hermesHome: hermes, repoDir: dir, now: t0, osv, addTask, existingTitles: () => queued });
    assert.match(line ?? "", /Weekly supply-chain scan: 2 pinned dependencies checked, 1 with known problems, 1 need action, 1 queued/);
    assert.deepEqual(queued, ["Vulnerable package: old-lib 1.0.0"]);
    const stamp = JSON.parse(fs.readFileSync(path.join(hermes, "rick-loop-doctor", "supply-chain-last.json"), "utf8"));
    assert.deepEqual({ ok: stamp.ok, checked: stamp.checked, needAction: stamp.needAction, queued: stamp.queued }, { ok: true, checked: 2, needAction: 1, queued: 1 });
    assert.equal(await runWeeklySupplyChainScanIfDue({ hermesHome: hermes, repoDir: dir, now: new Date(t0.getTime() + 3 * 86_400_000), osv, addTask, existingTitles: () => queued }), null, "not due for a week");
    const again = await runWeeklySupplyChainScanIfDue({ hermesHome: hermes, repoDir: dir, now: new Date(t0.getTime() + 8 * 86_400_000), osv, addTask, existingTitles: () => queued });
    assert.match(again ?? "", /1 need action(?!, \d+ queued)/, "the same task is not queued twice");
    assert.equal(queued.length, 1);
    // an outage
    const hermes2 = fs.mkdtempSync(path.join(os.tmpdir(), "supply-hermes-"));
    const down = async () => { throw new Error("OSV batch: HTTP 503"); };
    const fail = await runWeeklySupplyChainScanIfDue({ hermesHome: hermes2, repoDir: dir, now: t0, osv: down, addTask });
    assert.match(fail ?? "", /could not run \(OSV batch: HTTP 503\); it is tried again within the hour/);
    const s2 = JSON.parse(fs.readFileSync(path.join(hermes2, "rick-loop-doctor", "supply-chain-last.json"), "utf8"));
    assert.equal(s2.ok, false);
    assert.equal(await runWeeklySupplyChainScanIfDue({ hermesHome: hermes2, repoDir: dir, now: new Date(t0.getTime() + 20 * 60_000), osv: down, addTask }), null, "not retried within the hour");
    assert.match((await runWeeklySupplyChainScanIfDue({ hermesHome: hermes2, repoDir: dir, now: new Date(t0.getTime() + 61 * 60_000), osv, addTask, existingTitles: () => [] })) ?? "", /Weekly supply-chain scan: 2 pinned/, "retried after the hour and then stamped as done");
    fs.rmSync(hermes2, { recursive: true, force: true });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(hermes, { recursive: true, force: true });
  }
});

test("the REAL doctor (--gate-pr, temporary repository, stand-in OSV, bare PATH): a pull request that adds a malicious dependency is refused with SUPPLY_CHAIN_REFUSED, one that adds a dependency while OSV is unreachable gets SUPPLY_CHAIN_UNAVAILABLE; no gate, no ref moves", { timeout: 180_000 }, async () => {
  const s = await stub();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "supply-gate-"));
  const git = (cwd: string, ...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  try {
    const origin = path.join(root, "origin");
    const repo = path.join(root, "repo");
    fs.mkdirSync(origin);
    git(origin, "init", "-q", "-b", "main");
    fs.writeFileSync(path.join(origin, "package.json"), pkg({ name: "t", dependencies: { react: "19.0.0" } }));
    git(origin, "add", ".");
    git(origin, "commit", "-q", "-m", "base");
    for (const [branch, dep] of [["claude/adds-evil", "evil-pkg"], ["claude/adds-fine", "nice-new"]] as const) {
      git(origin, "checkout", "-q", "-b", branch, "main");
      fs.writeFileSync(path.join(origin, "package.json"), pkg({ name: "t", dependencies: { react: "19.0.0", [dep]: "1.0.0" } }));
      git(origin, "commit", "-q", "-am", `adds ${dep}`);
      git(origin, "checkout", "-q", "main");
    }
    git(root, "clone", "-q", origin, repo);
    const gates = path.join(root, "gates");
    fs.mkdirSync(gates);
    // asynchronous on purpose: the stand-in OSV server lives in THIS process and must keep answering while the doctor runs
    const run = (branch: string, osvUrl: string): Promise<string> =>
      new Promise((resolve) => {
        const child = spawn(path.join(process.cwd(), "node_modules", ".bin", "tsx"), ["scripts/rick-loop-doctor.mts", "--gate-pr", "9056", branch, "security-supply-chain-test"], {
          cwd: process.cwd(),
          env: { HOME: process.env.HOME ?? "", PATH: "/usr/bin:/bin", RICK_HUMAN_PR_GATE: "1", RICK_LOOP_DOCTOR_REPO: repo, HERMES_HOME: path.join(root, "hermes"), RICK_DISCORD_HUMAN_GATE_DIR: gates, RICK_DISCORD_HUMAN_GATE_DIR_EXCLUSIVE: "1", RICK_ROADMAP_TASKS_PATH: path.join(root, "tasks.json"), RICK_WORKER_JOBS_DIR: path.join(root, "jobs"), RICK_SCHEDULER_EVENTS_DIR: path.join(root, "events"), RICK_OSV_URL: osvUrl, RICK_NPM_REGISTRY_URL: s.url } as unknown as NodeJS.ProcessEnv,
          stdio: ["ignore", "pipe", "pipe"],
        });
        let out = "";
        child.stdout.on("data", (d) => (out += d));
        child.stderr.on("data", (d) => (out += d));
        child.on("close", () => resolve(out));
      });
    const refs = () => git(origin, "for-each-ref", "--format=%(refname) %(objectname)");
    const before = refs();
    const evil = await run("claude/adds-evil", s.url);
    assert.match(evil, /Error: SUPPLY_CHAIN_REFUSED: evil-pkg 1\.0\.0: recorded as MALICIOUS/, evil.slice(-500));
    assert.doesNotMatch(evil, /LEDGER_REDIRECTED|LEDGER_REFUSED/, "the doctor ran against the temporary ledger, never the live one");
    const down = await run("claude/adds-fine", "http://127.0.0.1:1");
    assert.match(down, /Error: SUPPLY_CHAIN_UNAVAILABLE: nice-new 1\.0\.0/, down.slice(-500));
    assert.deepEqual(fs.readdirSync(gates), [], "no gate was made");
    assert.equal(refs(), before, "no ref moved");
    assert.equal(git(repo, "status", "--porcelain"), "");
  } finally {
    await s.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("a refusal by the supply-chain check is a CONTENT failure (the second closes the pull request); an unreachable database is an outage on our side, never counted against the pull request", () => {
  assert.equal(publishFailureKind("SUPPLY_CHAIN_REFUSED: evil-pkg 1.0.0: recorded as MALICIOUS"), "CONTENT");
  assert.equal(publishFailureKind("SUPPLY_CHAIN_UNAVAILABLE: nice-new 1.0.0: the vulnerability database could not be asked"), "INFRA");
});

test("a scoped package is not a spelling of the unscoped one: @types/react and @types/react-dom pass, a real misspelling still fails", () => {
  const known = ["react", "react-dom", "@types/react"];
  assert.deepEqual(typosquatSuspects("@types/react", ["react", "react-dom"]), []);
  assert.deepEqual(typosquatSuspects("@types/react-dom", ["react", "react-dom", "@types/react"]), []);
  assert.deepEqual(typosquatSuspects("reakt", known), ["react"]);
  assert.deepEqual(typosquatSuspects("@types/reakt", known), ["@types/react"]);
  assert.deepEqual(typosquatSuspects("react_dom", known), ["react-dom"], "separators still count as the same letters");
});

test("more dependencies than the limit is a REFUSAL about the pull request (split it), never 'unavailable', so it can be closed instead of retried forever", async () => {
  const deps: Record<string, string> = {};
  for (let i = 0; i < 6; i++) deps[`pkg-number-${i}`] = "1.0.0";
  const after = JSON.stringify({ name: "t", dependencies: deps });
  const ok = async () => [] as string[][];
  const v = await checkChangedDependencies([{ file: "package.json", before: JSON.stringify({ name: "t" }), after }], [], { osv: ok as never, registry: (async () => ({ ok: true })) as never }, { max: 4 });
  assert.equal(v.ok, false);
  assert.deepEqual(v.unavailable, []);
  assert.match(v.refusals[0]!.problems.join(), /6 dependencies changed in one pull request; at most 4 are checked at once: split it/);
  assert.equal(publishFailureKind(`SUPPLY_CHAIN_REFUSED: (too many): ${v.refusals[0]!.problems[0]}`), "CONTENT");
});

test("a CVSS v3 vector gives the right base score and severity word; a record with only a vector (PYSEC style) counts as high or critical when its score is", () => {
  assert.equal(cvssV3Score("CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H"), 9.8);
  assert.equal(cvssV3Score("CVSS:3.1/AV:N/AC:L/PR:N/UI:R/S:C/C:L/I:L/A:N"), 6.1);
  assert.equal(cvssV3Score("CVSS:3.0/AV:L/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:H"), 7.8);
  assert.equal(cvssV3Score("CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:N/I:N/A:N"), 0);
  assert.equal(cvssV3Score("CVSS:4.0/AV:N/AC:L/AT:N/PR:N/UI:N/VC:H/VI:H/VA:H/SC:N/SI:N/SA:N"), undefined, "v4 is not guessed");
  assert.equal(cvssV3Score("nonsense"), undefined);
  assert.equal(severityWord(undefined, [{ type: "CVSS_V3", score: "CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H" }]), "CRITICAL");
  assert.equal(severityWord(undefined, [{ type: "CVSS_V3", score: "CVSS:3.0/AV:L/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:H" }]), "HIGH");
  assert.equal(severityWord(undefined, [{ type: "CVSS_V3", score: "CVSS:3.1/AV:N/AC:L/PR:N/UI:R/S:C/C:L/I:L/A:N" }]), "MODERATE");
  assert.equal(severityWord("LOW", [{ score: "CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H" }]), "LOW", "the database's own word wins");
  assert.equal(severityWord(undefined, undefined), undefined);
});

test("the real lookup turns a record that has only a CVSS vector into a severity (so the weekly scan queues it as severe)", async () => {
  const s = await stub();
  try {
    const hits = await makeIo({ env: { RICK_OSV_URL: s.url } as unknown as NodeJS.ProcessEnv, sleep: async () => {} }).osv([{ ecosystem: "PyPI", name: "pysec-lib", version: "2.0" }]);
    assert.equal(hits[0]![0]!.severity, "CRITICAL");
    assert.deepEqual(hits[0]![0]!.fixed, ["3.0"]);
  } finally {
    await s.close();
  }
});
