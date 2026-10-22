/**
 * The real nightly script (scripts/rick-nightly-hardening.mts) against a temporary repository and Hermes folder: the two slow commands (the Core Health measurement with the full test
 * suite, and the Sunday abuse gate) are replaced by stand-ins through the documented RICK_NIGHTLY_*_CMD variables; the drill, the secret scan, the license check, the comparison with the
 * night before and the record are the real ones.
 */
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import type { NightlyRecord } from "./nightly";

const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");
const git = (cwd: string, ...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const LOCK = (licenses: Record<string, string>) => JSON.stringify({ packages: { "": { name: "x" }, ...Object.fromEntries(Object.entries(licenses).map(([n, l]) => [`node_modules/${n}`, { version: "1.0.0", license: l }])) } });
const SUITE_LOG = (failing: boolean) => `ok 1 - fine\n  ---\n  location: '/r/src/a.test.ts:1:1'\n  ...\n${failing ? "not ok" : "ok"} 2 - second\n  ---\n  location: '/r/src/b.test.ts:1:1'\n  ...\n# tests 2\n# pass ${failing ? 1 : 2}\n# fail ${failing ? 1 : 0}\n`;
const node = (code: string) => JSON.stringify([process.execPath, "-e", code]);

function world() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "nightly-script-"));
  const repo = path.join(root, "repo");
  const hermes = path.join(root, "hermes");
  fs.mkdirSync(repo);
  git(repo, "init", "-q", "-b", "main");
  fs.writeFileSync(path.join(repo, "package-lock.json"), LOCK({ good: "MIT" }));
  fs.writeFileSync(path.join(repo, "a.txt"), "one\n");
  git(repo, "add", ".");
  git(repo, "commit", "-q", "-m", "first");
  const first = git(repo, "rev-parse", "HEAD");
  fs.mkdirSync(path.join(hermes, "rick-health"), { recursive: true });
  const prev: NightlyRecord = { date: "2026-10-17", startedAt: "2026-10-17T07:05:00.000Z", finishedAt: null, steps: [], coreHealthTotal: 90, suiteFailingFiles: 1, badLicenses: [], scannedTo: first, worse: [] };
  const writePrev = (over: Partial<NightlyRecord> = {}) => fs.writeFileSync(path.join(hermes, "rick-health", "nightly-last.json"), JSON.stringify({ ...prev, ...over }));
  writePrev();
  fs.writeFileSync(path.join(hermes, "rick-health", "suite.log"), SUITE_LOG(true));
  const record = (): NightlyRecord => JSON.parse(fs.readFileSync(path.join(hermes, "rick-health", "nightly-last.json"), "utf8")) as NightlyRecord;
  const run = (date: string, env: Record<string, string> = {}) =>
    spawnSync(path.join(REPO_ROOT, "node_modules", ".bin", "tsx"), ["--tsconfig", path.join(REPO_ROOT, "tsconfig.json"), path.join(REPO_ROOT, "scripts", "rick-nightly-hardening.mts"), "--root", repo, "--date", date], {
      cwd: REPO_ROOT,
      encoding: "utf8",
      timeout: 240_000,
      env: { PATH: process.env.PATH ?? "/usr/bin:/bin", HOME: root, HERMES_HOME: hermes, RICK_NIGHTLY_PAGE_TIMES_CMD: node("console.log('PAGE_TIMES=OK 26 pages, slowest warm click /health 900 ms (limit 2000 ms), 0 failing')"), RICK_NIGHTLY_CORE_HEALTH_CMD: node("console.log('CORE_HEALTH=WRITTEN page total=90.0')"), RICK_NIGHTLY_ABUSE_CMD: node("process.exit(0)"), ...env } as unknown as NodeJS.ProcessEnv,
    });
  return { root, repo, hermes, first, record, run, writePrev };
}
const stepOf = (rec: NightlyRecord, name: string) => rec.steps.find((s) => s.name === name);
const out = (r: ReturnType<typeof spawnSync>) => `${r.stdout}\n${r.stderr}`;

