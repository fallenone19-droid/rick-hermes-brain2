/**
 * The self-edit guard (lib/self-edit-guard.js): risk classes; quick checks catch a broken file and revert it at once; the
 * Inspector's grade decides — B+ is pushed to origin main (and a critical file asks for a restart), below B is reverted;
 * an unreadable grade keeps the change but pushes nothing; the guard is off in tests unless asked for.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { guardEnabled, guardLanding, guardSelfEdit, inspectSelfEdit, pushMain, quickChecks, relatedTestFile, selfEditRisk, startupSmoke } from "../lib/self-edit-guard.js";

const git = (cwd, ...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

/** A Rick-shaped repo on main with a bare origin, plus one committed change in `file` to judge. */
function rickRepo({ file, content }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "rick-selfedit-"));
  const bare = path.join(root, "origin.git");
  const repo = path.join(root, "repo");
  execFileSync("git", ["init", "-q", "--bare", bare]);
  execFileSync("git", ["init", "-q", "-b", "main", repo]);
  fs.mkdirSync(path.join(repo, "control-center", "lib"), { recursive: true });
  fs.mkdirSync(path.join(repo, "control-center", "public"), { recursive: true });
  fs.writeFileSync(path.join(repo, "control-center", "lib", "ok.js"), "export const a = 1;\n");
  git(repo, "add", "-A"); git(repo, "commit", "-q", "-m", "init");
  git(repo, "remote", "add", "origin", bare); git(repo, "push", "-q", "-u", "origin", "main");
  const target = path.join(repo, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
  git(repo, "add", "-A"); git(repo, "commit", "-q", "-m", "Rick live-chat edit");
  return { root, repo, bare, target, sha: git(repo, "rev-parse", "HEAD") };
}
const env = (o = {}) => ({ RICK_SELF_EDIT_GUARD: "1", RICK_SELF_EDIT_RESTART: "0", ...o });

test("guard is off during tests unless asked for, and RICK_SELF_EDIT_GUARD=0 turns it off anywhere", () => {
  assert.equal(guardEnabled({ NODE_TEST_CONTEXT: "1" }), false);
  assert.equal(guardEnabled({ NODE_TEST_CONTEXT: "1", RICK_SELF_EDIT_GUARD: "1" }), true);
  assert.equal(guardEnabled({ RICK_SELF_EDIT_GUARD: "0" }), false);
  assert.equal(guardEnabled({}), true);
});

test("risk classes: server/lib/migrations/package.json are critical, public is ui, docs and other repos are none", () => {
  const roots = ["/r"];
  assert.equal(selfEditRisk("/r/control-center/server.js", roots), "critical");
  assert.equal(selfEditRisk("/r/control-center/lib/rick-chat.js", roots), "critical");
  assert.equal(selfEditRisk("/r/control-center/lib/cc-graceful-restart.sh", roots), "critical");
  assert.equal(selfEditRisk("/r/control-center/migrations/010.js", roots), "critical");
  assert.equal(selfEditRisk("/r/control-center/package.json", roots), "critical");
  assert.equal(selfEditRisk("/r/control-center/public/home.js", roots), "ui");
  assert.equal(selfEditRisk("/r/README.md", roots), "none");
  assert.equal(selfEditRisk("/r/control-center/test/x.test.js", roots), "none");
  assert.equal(selfEditRisk("/elsewhere/control-center/server.js", roots), "none");
});

test("quick checks: a syntax error, bad JSON and bad bash are caught; good files pass", async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "qc-"));
  fs.writeFileSync(path.join(d, "bad.js"), "const = ;\n");
  fs.writeFileSync(path.join(d, "good.js"), "export const x = 1;\n");
  fs.writeFileSync(path.join(d, "bad.json"), "{ nope");
  fs.writeFileSync(path.join(d, "bad.sh"), "if [ 1 ]; then\n");
  assert.equal((await quickChecks(path.join(d, "bad.js"))).ok, false);
  assert.equal((await quickChecks(path.join(d, "good.js"))).ok, true);
  assert.equal((await quickChecks(path.join(d, "bad.json"))).ok, false);
  assert.equal((await quickChecks(path.join(d, "bad.sh"))).ok, false);
  assert.equal((await quickChecks(path.join(d, "notes.md"))).ok, true);
  fs.rmSync(d, { recursive: true, force: true });
});

