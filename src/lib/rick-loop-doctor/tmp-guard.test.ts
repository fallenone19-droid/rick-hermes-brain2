import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";
import { findStaleTestRuns, liveTestRuns, planTmpWarning, removeStaleTestRuns, trimTsxCache, usedPercent } from "./tmp-guard";

const root = process.cwd();
const made: string[] = [];
after(() => {
  for (const d of made) fs.rmSync(d, { recursive: true, force: true });
});
const tmp = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "tmpguard-"));
  made.push(d);
  return d;
};
const old = (p: string, hours: number) => {
  const t = new Date(Date.now() - hours * 3600_000);
  fs.utimesSync(p, t, t);
};

test("usage percent", () => {
  assert.equal(usedPercent(1000, 250), 75);
  assert.equal(usedPercent(1000, 0), 100);
  assert.equal(usedPercent(0, 0), 0);
});

test("warns at 80% and not below; at most once every six hours", () => {
  const now = new Date("2026-10-13T12:00:00Z");
  assert.equal(planTmpWarning({ usedPercent: 79, now, lastWarnedAt: null }).warn, false);
  const w = planTmpWarning({ usedPercent: 85, now, lastWarnedAt: null });
  assert.equal(w.warn, true);
  assert.match(w.message, /85% full/);
  assert.equal(planTmpWarning({ usedPercent: 85, now, lastWarnedAt: "2026-10-13T08:00:00Z" }).warn, false);
  assert.equal(planTmpWarning({ usedPercent: 85, now, lastWarnedAt: "2026-10-13T05:00:00Z" }).warn, true);
});

test("only old rick-test-run folders are removed; everything else, including the doctor's own tree, is left", () => {
  const dir = tmp();
  for (const name of ["rick-test-run-old", "rick-test-run-new", "rick-loop-scheduled", "cc-test-old", "other"]) fs.mkdirSync(path.join(dir, name));
  fs.writeFileSync(path.join(dir, "rick-loop-scheduled", "keep.txt"), "x");
  fs.writeFileSync(path.join(dir, "rick-test-run-file"), "x");
  for (const name of ["rick-test-run-old", "rick-loop-scheduled", "cc-test-old", "other", "rick-test-run-file"]) old(path.join(dir, name), 10);
  assert.deepEqual(findStaleTestRuns(dir, new Date()).map((p) => path.basename(p)), ["rick-test-run-old"]);
  const removed = removeStaleTestRuns(dir, new Date());
  assert.equal(removed.length, 1);
  assert.deepEqual(fs.readdirSync(dir).sort(), ["cc-test-old", "other", "rick-loop-scheduled", "rick-test-run-file", "rick-test-run-new"]);
  assert.equal(fs.existsSync(path.join(dir, "rick-loop-scheduled", "keep.txt")), true);
});

test("old mkdtemp leftovers from unwrapped tests are swept; look-alikes and recent ones are not", () => {
  const dir = tmp();
  const mk = (name: string, hours: number) => {
    fs.mkdirSync(path.join(dir, name));
    old(path.join(dir, name), hours);
  };
  mk("ledger-0fmnZ0", 10);
  mk("kpp-test-AbC123", 10);
  mk("launch-fb-q1w2e3", 1); // too recent
  mk("ledger-0fmnZ", 10); // five characters: not an mkdtemp name
  mk("ledger-0fmnZ00", 10); // seven characters
  mk("rick-usage-abcdef", 10); // not in the list
  mk("systemd-private-a77786a6-chrony.service-yU1smv", 10);
  const removed = removeStaleTestRuns(dir, new Date()).map((p) => path.basename(p)).sort();
  assert.deepEqual(removed, ["kpp-test-AbC123", "ledger-0fmnZ0"]);
  assert.deepEqual(fs.readdirSync(dir).sort(), ["launch-fb-q1w2e3", "ledger-0fmnZ", "ledger-0fmnZ00", "rick-usage-abcdef", "systemd-private-a77786a6-chrony.service-yU1smv"]);
});

