import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { baselineFrom, fileArea, isAuditFile, personalHits, ratchetProblems, scanFiles } from "./personal-config-scan";

test("each kind of personal value is found, and a value is counted once under one kind", () => {
  const kinds = (t: string) => personalHits(t).map((h) => h.kind);
  assert.deepEqual(kinds("const p = '/mnt/c/Users/falle/AppData/Local/hermes';"), ["windows-user-path", "hermes-home-path"]);
  assert.deepEqual(kinds("C:\\Users\\falle\\OneDrive\\Desktop\\RickVault\\x"), ["windows-user-path", "vault-path"]);
  assert.deepEqual(kinds("cd /home/omni/rick-dev"), ["repo-path"], "the path is one value, not also /home/omni");
  assert.deepEqual(kinds("origin michael-hall/rick-hermes-brain2"), ["github-name"]);
  assert.deepEqual(kinds("channel 1555002829209600060"), ["discord-id"]);
  assert.deepEqual(kinds("the user falle said"), ["person-name"]);
  assert.deepEqual(kinds("const tmp = os.tmpdir(); // nothing personal; 1234567 is short"), []);
});

test("files are sorted into runtime code, tests and documents or data", () => {
  assert.equal(fileArea("src/lib/rick-loop-doctor/decide.ts"), "runtime");
  assert.equal(fileArea("scripts/rick-loop-doctor.mts"), "runtime");
  assert.equal(fileArea("scripts/sync-hermes.ps1"), "runtime");
  assert.equal(fileArea("control-center/lib/nav.js"), "runtime");
  assert.equal(fileArea("control-center/server.js"), "runtime");
  assert.equal(fileArea("src/lib/rick-loop-doctor/decide.test.ts"), "test");
  assert.equal(fileArea("control-center/test/studio.test.js"), "test");
  assert.equal(fileArea("scripts/rick-evals-smoke.ts"), "test");
  assert.equal(fileArea("README.md"), "docs-and-data");
  assert.equal(fileArea("rick/plans/loop-lesson-fix-l-002.md"), "docs-and-data");
  assert.equal(fileArea("lessons/LESSONS.json"), "docs-and-data");
  assert.equal(fileArea("RickVault/07 Knowledge/Skills/websites.md"), "docs-and-data");
  assert.equal(fileArea("src/lib/rick-loop-doctor/EVIDENCE-2026-10-18-routing.md"), "docs-and-data");
});

test("the audit's own files, which name the patterns, are not scanned", () => {
  for (const f of ["src/lib/rick-productize/personal-config-scan.ts", "src/lib/rick-productize/personal-config-scan.test.ts", "scripts/rick-personal-config-scan.mts", "rick/productize/personal-config-baseline.json", "rick/productize/CONFIG-SEPARATION.md"]) assert.equal(isAuditFile(f), true, f);
  assert.equal(isAuditFile("scripts/rick-loop-doctor.mts"), false);
});

test("scanFiles totals by area and kind, worst file first; files without values are left out", () => {
  const r = scanFiles([
    { path: "src/a.ts", text: "/mnt/c/Users/falle/x /mnt/c/Users/falle/y" },
    { path: "src/b.ts", text: "nothing here" },
    { path: "docs/n.md", text: "/home/omni/rick-dev" },
    { path: "src/a.test.ts", text: "falle" },
  ]);
  assert.deepEqual(r.files.map((f) => [f.file, f.total, f.area]), [["src/a.ts", 2, "runtime"], ["docs/n.md", 1, "docs-and-data"], ["src/a.test.ts", 1, "test"]]);
  assert.equal(r.totals.hits, 4);
  assert.deepEqual(r.totals.byArea.runtime, { files: 1, hits: 2 });
});

test("the ratchet: a runtime file may lose personal values but never gain one; a new runtime file with one fails; documents and tests are not held to it", () => {
  const before = scanFiles([{ path: "src/a.ts", text: "falle falle" }, { path: "src/b.ts", text: "falle" }]);
  const baseline = baselineFrom(before);
  assert.deepEqual(baseline.runtime, { "src/a.ts": 2, "src/b.ts": 1 });
  assert.deepEqual(ratchetProblems(before, baseline), []);
  assert.deepEqual(ratchetProblems(scanFiles([{ path: "src/a.ts", text: "falle" }]), baseline), [], "fewer is fine");
  assert.match(ratchetProblems(scanFiles([{ path: "src/a.ts", text: "falle falle falle" }]), baseline).join("\n"), /src\/a\.ts: 3 personal values, 2 allowed/);
  assert.match(ratchetProblems(scanFiles([{ path: "src/new.ts", text: "/home/omni/x" }]), baseline).join("\n"), /src\/new\.ts: new personal values/);
  assert.deepEqual(ratchetProblems(scanFiles([{ path: "docs/new.md", text: "falle" }, { path: "src/new.test.ts", text: "falle" }]), baseline), []);
});

test("the real script on a real git repository: baseline written, check passes, a new personal value in runtime code fails it, one in a document does not, a missing baseline fails", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "personal-scan-"));
  const git = (...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const run = (...a: string[]) => spawnSync(path.join(process.cwd(), "node_modules", ".bin", "tsx"), [path.join(process.cwd(), "scripts", "rick-personal-config-scan.mts"), "--repo", dir, ...a], { encoding: "utf8", timeout: 90_000 });
  try {
    git("init", "-q");
    fs.mkdirSync(path.join(dir, "src"), { recursive: true });
    fs.writeFileSync(path.join(dir, "src", "a.ts"), "const home = '/mnt/c/Users/falle';\n");
    fs.writeFileSync(path.join(dir, "notes.md"), "falle\n");
    git("add", ".");
    git("commit", "-q", "-m", "x");
    assert.equal(run("--check").status, 1, "no baseline yet");
    assert.match(run("--check").stdout, /PERSONAL_CONFIG_CHECK=FAIL no readable baseline/);
    assert.equal(run("--write-baseline").status, 0);
    const ok = run("--check");
    assert.equal(ok.status, 0, ok.stdout);
    assert.match(ok.stdout, /PERSONAL_CONFIG_CHECK=PASS runtimeFiles=1 runtimeHits=1/);
    fs.appendFileSync(path.join(dir, "notes.md"), "/home/omni/rick-dev\n");
    git("commit", "-q", "-am", "doc");
    assert.equal(run("--check").status, 0, "a new value in a document is not held to the ratchet");
    fs.appendFileSync(path.join(dir, "src", "a.ts"), "const repo = '/home/omni/rick-dev';\n");
    git("commit", "-q", "-am", "code");
    const bad = run("--check");
    assert.equal(bad.status, 1);
    assert.match(bad.stdout, /src\/a\.ts: 2 personal values, 1 allowed/);
    assert.match(run().stdout, /PERSONAL_CONFIG_SCAN files=2 filesWithPersonalValues=2 hits=4/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