test("relatedTestFile finds control-center/test/<name>.test.js for a lib or public file", () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "rt-"));
  fs.mkdirSync(path.join(d, "control-center", "test"), { recursive: true });
  fs.writeFileSync(path.join(d, "control-center", "test", "foo.test.js"), "");
  assert.equal(relatedTestFile(d, path.join(d, "control-center", "lib", "foo.js")), path.join(d, "control-center", "test", "foo.test.js"));
  assert.equal(relatedTestFile(d, path.join(d, "control-center", "lib", "bar.js")), null);
  assert.equal(relatedTestFile(d, path.join(d, "README.md")), null);
  fs.rmSync(d, { recursive: true, force: true });
});

test("a broken critical file is REVERTED at once by the quick checks, before any Inspector", async () => {
  const r = rickRepo({ file: "control-center/lib/broken.js", content: "export const = ;\n" });
  let graderCalls = 0;
  const out = await guardSelfEdit({ filePath: r.target, repoDir: r.repo, sha: r.sha, reason: "test", env: env(), roots: [r.repo], grader: async () => { graderCalls++; return { ok: true, text: '{"grade":"A"}' }; } });
  assert.match(out, /REVERTED by the self-edit guard: syntax error/);
  assert.equal(fs.existsSync(r.target), false, "the revert removed the new file");
  assert.match(git(r.repo, "log", "--oneline", "-1"), /Revert/);
  assert.equal(graderCalls, 0, "nothing reached the Inspector");
  fs.rmSync(r.root, { recursive: true, force: true });
});

test("a ui edit that passes the checks is handed to the Inspector in the background; B pushes to origin main", async () => {
  const r = rickRepo({ file: "control-center/public/widget.js", content: "document.title = 'x';\n" });
  const posts = [];
  const out = await guardSelfEdit({ filePath: r.target, repoDir: r.repo, sha: r.sha, reason: "make the title x", env: env(), roots: [r.repo], post: (t) => posts.push(t), grader: async () => ({ ok: true, text: '{"grade":"B","summary":"Sets the title. Fine.","wrong":[]}' }) });
  assert.match(out, /checks passed/);
  for (let i = 0; i < 50 && !posts.length; i++) await new Promise((res) => setTimeout(res, 100));
  assert.equal(posts.length, 1, posts.join("\n"));
  assert.match(posts[0], /graded Rick's self-edit \(widget\.js\) B/);
  assert.match(posts[0], /Pushed to GitHub main/);
  assert.equal(git(r.bare, "rev-parse", "main"), r.sha, "origin main now has the edit");
  fs.rmSync(r.root, { recursive: true, force: true });
});

test("below B the Inspector's verdict reverts the commit and the chat is told why; nothing is pushed", async () => {
  const r = rickRepo({ file: "control-center/public/widget.js", content: "localStorage.clear();\n" });
  const posts = [];
  const res = await inspectSelfEdit({ repoDir: r.repo, sha: r.sha, files: [r.target], reason: "x", risk: "ui", env: env(), post: (t) => posts.push(t), grader: async () => ({ ok: true, text: '{"grade":"D","summary":"Wipes storage.","wrong":["widget.js clears all local storage"]}' }) });
  assert.equal(res.reverted, true);
  assert.equal(fs.existsSync(r.target), false);
  assert.match(posts[0], /D: REVERTED/);
  assert.match(posts[0], /clears all local storage/);
  assert.notEqual(git(r.bare, "rev-parse", "main"), r.sha, "origin main did not get the bad edit");
  fs.rmSync(r.root, { recursive: true, force: true });
});

test("a critical pass asks for a restart (after the push); an unreadable grade keeps the change and pushes nothing", async () => {
  const r = rickRepo({ file: "control-center/lib/new.js", content: "export const b = 2;\n" });
  const posts = []; let restarted = 0;
  const res = await inspectSelfEdit({ repoDir: r.repo, sha: r.sha, files: [r.target], reason: "x", risk: "critical", env: env({ RICK_SELF_EDIT_RESTART: "1" }), post: (t) => posts.push(t), restart: async () => { restarted++; return { ok: true }; }, grader: async () => ({ ok: true, text: '{"grade":"A","summary":"Adds b.","wrong":[]}' }) });
  assert.equal(res.restarted, true); assert.equal(restarted, 1);
  assert.match(posts[0], /Restarting Rick to load it/);
  assert.equal(git(r.bare, "rev-parse", "main"), r.sha);
  const r2 = rickRepo({ file: "control-center/lib/new2.js", content: "export const c = 3;\n" });
  const posts2 = [];
  const res2 = await inspectSelfEdit({ repoDir: r2.repo, sha: r2.sha, files: [r2.target], reason: "x", risk: "critical", env: env(), post: (t) => posts2.push(t), grader: async () => ({ ok: false, reason: "not_installed" }) });
  assert.equal(res2.graded, false);
  assert.match(posts2[0], /could not grade.*not installed.*kept but NOT pushed/);
  assert.notEqual(git(r2.bare, "rev-parse", "main"), r2.sha);
  fs.rmSync(r.root, { recursive: true, force: true }); fs.rmSync(r2.root, { recursive: true, force: true });
});

test("pushMain refuses when not on main or main does not track origin/main", async () => {
  const r = rickRepo({ file: "control-center/public/w.js", content: "1;\n" });
  git(r.repo, "checkout", "-q", "-b", "side");
  assert.match((await pushMain(r.repo)).detail, /not on main/);
  git(r.repo, "checkout", "-q", "main"); git(r.repo, "branch", "--unset-upstream");
  assert.match((await pushMain(r.repo)).detail, /does not track origin\/main/);
  fs.rmSync(r.root, { recursive: true, force: true });
});

test("startup smoke: a server that answers /api/health passes; one that crashes fails, both on a spare port", async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "smoke-"));
  fs.mkdirSync(path.join(d, "control-center"));
  const srv = path.join(d, "control-center", "server.js");
  fs.writeFileSync(srv, 'import http from "node:http"; http.createServer((q, s) => { s.statusCode = q.url === "/api/health" ? 200 : 404; s.end("ok"); }).listen(Number(process.env.PORT), process.env.HOST);\n');
  fs.writeFileSync(path.join(d, "control-center", "package.json"), '{"type":"module"}');
  const good = await startupSmoke(d, { timeoutMs: 8000 });
  assert.equal(good.ok, true, good.detail);
  fs.writeFileSync(srv, 'throw new Error("boom at startup");\n');
  const bad = await startupSmoke(d, { timeoutMs: 6000 });
  assert.equal(bad.ok, false);
  assert.match(bad.detail, /boom at startup/);
  fs.rmSync(d, { recursive: true, force: true });
});

