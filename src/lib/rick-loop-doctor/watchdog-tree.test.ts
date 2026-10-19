import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, utimesSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const PASS = path.join(process.cwd(), "scripts", "rick-watchdog-pass.sh");
const git = (cwd: string, ...args: string[]) =>
  spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd, encoding: "utf8" });

/** A real origin + clone, and a fake tsx that records the tree it was started in and whether the files are there. */
function fixture() {
  const root = mkdtempSync(path.join(os.tmpdir(), "wd-tree-"));
  const origin = path.join(root, "origin.git");
  const repo = path.join(root, "repo");
  git(root, "init", "-q", "--bare", "-b", "main", origin);
  git(root, "clone", "-q", origin, repo);
  mkdirSync(path.join(repo, "control-center", "lib"), { recursive: true });
  writeFileSync(path.join(repo, "control-center", "lib", "roadmap-order.js"), "export const x = 1;\n");
  writeFileSync(path.join(repo, "tsconfig.json"), "{}\n");
  writeFileSync(path.join(repo, ".gitignore"), "node_modules\n");
  git(repo, "add", "-A");
  git(repo, "commit", "-q", "-m", "init");
  git(repo, "push", "-q", "origin", "HEAD:main");
  git(repo, "fetch", "-q", "origin");
  const bin = path.join(repo, "node_modules", ".bin");
  mkdirSync(bin, { recursive: true });
  const seen = path.join(root, "seen.txt");
  writeFileSync(
    path.join(bin, "tsx"),
    `#!/bin/bash\necho "$RICK_REPO_ROOT $(test -f "$RICK_REPO_ROOT/control-center/lib/roadmap-order.js" && echo HAS_FILE || echo NO_FILE)" >> "${seen}"\n${process.env.FAKE_DOCTOR_EXTRA || ""}\n`,
  );
  chmodSync(path.join(bin, "tsx"), 0o755);
  const env = {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    RICK_LOOP_DOCTOR_REPO: repo,
    RICK_WATCHDOG_LOCK: path.join(root, "lock", "wd.lock"),
    HERMES_HOME: path.join(root, "hermes"),
    RICK_SCHEDULED_TREE: path.join(root, "scheduled"),
    RICK_PASS_FETCH_TIMEOUT_SEC: "10",
    RICK_PASS_WORKTREE_TIMEOUT_SEC: "20",
    RICK_PASS_DOCTOR_TIMEOUT_SEC: "20",
  } as unknown as NodeJS.ProcessEnv;
  return { root, repo, env, seen, link: env.RICK_SCHEDULED_TREE as string };
}

