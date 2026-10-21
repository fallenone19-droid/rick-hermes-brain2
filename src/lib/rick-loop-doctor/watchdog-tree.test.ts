import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { rmSync, chmodSync, copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { git, makeRepoWithOrigin, publishMain } from "./watchdog-fixture";

const ROOT = path.join(__dirname, "..", "..", ".."); // the checkout this test file is in, whatever folder the run starts in
const PASS = path.join(ROOT, "scripts", "rick-watchdog-pass.sh");

/** A real origin + clone (built without a push, every git call throws on failure), and a fake tsx that records the tree it was started in and whether the files are there. */
function fixture() {
  const root = mkdtempSync(path.join(os.tmpdir(), "wd-tree-"));
  const { origin, repo } = makeRepoWithOrigin(root, { "control-center/lib/roadmap-order.js": "export const x = 1;\n" });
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
  return { root, origin, repo, env, seen, link: env.RICK_SCHEDULED_TREE as string };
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
  // Another repository's tree goes under TMPDIR (a test run's private folder, deleted with it), not into /tmp where it used to pile up (L-011).
  const priv = mkdtempSync(path.join(os.tmpdir(), "wd-other-"));
  env.TMPDIR = priv;
  let tree = "";
  try {
    const r = await pass(env as NodeJS.ProcessEnv);
    assert.equal(r.code, 0, r.out);
    const m = r.out.match(/DOCTOR_TREE=origin\/main (\S+)/);
    assert.ok(m, r.out);
    tree = m![1];
    assert.ok(tree.startsWith(`${priv}/rick-loop-scheduled-other-`), tree);
    assert.ok(!tree.startsWith("/tmp/rick-loop-scheduled.pass-"));
  } finally {
    // whether the test passed or failed, nothing is left behind
    if (tree) spawnSync("git", ["-C", f.repo, "worktree", "remove", "--force", tree]);
    rmSync(priv, { recursive: true, force: true });
  }
});

test("a doctor left running by an earlier pass is stopped; a person's --gate-pr run and look-alike text are left alone", async () => {
  const f = fixture();
  // The orphan is one of THIS pass's own family (a per-pass folder of the scheduled-tree link); the pass never stops a doctor anywhere else (next test).
  const script = path.join(`${f.link}.pass-earlier`, "scripts", "rick-loop-doctor.mts");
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
  symlinkSync(path.join(ROOT, "node_modules", "typescript"), path.join(f.repo, "node_modules", "typescript"));
  mkdirSync(path.join(f.repo, "scripts"), { recursive: true });
  copyFileSync(path.join(ROOT, "scripts", "rick-app-alerts.mjs"), path.join(f.repo, "scripts", "rick-app-alerts.mjs"));
  writeFileSync(path.join(f.repo, "scripts", "rick-loop-doctor.mts"), "export function ok() {\n  return 1;\n}\n");
  git(f.repo, "add", "-A");
  git(f.repo, "commit", "-q", "-m", "doctor");
  publishMain(f.origin, f.repo);
  const a = await pass(f.env);
  assert.equal(a.code, 0, a.out);
  const good = readlinkSync(f.link);

  writeFileSync(path.join(f.repo, "scripts", "rick-loop-doctor.mts"), "export function broken() {\n  return 1;\n");
  git(f.repo, "commit", "-q", "-am", "break it");
  publishMain(f.origin, f.repo);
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
  publishMain(f.origin, f.repo);
  const c = await pass(f.env);
  assert.equal(c.code, 0, c.out);
  assert.notEqual(readlinkSync(f.link), good, "the fixed copy takes over");
});