test("the test wrapper gives the command a private temp folder and deletes it afterwards", () => {
  const out = tmp();
  const r = spawnSync(
    process.execPath,
    [path.join(root, "scripts", "with-test-tmp.mjs"), "--", process.execPath, "-e", `const fs=require('fs'),os=require('os'),p=require('path');const d=fs.mkdtempSync(p.join(os.tmpdir(),'leak-'));fs.writeFileSync(p.join(d,'x'),'1');fs.writeFileSync(${JSON.stringify(path.join(out, "seen.txt"))}, os.tmpdir());process.exit(3)`],
    { encoding: "utf8", env: { ...process.env, TMPDIR: out } },
  );
  assert.equal(r.status, 3, "the command's exit code passes through");
  const seen = fs.readFileSync(path.join(out, "seen.txt"), "utf8");
  assert.match(path.basename(seen), /^rick-test-run-/);
  assert.equal(fs.existsSync(seen), false, "the private folder, with the leaked folder inside, is gone");
});

test("a killed wrapper's folder is swept later, and the wrapper stops its command on a signal", () => {
  const out = tmp();
  const p = spawnSync("bash", ["-c", `node ${path.join(root, "scripts", "with-test-tmp.mjs")} -- sleep 30 & W=$!; sleep 1; kill -TERM $W; wait $W; echo done`], { encoding: "utf8", env: { ...process.env, TMPDIR: out }, timeout: 20_000 });
  assert.match(p.stdout, /done/);
  assert.deepEqual(fs.readdirSync(out).filter((n) => n.startsWith("rick-test-run-")), [], "cleaned on SIGTERM");
});

test("leaked Inspector checkouts go after 90 minutes, a fresh one (an inspection still running) and look-alikes stay", () => {
  const dir = tmp();
  const mk = (name: string, hours: number) => {
    const p = path.join(dir, name);
    fs.mkdirSync(p);
    old(p, hours);
    return p;
  };
  const stale = mk("rick-inspector-Ab12Cd", 2);
  const staleCfg = mk("rick-inspector-claude-Ab12Cd", 2);
  const staleBox = mk("rick-inspector-sandbox-Ab12Cd", 2);
  const staleOpenai = mk("rick-inspector-openai-Ab12Cd", 2); // the OpenAI Inspector's scratch copy (left behind on 2026-10-18)
  const runningOpenai = mk("rick-inspector-openai-Zz99Yy", 0.5);
  const running = mk("rick-inspector-Zz99Yy", 0.5);
  const lookalike = mk("rick-inspector-real-work", 5);
  const other = mk("my-project-Ab12Cd", 5);
  const found = findStaleTestRuns(dir, new Date()).sort();
  assert.deepEqual(found, [stale, staleCfg, staleBox, staleOpenai].sort());
  assert.deepEqual(removeStaleTestRuns(dir, new Date()).sort(), [stale, staleCfg, staleBox, staleOpenai].sort());
  for (const keep of [running, runningOpenai, lookalike, other]) assert.ok(fs.existsSync(keep), keep);
});

test("a test run in progress is never swept and is counted as live; one whose wrapper is gone is garbage after ten minutes, not six hours", () => {
  const dir = tmp();
  const owned = (name: string, pid: number, ageMin: number) => {
    const d = path.join(dir, name);
    fs.mkdirSync(d);
    fs.writeFileSync(path.join(d, ".owner.json"), JSON.stringify({ pid, at: new Date(Date.now() - ageMin * 60_000).toISOString() }));
    old(d, ageMin / 60);
  };
  const dead = spawnSync("true").pid ?? 999999; // a pid that has ended
  owned("rick-test-run-live", process.pid, 90); // alive, 90 minutes old: still in progress
  owned("rick-test-run-dead", dead, 15); // wrapper gone, quiet for 15 minutes
  owned("rick-test-run-deadnew", dead, 3); // wrapper gone but only 3 minutes: wait
  owned("rick-test-run-stuck", process.pid, 200); // alive but older than three hours: stuck (the owner file and the folder agree on the age)
  fs.mkdirSync(path.join(dir, "rick-test-run-noowner"));
  old(path.join(dir, "rick-test-run-noowner"), 0.5); // no owner file: the old six-hour rule
  const names = (l: string[]) => l.map((p) => path.basename(p)).sort();
  assert.deepEqual(names(findStaleTestRuns(dir, new Date())), ["rick-test-run-dead", "rick-test-run-stuck"]);
  assert.deepEqual(names(liveTestRuns(dir, new Date())), ["rick-test-run-live"]);
  removeStaleTestRuns(dir, new Date());
  assert.deepEqual(fs.readdirSync(dir).sort(), ["rick-test-run-deadnew", "rick-test-run-live", "rick-test-run-noowner"]);
});