function pass(env: NodeJS.ProcessEnv): Promise<{ code: number | null; out: string }> {
  return new Promise((resolve) => {
    const child = spawn("bash", [PASS], { env, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout?.on("data", (d) => (out += d));
    child.stderr?.on("data", (d) => (out += d));
    child.on("close", (code) => resolve({ code, out }));
  });
}

test("each pass builds its own folder, the stable name is a link to it, and the doctor starts in a complete tree", async () => {
  const f = fixture();
  const a = await pass(f.env);
  assert.equal(a.code, 0, a.out);
  assert.ok(lstatSync(f.link).isSymbolicLink(), "the stable name is a link");
  const first = readlinkSync(f.link);
  assert.match(readFileSync(f.seen, "utf8"), new RegExp(`${first.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} HAS_FILE`));
  const b = await pass(f.env);
  assert.equal(b.code, 0, b.out);
  const second = readlinkSync(f.link);
  assert.notEqual(second, first, "a new pass uses a new folder");
  assert.ok(existsSync(path.join(first, "control-center", "lib", "roadmap-order.js")), "the earlier pass's folder is not deleted under it");
  assert.ok(existsSync(path.join(second, "control-center", "lib", "roadmap-order.js")));
});

test("old pass folders are removed, the current one and the linked one are kept", async () => {
  const f = fixture();
  await pass(f.env);
  const old = readlinkSync(f.link);
  const longAgo = new Date(Date.now() - 3 * 3600_000);
  utimesSync(old, longAgo, longAgo);
  await pass(f.env);
  await pass(f.env);
  const left = readdirSync(f.root).filter((n) => n.startsWith("scheduled.pass-"));
  assert.ok(!left.includes(path.basename(old)), `old folder removed: ${left.join(",")}`);
  assert.ok(existsSync(readlinkSync(f.link)), "the linked folder is kept");
});

test("a leftover fixed-name folder from the old scheme is replaced by the link", async () => {
  const f = fixture();
  mkdirSync(f.link, { recursive: true });
  writeFileSync(path.join(f.link, "stale.txt"), "x");
  const r = await pass(f.env);
  assert.equal(r.code, 0, r.out);
  assert.ok(lstatSync(f.link).isSymbolicLink());
});

test("a run for any repo other than the real one never uses the live tree's name", async () => {
  const f = fixture();
  const env = { ...f.env } as Record<string, string | undefined>;
  delete env.RICK_SCHEDULED_TREE;
  const r = await pass(env as NodeJS.ProcessEnv);
  assert.equal(r.code, 0, r.out);
  const m = r.out.match(/DOCTOR_TREE=origin\/main (\S+)/);
  assert.ok(m, r.out);
  assert.ok(m![1].startsWith("/tmp/rick-loop-scheduled-other-"), m![1]);
  assert.ok(!m![1].startsWith("/tmp/rick-loop-scheduled.pass-"));
  spawnSync("git", ["-C", f.repo, "worktree", "remove", "--force", m![1]]);
  spawnSync("rm", ["-f", m![1].replace(/\.pass-.*$/, "")]);
});

test("a doctor left running by an earlier pass is stopped; a person's --gate-pr run and look-alike text are left alone", async () => {
  const f = fixture();
  const script = path.join(f.root, "rick-loop-doctor.mts");
  const stay = (...extra: string[]) => spawn("node", ["-e", "setTimeout(()=>{},300000)", script, ...extra], { stdio: "ignore" });
  const orphan = stay();
  const gateRun = stay("--gate-pr", "1");
  const lookAlike = spawn("bash", ["-c", `sleep 300 # ${script}`], { stdio: "ignore" });
  await new Promise((r) => setTimeout(r, 2500));
  const r = await pass({ ...f.env, RICK_PASS_ORPHAN_DOCTOR_SEC: "1" } as NodeJS.ProcessEnv);
  await new Promise((res) => setTimeout(res, 500));
  const alive = (p: { pid?: number }) => spawnSync("kill", ["-0", String(p.pid)]).status === 0;
  const results = { orphan: alive(orphan), gateRun: alive(gateRun), lookAlike: alive(lookAlike) };
  for (const p of [orphan, gateRun, lookAlike]) p.kill();
  assert.deepEqual(results, { orphan: false, gateRun: true, lookAlike: true });
  const log = readFileSync(path.join(f.root, "hermes", "rick-loop-doctor", "LOG.txt"), "utf8");
  assert.match(log, /Stopped a loop doctor left over from an earlier pass/);
  assert.equal(r.code, 0, r.out);
});

test("a new doctor copy that does not parse is not used: the last good copy keeps running, and a fixed one takes over", async () => {
  const f = fixture();
  // The syntax check needs the typescript package that the real repo has.
  const { symlinkSync } = await import("node:fs");
  symlinkSync(path.join(process.cwd(), "node_modules", "typescript"), path.join(f.repo, "node_modules", "typescript"));
  mkdirSync(path.join(f.repo, "scripts"), { recursive: true });
  copyFileSync(path.join(process.cwd(), "scripts", "rick-app-alerts.mjs"), path.join(f.repo, "scripts", "rick-app-alerts.mjs"));
  writeFileSync(path.join(f.repo, "scripts", "rick-loop-doctor.mts"), "export function ok() {\n  return 1;\n}\n");
  git(f.repo, "add", "-A");
  git(f.repo, "commit", "-q", "-m", "doctor");
  git(f.repo, "push", "-q", "origin", "HEAD:main");
  const a = await pass(f.env);
  assert.equal(a.code, 0, a.out);
  const good = readlinkSync(f.link);

  writeFileSync(path.join(f.repo, "scripts", "rick-loop-doctor.mts"), "export function broken() {\n  return 1;\n");
  git(f.repo, "commit", "-q", "-am", "break it");
  git(f.repo, "push", "-q", "origin", "HEAD:main");
  const b = await pass(f.env);
  assert.match(b.out, /DOCTOR_TREE_SYNTAX_ERROR=scripts\/rick-loop-doctor\.mts/);
  assert.equal(readlinkSync(f.link), good, "the link still names the last good copy");
  const lines = readFileSync(f.seen, "utf8").trim().split("\n");
  assert.ok(lines[lines.length - 1].startsWith(good), "the doctor ran from the last good copy");
  assert.match(readFileSync(path.join(f.env.HERMES_HOME as string, "rick-loop-doctor", "LOG.txt"), "utf8"), /does not parse/);
  const inbox = readFileSync(path.join(f.env.HERMES_HOME as string, "rick-app-alerts", "inbox.json"), "utf8");
  assert.match(inbox, /newest loop code does not parse/, "Michael's app inbox got the alert");

  writeFileSync(path.join(f.repo, "scripts", "rick-loop-doctor.mts"), "export function fixed() {\n  return 2;\n}\n");
  git(f.repo, "commit", "-q", "-am", "fix it");
  git(f.repo, "push", "-q", "origin", "HEAD:main");
  const c = await pass(f.env);
  assert.equal(c.code, 0, c.out);
  assert.notEqual(readlinkSync(f.link), good, "the fixed copy takes over");
});

// L-023: the scheduled tree once lacked a tracked file for one pass ("Cannot find module '/tmp/rick-loop-scheduled..."). The watchdog must restore it before the doctor starts,
// and must not start the doctor from a tree it could not complete.
test("L-023: a fresh tree that lacks a tracked file is restored before the doctor starts, and the pass says so", async () => {
  const f = fixture();
  const marker = path.join(f.root, "hook-ran");
  // post-checkout runs inside `git worktree add`: delete a tracked file once, as the real incident did.
  const hooks = path.join(f.repo, ".git", "hooks");
  mkdirSync(hooks, { recursive: true });
  writeFileSync(path.join(hooks, "post-checkout"), `#!/bin/bash\nif [ ! -e "${marker}" ] && [ -e control-center/lib/roadmap-order.js ]; then rm control-center/lib/roadmap-order.js; touch "${marker}"; fi\n`);
  chmodSync(path.join(hooks, "post-checkout"), 0o755);
  const a = await pass(f.env);
  assert.equal(a.code, 0, a.out);
  assert.ok(existsSync(marker), "the fixture really removed the file");
  assert.match(a.out, /DOCTOR_TREE_INCOMPLETE=restoring missing files/);
  const lines = readFileSync(f.seen, "utf8").trim().split("\n");
  assert.match(lines[lines.length - 1], /HAS_FILE$/, "the doctor started in a tree that has the file");
  assert.ok(existsSync(path.join(readlinkSync(f.link), "control-center", "lib", "roadmap-order.js")));
});

test("L-023: a tree that cannot be completed is never used: the link is not moved and the failure is logged", async () => {
  const f = fixture();
  const good = await pass(f.env);
  assert.equal(good.code, 0, good.out);
  const before = readlinkSync(f.link);
  const hooks = path.join(f.repo, ".git", "hooks");
  mkdirSync(hooks, { recursive: true });
  // every checkout deletes the file again, so the restore cannot succeed
  writeFileSync(path.join(hooks, "post-checkout"), `#!/bin/bash\nrm -f control-center/lib/roadmap-order.js\n`);
  chmodSync(path.join(hooks, "post-checkout"), 0o755);
  const b = await pass(f.env);
  assert.match(b.out, /DOCTOR_TREE_INCOMPLETE=not used/);
  assert.equal(readlinkSync(f.link), before, "the link still names the last complete copy");
  assert.match(readFileSync(path.join(f.env.HERMES_HOME as string, "rick-loop-doctor", "LOG.txt"), "utf8"), /working copy was incomplete and was not used/);
});