test("guardLanding (a worker's merge of several files): one broken file reverts the whole commit; a clean landing goes to the Inspector and B pushes", async () => {
  const r = rickRepo({ file: "control-center/public/w1.js", content: "document.title = 'a';\n" });
  fs.writeFileSync(path.join(r.repo, "control-center", "public", "w2.js"), "const = ;\n");
  git(r.repo, "add", "-A"); git(r.repo, "commit", "-q", "--amend", "--no-edit");
  const sha = git(r.repo, "rev-parse", "HEAD");
  const bad = await guardLanding({ repoDir: r.repo, sha, files: [r.target, path.join(r.repo, "control-center", "public", "w2.js")], reason: "x", env: env(), roots: [r.repo], grader: async () => { throw new Error("must not be called"); } });
  assert.equal(bad.ok, false); assert.match(bad.detail, /REVERTED by the self-edit guard: syntax error in w2\.js/);
  assert.equal(fs.existsSync(r.target), false, "the whole landing was reverted, w1 included");
  const r2 = rickRepo({ file: "control-center/public/w1.js", content: "document.title = 'a';\n" });
  const posts = []; let verdict = null;
  const ok = await guardLanding({ repoDir: r2.repo, sha: r2.sha, files: [r2.target], reason: "x", env: env(), roots: [r2.repo], post: (t) => posts.push(t), onVerdict: (v) => { verdict = v; }, grader: async () => ({ ok: true, text: '{"grade":"B","summary":"Fine.","wrong":[]}' }) });
  assert.equal(ok.ok, true); assert.match(ok.detail, /Inspector is grading/);
  for (let i = 0; i < 50 && !verdict; i++) await new Promise((res) => setTimeout(res, 100));
  assert.equal(verdict?.kept, true);
  assert.equal(git(r2.bare, "rev-parse", "main"), r2.sha, "pushed to origin main");
  fs.rmSync(r.root, { recursive: true, force: true }); fs.rmSync(r2.root, { recursive: true, force: true });
});
