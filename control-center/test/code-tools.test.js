/**
 * Everyday code tools (lib/code-tools.js + lib/license-check.js): replaceOnce exact/tolerant/ambiguous; search_code and
 * list_files on a scratch project (secret files kept out); git status/diff/log/show/revert_file/revert_commit on a scratch
 * repo (reverts never rewrite history, outside paths refused); lint falls back to node --check and finds a syntax error;
 * add_dependency refuses GPL and unknown licenses with a fake registry and installs nothing; the license rule itself.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { addDependency, checkDependency, gitTool, lint, listFiles, replaceOnce, searchCode } from "../lib/code-tools.js";
import { classifyLicense } from "../lib/license-check.js";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "code-tools-"));
const proj = path.join(tmp, "proj");
fs.mkdirSync(path.join(proj, "src", "deep"), { recursive: true });
fs.mkdirSync(path.join(proj, "node_modules", "left-pad"), { recursive: true });
fs.writeFileSync(path.join(proj, "src", "app.js"), "export function greet(name) {\n  return `hello ${name}`;\n}\n");
fs.writeFileSync(path.join(proj, "src", "deep", "util.js"), "export const twice = (n) => n * 2; // greet helper\n");
fs.writeFileSync(path.join(proj, "node_modules", "left-pad", "index.js"), "greet = 1;\n");
fs.writeFileSync(path.join(proj, ".env"), "SECRET=greet\n");
fs.writeFileSync(path.join(proj, "package.json"), JSON.stringify({ name: "proj", version: "1.0.0", type: "module" }));

test("replaceOnce: exact, whitespace-tolerant with indentation kept, ambiguous and missing", () => {
  const src = "function a() {\n    return 1;\n}\nfunction b() {\n    return 2;\n}\n";
  assert.equal(replaceOnce(src, "    return 1;", "    return 10;").text, src.replace("return 1", "return 10"));
  const tol = replaceOnce(src, "function b() {\n  return 2;\n}", "function b() {\n  return 20;\n}");
  assert.equal(tol.how, "whitespace-tolerant"); assert.match(tol.text, /\n    return 20;\n/);
  assert.match(replaceOnce(src, "function", "fn").error, /occurs 2 times/);
  assert.match(replaceOnce(src, "return 9;", "x").error, /not found[\s\S]*nearest line is 2: return 1;/);
  assert.match(replaceOnce(src, "", "x").error, /empty/);
});

test("search_code and list_files: matches with line numbers, skips node_modules and secrets, literal by default", async () => {
  const out = await searchCode({ pattern: "greet", folder: proj });
  assert.match(out, /src\/app\.js:1:export function greet/); assert.match(out, /src\/deep\/util\.js:1:/);
  assert.doesNotMatch(out, /node_modules/); assert.doesNotMatch(out, /\.env/);
  assert.match(await searchCode({ pattern: "n * 2", folder: proj }), /1 match/, "literal, not regex");
  assert.match(await searchCode({ pattern: "gre+t", folder: proj, regex: true, glob: "*.js" }), /matches/);
  assert.match(await searchCode({ pattern: "nothing-here-xyz", folder: proj }), /No matches/);
  assert.match(await searchCode({ pattern: "x", folder: path.join(proj, "nope") }), /folder not found/);
  const ls = listFiles({ folder: proj });
  assert.match(ls, /node_modules\/ \(1 entries, not listed\)/); assert.match(ls, /src\/\n  deep\/\n    util\.js/); assert.match(ls, /\.env  \(secrets: not readable by tools\)/);
  assert.match(listFiles({ folder: proj, depth: 1 }), /src\/\n  … 2 entries deeper/);
});

test("git: status/diff/log/show, revert_file after backup, revert_commit keeps history, outside path refused", async () => {
  const g = (...args) => execFileSync("git", ["-C", proj, ...args], { encoding: "utf8" });
  g("init", "-q"); g("add", "."); g("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "first");
  assert.match(await gitTool({ action: "status", folder: proj }), /last commit: [0-9a-f]+ first/);
  fs.appendFileSync(path.join(proj, "src", "app.js"), "// changed\n");
  assert.match(await gitTool({ action: "diff", folder: proj, path: "src/app.js" }), /\+\/\/ changed/);
  const backed = [];
  assert.match(await gitTool({ action: "revert_file", folder: proj, path: path.join(proj, "src", "app.js"), backup: async (p) => backed.push(...p) }), /Restored src\/app\.js/);
  assert.equal(backed.length, 1); assert.doesNotMatch(fs.readFileSync(path.join(proj, "src", "app.js"), "utf8"), /changed/);
  assert.match(await gitTool({ action: "diff", folder: proj }), /No uncommitted changes/);
  assert.match(await gitTool({ action: "revert_file", folder: proj, path: "../outside.js" }), /inside the repository/);
  fs.writeFileSync(path.join(proj, "src", "new.js"), "x\n");
  assert.match(await gitTool({ action: "revert_file", folder: proj, path: "src/new.js" }), /not in the last commit/);
  g("add", "."); g("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "second");
  const log = await gitTool({ action: "log", folder: proj, count: 5 });
  const sha = /^([0-9a-f]+)  .*second/m.exec(log)[1];
  assert.match(await gitTool({ action: "show", folder: proj, sha }), /new\.js/);
  assert.match(await gitTool({ action: "show", folder: proj, sha: "rm -rf" }), /needs a commit sha/);
  const rev = await gitTool({ action: "revert_commit", folder: proj, sha });
  assert.match(rev, /Reverted [0-9a-f]+ with a new commit/); assert.ok(!fs.existsSync(path.join(proj, "src", "new.js")));
  assert.equal(g("rev-list", "--count", "HEAD").trim(), "3", "history kept: 3 commits");
  assert.match(await gitTool({ action: "status", folder: tmp }), /not inside a git repository/);
});

test("lint: no eslint config → node --check finds the syntax error, then clean", async () => {
  fs.writeFileSync(path.join(proj, "src", "broken.js"), "function (\n");
  assert.match(await lint({ folder: proj }), /node --check: 1 file with syntax errors\nsrc\/broken\.js/);
  fs.rmSync(path.join(proj, "src", "broken.js"));
  assert.match(await lint({ folder: proj }), /JS files parse/);
  assert.match(await lint({ folder: path.join(proj, "node_modules", "left-pad") }), /No checker found|parse/);
});

test("add_dependency: license rule decides, refused packages are never installed, bad names refused", async () => {
  const fake = (lic, status = 200) => async () => ({ ok: status === 200, status, json: async () => ({ name: "pkg", version: "1.2.3", license: lic, description: "d" }) });
  assert.match(await addDependency({ name: "pkg", folder: proj }, { fetchImpl: fake("GPL-3.0") }), /NOT INSTALLED: pkg@1.2.3 has license "GPL-3.0", which Michael's rule refuses/);
  assert.match(await addDependency({ name: "pkg", folder: proj }, { fetchImpl: fake("") }), /NOT INSTALLED: .*no license declared/);
  assert.match(await addDependency({ name: "pkg", folder: proj }, { fetchImpl: fake("Weird-1.0") }), /unrecognised license/);
  assert.match(await addDependency({ name: "pkg", folder: proj }, { fetchImpl: fake("MIT", 404) }), /npm has no package/);
  assert.match(await addDependency({ name: "../evil", folder: proj }, { fetchImpl: fake("MIT") }), /not a valid npm package name/);
  assert.match(await addDependency({ name: "pkg", folder: proj, manager: "gem" }, { fetchImpl: fake("MIT") }), /manager must be npm or pip/);
  assert.match(await addDependency({ name: "pkg", folder: proj, manager: "pip" }, { fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ info: { name: "pkg", version: "1", classifiers: ["License :: OSI Approved :: MIT License"] } }) }) }), /no virtual environment/);
  assert.ok(!fs.existsSync(path.join(proj, "node_modules", "pkg")));
  const c = await checkDependency({ name: "pkg" }, fake("(MIT OR Apache-2.0)"));
  assert.equal(c.ok, true); assert.equal(c.verdict, "allowed");
  const m = await checkDependency({ name: "pkg" }, fake("MPL-2.0"));
  assert.equal(m.verdict, "allowed_unmodified"); assert.match(m.reason, /do not edit its files/);
});

test("license rule: Michael's allowlist and refusals", () => {
  for (const ok of ["MIT", "Apache-2.0", "Apache License 2.0", "BSD-3-Clause", "ISC", "Zlib", "Unlicense", "CC0-1.0", "0BSD", "(MIT OR GPL-3.0)"]) assert.equal(classifyLicense(ok), "allowed", ok);
  for (const bad of ["GPL-3.0", "LGPL-2.1", "AGPL-3.0-only", "CC-BY-NC-4.0", "SSPL-1.0", "BUSL-1.1", "(MIT AND GPL-2.0)", "Elastic License 2.0"]) assert.equal(classifyLicense(bad), "disallowed", bad);
  assert.equal(classifyLicense("MPL-2.0"), "allowed_unmodified"); assert.equal(classifyLicense("SEE LICENSE IN x"), "unknown"); assert.equal(classifyLicense(""), "unknown");
});