test("a quiet night (a Monday): one drill passes, the same numbers as the night before, nothing changed to scan: no news, no abuse tests, the record is written and finished", { timeout: 300_000 }, () => {
  const w = world();
  try {
    fs.writeFileSync(path.join(w.hermes, "rick-health", "suite.log"), SUITE_LOG(true)); // 1 failing file, as the night before
    const r = w.run("2026-10-19");
    assert.equal(r.status, 0, out(r));
    assert.match(out(r), /NIGHTLY_HARDENING=DONE 2026-10-19/);
    const rec = w.record();
    assert.ok(rec.finishedAt);
    assert.deepEqual(rec.worse, [], JSON.stringify(rec.steps));
    assert.equal(stepOf(rec, "drill")?.ok, true);
    assert.match(stepOf(rec, "drill")!.detail, /drill \d+ \(.+\) passed/);
    assert.equal(stepOf(rec, "core health")?.detail, "measured 90.0%");
    assert.match(stepOf(rec, "full tests")!.detail, /2 tests, 1 failing in 1 file/);
    assert.match(stepOf(rec, "secret scan")!.detail, /nothing changed since the last night/);
    assert.match(stepOf(rec, "license check")!.detail, /0 package/);
    assert.equal(stepOf(rec, "abuse tests"), undefined, "the abuse tests run on Sundays only");
    assert.equal(stepOf(rec, "page times")?.ok, true, "the page times run every night");
    assert.match(stepOf(rec, "page times")!.detail, /^every main page answered and under 2 s: 26 pages, slowest warm click \/health 900 ms .* 0 failing$/);
    assert.equal(rec.scannedTo, w.first);
    assert.ok(fs.existsSync(path.join(w.hermes, "rick-loop-doctor", "drill-last.json")), "the drill result is recorded like the weekly one");
    assert.match(fs.readFileSync(path.join(w.hermes, "rick-health", "nightly-history.jsonl"), "utf8"), /"date":"2026-10-19"/);
    assert.equal(fs.existsSync(path.join(w.hermes, "rick-health", "NIGHTLY.lock")), false, "the lock is released");
  } finally {
    fs.rmSync(w.root, { recursive: true, force: true });
  }
});