test("a doctor that does not run from this pass's own folders is never stopped, even when it is old: a test or a drill must not stop the live doctor", async () => {
  const f = fixture();
  const elsewhere = mkdtempSync(path.join(os.tmpdir(), "wd-live-"));
  const script = path.join(elsewhere, "scripts", "rick-loop-doctor.mts"); // stands in for the live doctor (/tmp/rick-loop-scheduled.pass-.../scripts/...)
  const live = spawn("node", ["-e", "setTimeout(()=>{},300000)", script], { stdio: "ignore" });
  try {
    await new Promise((r) => setTimeout(r, 2500));
    const r = await pass({ ...f.env, RICK_PASS_ORPHAN_DOCTOR_SEC: "1" } as NodeJS.ProcessEnv);
    await new Promise((res) => setTimeout(res, 500));
    assert.equal(spawnSync("kill", ["-0", String(live.pid)]).status, 0, "the old doctor outside this pass's folders is still running");
    const logFile = path.join(f.root, "hermes", "rick-loop-doctor", "LOG.txt");
    assert.doesNotMatch(existsSync(logFile) ? readFileSync(logFile, "utf8") : "", /Stopped a loop doctor left over/);
    assert.equal(r.code, 0, r.out);
  } finally {
    live.kill();
  }
});

// ---- L-023: the doctor runs only from a complete scheduled snapshot. A git shim (real git underneath) makes the tree incomplete at a chosen moment. ----
const realGit = spawnSync("which", ["git"], { encoding: "utf8" }).stdout.trim();
const FILE = "control-center/lib/roadmap-order.js";

/** A shim in front of git: `mode` decides what goes wrong. Calls are counted in <root>/calls. */
function shimGit(f: ReturnType<typeof fixture>, mode: "delete-after-add-no-restore" | "delete-after-add" | "ls-files-fails" | "delete-on-fifth-ls-files" | "worktree-add-fails" | "off") {
  const shim = path.join(f.root, "shim");
  mkdirSync(shim, { recursive: true });
  const count = path.join(f.root, "ls-count");
  const script = `#!/bin/bash
args="$*"
case "$MODE" in
  delete-after-add-no-restore)
    case "$args" in
      *"checkout -- ."*) exit 1 ;;
      *"worktree add"*) ${realGit} "$@"; rc=$?; nt="${"${@: -2:1}"}"; rm -f "$nt/${FILE}"; exit $rc ;;
    esac ;;
  delete-after-add)
    case "$args" in
      *"worktree add"*) ${realGit} "$@"; rc=$?; nt="${"${@: -2:1}"}"; rm -f "$nt/${FILE}"; exit $rc ;;
    esac ;;
  ls-files-fails)
    case "$args" in *"ls-files"*) exit 2 ;; esac ;;
  worktree-add-fails)
    case "$args" in *"worktree add"*) exit 1 ;; esac ;;
  delete-on-fifth-ls-files)
    case "$args" in
      *"ls-files"*)
        n=$(( $(cat "${count}" 2>/dev/null || echo 0) + 1 )); echo $n > "${count}"
        if [ "$n" -eq 5 ]; then wd="$2"; rm -f "$wd/${FILE}"; fi ;;
    esac ;;
esac
exec ${realGit} "$@"
`;
  writeFileSync(path.join(shim, "git"), script);
  chmodSync(path.join(shim, "git"), 0o755);
  return { ...f.env, PATH: `${shim}:${process.env.PATH}`, MODE: mode } as unknown as NodeJS.ProcessEnv;
}

const doctorRuns = (f: ReturnType<typeof fixture>) => (existsSync(f.seen) ? readFileSync(f.seen, "utf8").trim().split("\n").filter(Boolean) : []);
const hermesLog = (f: ReturnType<typeof fixture>) => readFileSync(path.join(f.env.HERMES_HOME as string, "rick-loop-doctor", "LOG.txt"), "utf8");
const heartbeat = (f: ReturnType<typeof fixture>) => JSON.parse(readFileSync(path.join(f.env.HERMES_HOME as string, "rick-linux-mirror", "HEARTBEAT.json"), "utf8"));
const snapshot = (f: ReturnType<typeof fixture>) => ({ head: git(f.repo, "rev-parse", "HEAD").trim(), status: git(f.repo, "status", "--porcelain") });