test("the compiled-file cache keeps what is fresh and drops what is older than two hours, and nothing else in /tmp", () => {
  const dir = tmp();
  const uid = 4242;
  const cache = path.join(dir, `tsx-${uid}`);
  fs.mkdirSync(cache);
  fs.mkdirSync(path.join(dir, "tsx-9999"));
  fs.writeFileSync(path.join(cache, "fresh"), "x");
  fs.writeFileSync(path.join(cache, "stale"), "xxxx");
  fs.writeFileSync(path.join(dir, "tsx-9999", "stale"), "other user");
  old(path.join(cache, "stale"), 180);
  old(path.join(dir, "tsx-9999", "stale"), 180);
  assert.deepEqual(trimTsxCache(dir, new Date(), uid), { files: 1, bytes: 4 });
  assert.deepEqual(fs.readdirSync(cache), ["fresh"]);
  assert.equal(fs.existsSync(path.join(dir, "tsx-9999", "stale")), true, "another user's cache is not ours to touch");
  assert.deepEqual(trimTsxCache(path.join(dir, "missing"), new Date(), uid), { files: 0, bytes: 0 });
});

test("the test wrapper gives the run a private folder that says whose it is, and removes it afterwards", () => {
  const probe = "const fs=require('fs');const t=process.env.TMPDIR;console.log(JSON.stringify({tmp:t,owner:fs.existsSync(t+'/.owner.json'),pid:JSON.parse(fs.readFileSync(t+'/.owner.json','utf8')).pid}))";
  const r = spawnSync(process.execPath, [path.join(root, "scripts", "with-test-tmp.mjs"), "--", process.execPath, "-e", probe], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const seen = JSON.parse(r.stdout.trim());
  assert.match(seen.tmp, /rick-test-run-/);
  assert.equal(seen.owner, true, "the folder says whose it is");
  assert.equal(typeof seen.pid, "number");
  assert.equal(fs.existsSync(seen.tmp), false, "the private folder is removed when the run ends");
});

// L-011 as a standing check: a test that writes into a fixed /tmp path escapes the wrapper's private folder and is never cleaned up with it.
test("no test file writes to a fixed /tmp path (the wrapper's private folder only holds os.tmpdir() paths); the one allowed file is named", () => {
  const files = spawnSync("git", ["ls-files", "*.test.ts", "*.test.js"], { cwd: root, encoding: "utf8" }).stdout.split("\n").filter(Boolean);
  const bad = /(mkdirSync|mkdtempSync|writeFileSync|mkdir|appendFileSync)\(\s*[`'"]\/tmp|path\.join\(\s*["']\/tmp["']/;
  // abuse-gate's worktree folder is a fixed name in production code on purpose (the doctor clears a leftover one); its test makes that same folder and removes it.
  const allowed = new Set(["src/lib/rick-security/abuse-gate.test.ts", "src/lib/rick-loop-doctor/tmp-guard.test.ts"]); // the second one only contains the example strings the check itself uses
  const offenders = files.filter((f) => !allowed.has(f) && bad.test(fs.readFileSync(path.join(root, f), "utf8")));
  assert.deepEqual(offenders, [], "use os.tmpdir() (the wrapper makes it private and deletes it), never a hardcoded /tmp");
  // the check really sees a violation
  assert.equal(bad.test('fs.mkdirSync("/tmp/leaky-folder")'), true);
  assert.equal(bad.test("fs.mkdtempSync(path.join(os.tmpdir(), 'ok-'))"), false);
});
