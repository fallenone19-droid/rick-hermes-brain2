import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";
import { findStaleTestRuns, planTmpWarning, removeStaleTestRuns, usedPercent } from "./tmp-guard";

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

test("the scheduled pass restores a tree with a missing tracked file (source check)", () => {
  const text = fs.readFileSync(path.join(root, "scripts", "rick-watchdog-pass.sh"), "utf8");
  assert.match(text, /ls-files -d/);
  assert.match(text, /DOCTOR_TREE_INCOMPLETE/);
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