test("L-023 (1): a tree that loses a tracked file and cannot be restored, with no last-good tree, is refused: the doctor does not run, no stable link, the repo is untouched", async () => {
  const f = fixture();
  const before = snapshot(f);
  const r = await pass(shimGit(f, "delete-after-add-no-restore"));
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /DOCTOR_TREE_INCOMPLETE=restoring missing files[\s\S]*DOCTOR_TREE_INCOMPLETE=refused/, "the tree build was attempted (and the restore tried) before the refusal");
  assert.deepEqual(doctorRuns(f), [], "the doctor never started");
  assert.equal(existsSync(f.link), false, "no stable link was created");
  assert.equal(heartbeat(f).result, "FAIL");
  assert.deepEqual(snapshot(f), before, "the repo checkout is untouched");
  assert.match(hermesLog(f), /had no complete working copy/);
});

test("L-023 (2): the same missing file, but the restore works: the doctor runs once from the complete per-pass tree and the stable link names it", async () => {
  const f = fixture();
  const r = await pass(shimGit(f, "delete-after-add"));
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /DOCTOR_TREE_INCOMPLETE=restoring missing files/);
  const runs = doctorRuns(f);
  assert.equal(runs.length, 1);
  assert.match(runs[0]!, /HAS_FILE$/);
  assert.ok(existsSync(path.join(readlinkSync(f.link), FILE)));
});

test("L-023 (3): with a complete last-good tree, an incomplete new tree that cannot be restored is refused and the doctor runs from the OLD complete tree", async () => {
  const f = fixture();
  const first = await pass(f.env);
  assert.equal(first.code, 0, first.out);
  const good = readlinkSync(f.link);
  const goodFile = readFileSync(path.join(good, FILE), "utf8");
  const r = await pass(shimGit(f, "delete-after-add-no-restore"));
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /DOCTOR_TREE_INCOMPLETE=not used/);
  assert.equal(readlinkSync(f.link), good, "the link still names the last good tree");
  const runs = doctorRuns(f);
  assert.equal(runs.length, 2);
  assert.ok(runs[1]!.startsWith(good) && runs[1]!.endsWith("HAS_FILE"), `second run: ${runs[1]}`);
  assert.equal(readFileSync(path.join(good, FILE), "utf8"), goodFile, "the old tree is byte-for-byte unchanged");
});

test("L-023 (4): a git that FAILS while checking the tree is read as an incomplete tree, never as a complete one: the doctor does not run", async () => {
  const f = fixture();
  const r = await pass(shimGit(f, "ls-files-fails"));
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /DOCTOR_TREE_INCOMPLETE=not used[\s\S]*DOCTOR_TREE_INCOMPLETE=refused/, "the new tree was built, judged incomplete and not used, before the refusal");
  assert.deepEqual(doctorRuns(f), []);
  assert.equal(existsSync(f.link), false);
});

test("L-023 (5): when no tree can be built and there is no last-good tree, the pass refuses instead of running from the repo checkout", async () => {
  const f = fixture();
  const r = await pass(shimGit(f, "worktree-add-fails"));
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /DOCTOR_TREE_INCOMPLETE=refused/);
  assert.deepEqual(doctorRuns(f), []);
});

test("L-023 (6): a file lost AFTER the tree is promoted but BEFORE the doctor starts is caught by the check at the start boundary", async () => {
  const f = fixture();
  const r = await pass(shimGit(f, "delete-on-fifth-ls-files"));
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /DOCTOR_TREE=origin\/main/, "the build-time checks passed and the tree WAS promoted (the file is lost only at the fifth check, the start boundary)");
  assert.ok(existsSync(f.link), "the stable link names the promoted tree");
  assert.match(r.out, /DOCTOR_TREE_INCOMPLETE=refused/);
  assert.deepEqual(doctorRuns(f), [], "the doctor never started");
  assert.equal(heartbeat(f).result, "FAIL");
  assert.equal(existsSync(path.join(readlinkSync(f.link), FILE)), false, "the file really was gone from the promoted tree");
});

test("L-023 (7): a dangling stable link with no tree that can be built is refused (a malformed last-good link is not a tree)", async () => {
  const f = fixture();
  symlinkSync(path.join(f.root, "does-not-exist"), f.link);
  const r = await pass(shimGit(f, "worktree-add-fails"));
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /DOCTOR_TREE_INCOMPLETE=refused/);
  assert.deepEqual(doctorRuns(f), []);
});
