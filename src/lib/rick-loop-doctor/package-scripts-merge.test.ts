import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { loopGitEnv } from "./git-identity";
import { mergePackageScripts, resolvePackageJsonConflict } from "./package-scripts-merge";

const pkg = (scripts: Record<string, string>, extra: Record<string, unknown> = {}) => `${JSON.stringify({ name: "x", version: "1.0.0", ...extra, scripts }, null, 2)}\n`;
const BASE = { a: "echo a", z: "echo z" };

test("two pull requests that each add a script are both kept", () => {
  const out = mergePackageScripts(pkg(BASE), pkg({ ...BASE, "smoke:one": "run one" }), pkg({ ...BASE, "smoke:two": "run two" }));
  assert.equal(out.ok, true);
  if (!out.ok) return;
  assert.deepEqual(JSON.parse(out.text).scripts, { ...BASE, "smoke:one": "run one", "smoke:two": "run two" });
  assert.deepEqual(out.added, ["smoke:two"]);
  assert.ok(out.text.endsWith("\n"));
});

test("things that are not safe stay real conflicts", () => {
  const base = pkg(BASE);
  const main = pkg({ ...BASE, s: "main command" });
  assert.deepEqual(mergePackageScripts(base, main, pkg({ ...BASE, s: "other command" })), { ok: false, reason: "SAME_NAME_DIFFERENT_COMMAND_s" });
  assert.equal(mergePackageScripts(base, main, pkg({ a: "echo a" })).ok, false, "a removed script");
  assert.deepEqual(mergePackageScripts(base, main, pkg(BASE, { version: "2.0.0" })), { ok: false, reason: "BRANCH_CHANGED_VERSION" });
  assert.deepEqual(mergePackageScripts(base, main, pkg({ ...BASE, a: "changed" })).ok, true, "a changed script is fine when main left it alone");
  assert.equal(mergePackageScripts(pkg({ a: "1" }), pkg({ a: "2" }), pkg({ a: "3" })).ok, false, "both changed the same script");
  assert.deepEqual(mergePackageScripts(base, main, "not json"), { ok: false, reason: "NOT_JSON" });
  assert.deepEqual(mergePackageScripts(base, '{"name":"x","scripts":{}}', pkg(BASE)), { ok: false, reason: "MAIN_FORMAT_DIFFERS" });
});

test("a real git rebase over a package.json conflict resolves and keeps both sides' scripts", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pkg-merge-"));
  const run = (args: string[]) => {
    const r = spawnSync("git", args, { cwd: dir, encoding: "utf8", env: { ...loopGitEnv(), GIT_TERMINAL_PROMPT: "0" } });
    return { code: r.status ?? 1, out: `${r.stdout}${r.stderr}` };
  };
  const write = (scripts: Record<string, string>) => fs.writeFileSync(path.join(dir, "package.json"), pkg(scripts));
  run(["init", "-q", "-b", "main"]);
  write(BASE);
  run(["add", "package.json"]);
  run(["commit", "-q", "-m", "base"]);
  run(["checkout", "-q", "-b", "feature"]);
  write({ ...BASE, "smoke:two": "run two" });
  run(["commit", "-qam", "feature adds two"]);
  run(["checkout", "-q", "main"]);
  write({ ...BASE, "smoke:one": "run one" });
  run(["commit", "-qam", "main adds one"]);
  run(["checkout", "-q", "feature"]);
  const rebase = run(["rebase", "main"]);
  assert.notEqual(rebase.code, 0, "the plain rebase conflicts");
  assert.deepEqual(resolvePackageJsonConflict(dir), ["smoke:two"]);
  const cont = spawnSync("git", ["-c", "core.editor=true", "rebase", "--continue"], { cwd: dir, encoding: "utf8", env: loopGitEnv() });
  assert.equal(cont.status, 0, cont.stderr);
  const merged = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
  assert.deepEqual(merged.scripts, { ...BASE, "smoke:one": "run one", "smoke:two": "run two" });
  fs.rmSync(dir, { recursive: true, force: true });
});