test("a bad Sunday: a secret added since the last night, a worse Core Health, more failing test files, a new package with a license that is not allowed, and the abuse tests failing are ALL found and ALL named; the secret itself is never written down", { timeout: 300_000 }, () => {
  const w = world();
  try {
    const key = ["sk", "proj", "abcdefghijklmnopqrstuvwxyz123456"].join("-");
    fs.writeFileSync(path.join(w.repo, "leak.ts"), `export const k = "${key}";\n`);
    fs.writeFileSync(path.join(w.repo, "package-lock.json"), LOCK({ good: "MIT", evil: "AGPL-3.0" }));
    git(w.repo, "add", ".");
    git(w.repo, "commit", "-q", "-m", "second");
    fs.writeFileSync(path.join(w.hermes, "rick-health", "suite.log"), SUITE_LOG(true));
    w.writePrev({ suiteFailingFiles: 0 });
    const r = w.run("2026-10-18", { RICK_NIGHTLY_CORE_HEALTH_CMD: node("console.log('CORE_HEALTH=WRITTEN page total=85.0')"), RICK_NIGHTLY_ABUSE_CMD: node("process.exit(3)"), RICK_NIGHTLY_PAGE_TIMES_CMD: node("console.log('PAGE_TIMES=SLOW 26 pages, slowest warm click /health 5581 ms (limit 2000 ms), 1 failing: /health (a warm click took 5581 ms (limit 2000))'); process.exit(1)") });
    assert.equal(r.status, 0, out(r));
    assert.match(out(r), /NIGHTLY_HARDENING=WORSE 2026-10-18/);
    const rec = w.record();
    const text = rec.worse.join(" | ");
    assert.match(text, /secret scan: a secret-like value or file was added/);
    assert.match(text, /Core Health fell from 90\.0% to 85\.0%/);
    assert.match(text, /1 test files fail \(0 the night before\)/);
    assert.match(text, /new package\(s\) with a license that is not allowed: evil@1\.0\.0 \(AGPL-3\.0\)/);
    assert.match(text, /abuse tests: failed \(exit 3\)/);
    assert.equal(stepOf(rec, "abuse tests")?.ok, false, "Sunday: the abuse tests ran");
    assert.equal(stepOf(rec, "page times")?.ok, false, "a main page over 2 s fails the page-times step");
    assert.match(stepOf(rec, "page times")!.detail, /^a main page failed: 26 pages, slowest warm click \/health 5581 ms .* 1 failing: \/health \(a warm click took 5581 ms/);
    assert.match(rec.worse.join(" | "), /page times: a main page is over 2 s/);
    assert.ok(!fs.readFileSync(path.join(w.hermes, "rick-health", "nightly-last.json"), "utf8").includes(key), "the secret is not in the record");
    assert.ok(!out(r).includes(key), "the secret is not printed");
    assert.notEqual(rec.scannedTo, w.first, "the scan moved on to the new commit");
  } finally {
    fs.rmSync(w.root, { recursive: true, force: true });
  }
});

test("a measurement that does not finish is a failed step and WORSE (never 'no news'); another measurement already running is a skip, not a failure; an unreadable lockfile is a failed step", { timeout: 300_000 }, () => {
  const w = world();
  try {
    const crashed = w.run("2026-10-19", { RICK_NIGHTLY_CORE_HEALTH_CMD: node("console.log('starting'); process.exit(1)") });
    assert.equal(crashed.status, 0, out(crashed));
    let rec = w.record();
    assert.equal(stepOf(rec, "core health")?.ok, false);
    assert.match(rec.worse.join(" | "), /core health: the measurement did not finish/);
    w.writePrev();
    const busy = w.run("2026-10-19", { RICK_NIGHTLY_CORE_HEALTH_CMD: node("console.log('CORE_HEALTH=ALREADY_RUNNING')") });
    rec = w.record();
    assert.equal(stepOf(rec, "core health")?.ok, true, out(busy));
    assert.match(stepOf(rec, "core health")!.detail, /another measurement was running/);
    assert.equal(rec.coreHealthTotal, 90, "last night's number is kept when tonight's was not measured");
    w.writePrev();
    fs.writeFileSync(path.join(w.repo, "package-lock.json"), "{ not json");
    git(w.repo, "commit", "-q", "-am", "break the lockfile");
    w.run("2026-10-19");
    assert.equal(stepOf(w.record(), "license check")?.ok, false);
    assert.match(w.record().worse.join(" | "), /license check: package-lock\.json could not be read/);
  } finally {
    fs.rmSync(w.root, { recursive: true, force: true });
  }
});

test("a second run while one is going does nothing (the lock); a Hermes folder is required", { timeout: 300_000 }, () => {
  const w = world();
  try {
    fs.writeFileSync(path.join(w.hermes, "rick-health", "NIGHTLY.lock"), `${JSON.stringify({ pid: 999999, at: new Date().toISOString() })}\n`);
    const before = fs.readFileSync(path.join(w.hermes, "rick-health", "nightly-last.json"), "utf8");
    const r = w.run("2026-10-19");
    assert.match(out(r), /NIGHTLY_HARDENING=ALREADY_RUNNING/);
    assert.equal(fs.readFileSync(path.join(w.hermes, "rick-health", "nightly-last.json"), "utf8"), before, "nothing was written");
    const none = spawnSync(path.join(REPO_ROOT, "node_modules", ".bin", "tsx"), ["--tsconfig", path.join(REPO_ROOT, "tsconfig.json"), path.join(REPO_ROOT, "scripts", "rick-nightly-hardening.mts"), "--root", w.repo], { cwd: REPO_ROOT, encoding: "utf8", env: { PATH: process.env.PATH ?? "/usr/bin:/bin", HOME: w.root } as unknown as NodeJS.ProcessEnv, timeout: 60_000 });
    assert.equal(none.status, 2);
    assert.match(out(none), /NO_HERMES_HOME/);
  } finally {
    fs.rmSync(w.root, { recursive: true, force: true });
  }
});

test("RICK_NIGHTLY_DRILL_INDEX pins the drill, whatever the date; without it the date rotates the drill", () => {
  const w = world();
  try {
    fs.writeFileSync(path.join(w.hermes, "rick-health", "suite.log"), SUITE_LOG(false));
    const cmds = { RICK_NIGHTLY_CORE_HEALTH_CMD: node("console.log('CORE_HEALTH=WRITTEN page total=85.0')"), RICK_NIGHTLY_ABUSE_CMD: node("process.exit(0)") };
    const drillOf = (r: ReturnType<typeof w.run>) => /drill (\d+) \(/.exec(out(r))?.[1];
    const pinned0 = drillOf(w.run("2026-10-18", { ...cmds, RICK_NIGHTLY_DRILL_INDEX: "0" }));
    const pinned0Other = drillOf(w.run("2026-10-25", { ...cmds, RICK_NIGHTLY_DRILL_INDEX: "0" }));
    assert.ok(pinned0, "a drill ran");
    assert.equal(pinned0, pinned0Other, "pinned: the same drill on two different dates");
    const days = ["2026-10-18", "2026-10-19", "2026-10-20"].map((d) => drillOf(w.run(d, cmds)));
    assert.ok(new Set(days).size > 1, "not pinned: the date rotates the drill");
    const bad = drillOf(w.run("2026-10-18", { ...cmds, RICK_NIGHTLY_DRILL_INDEX: "9999" }));
    assert.equal(bad, days[0], "a pin outside the list is ignored");
  } finally {
    fs.rmSync(w.root, { recursive: true, force: true });
  }
});
