import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";

const PASS = path.join(process.cwd(), "scripts", "rick-watchdog-pass.sh");
const made: string[] = [];
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));

const git = (cwd: string, ...a: string[]) => execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", "-c", "commit.gpgsign=false", ...a], { cwd, encoding: "utf8" }).trim();

/** A real origin, a clone of it that is `behind` commits behind, and a fake doctor (tsx). */
function fixture(behind: number, opts: { dirty?: boolean; featureBranch?: boolean } = {}) {
  const root = mkdtempSync(path.join(os.tmpdir(), "wd-sync-"));
  made.push(root);
  const origin = path.join(root, "origin");
  const work = path.join(root, "work");
  const repo = path.join(root, "repo");
  mkdirSync(origin);
  git(origin, "init", "-q", "-b", "main", ".");
  writeFileSync(path.join(origin, "a.txt"), "1\n");
  git(origin, "add", "-A");
  git(origin, "commit", "-q", "-m", "c0");
  git(root, "clone", "-q", origin, repo);
  for (let i = 1; i <= behind; i++) {
    writeFileSync(path.join(origin, "a.txt"), `${i + 1}\n`);
    git(origin, "commit", "-q", "-am", `c${i}`);
  }
  if (opts.featureBranch) {
    git(repo, "switch", "-q", "-c", "feature");
    writeFileSync(path.join(repo, "mine.txt"), "mine\n");
    git(repo, "add", "mine.txt");
    git(repo, "commit", "-q", "-m", "my local commit");
  }
  mkdirSync(path.join(repo, "node_modules", ".bin"), { recursive: true });
  writeFileSync(path.join(repo, "node_modules", ".bin", "tsx"), "#!/bin/bash\necho DOCTOR_RAN\n");
  chmodSync(path.join(repo, "node_modules", ".bin", "tsx"), 0o755);
  if (opts.dirty) writeFileSync(path.join(repo, "a.txt"), "local edit\n");
  const hermes = path.join(root, "hermes");
  const env = { PATH: process.env.PATH, HOME: process.env.HOME, RICK_LOOP_DOCTOR_REPO: repo, RICK_WATCHDOG_LOCK: path.join(root, "lock", "wd.lock"), HERMES_HOME: hermes, RICK_SCHEDULED_TREE: path.join(root, "tree") } as unknown as NodeJS.ProcessEnv;
  return { root, repo, hermes, env, origin };
}

const runPass = (env: NodeJS.ProcessEnv) => spawnSync("bash", [PASS], { env, encoding: "utf8", timeout: 120_000 });
const fresh = (hermes: string) => JSON.parse(readFileSync(path.join(hermes, "rick-loop-doctor", "code-freshness.json"), "utf8"));
const log = (hermes: string) => readFileSync(path.join(hermes, "rick-loop-doctor", "LOG.txt"), "utf8");

test("a repo checkout that is 3 commits behind main is brought up to date, and the record says 0 behind", () => {
  const f = fixture(3);
  assert.equal(git(f.repo, "rev-list", "--count", "HEAD..origin/main"), "0", "before the pass it does not even know it is behind");
  const r = runPass(f.env);
  assert.match(r.stdout, /DOCTOR_RAN/);
  assert.equal(readFileSync(path.join(f.repo, "a.txt"), "utf8"), "4\n", "the working files are current");
  assert.match(log(f.hermes), /brought up to date with main \(3 commits\)/);
  const rec = fresh(f.hermes);
  assert.equal(rec.repo_checkout_behind_main, "0");
  assert.equal(rec.doctor_tree_behind_main, "0");
});

test("a checkout with local changes is not touched, is reported behind, and raises the alert", () => {
  const f = fixture(2, { dirty: true });
  runPass(f.env);
  assert.equal(readFileSync(path.join(f.repo, "a.txt"), "utf8"), "local edit\n");
  assert.match(log(f.hermes), /has local changes, so it was not brought up to date/);
  assert.equal(fresh(f.hermes).repo_checkout_behind_main, "2");
  assert.match(log(f.hermes), /Doctor code is behind main: doctor copy 0 commits, repo checkout 2 commits/);
  assert.ok(existsSync(path.join(f.hermes, "rick-loop-doctor", "code-freshness.json")));
});

test("a checkout left on a feature branch is moved to main and brought up to date; the branch and its commit are kept", () => {
  const f = fixture(3, { featureBranch: true });
  assert.equal(git(f.repo, "rev-parse", "--abbrev-ref", "HEAD"), "feature");
  runPass(f.env);
  assert.match(log(f.hermes), /was on branch feature; moved to main/);
  assert.equal(git(f.repo, "rev-parse", "--abbrev-ref", "HEAD"), "main");
  assert.equal(readFileSync(path.join(f.repo, "a.txt"), "utf8"), "4\n");
  assert.equal(git(f.repo, "rev-list", "--count", "main..feature"), "1", "the local commit is still on its branch");
  assert.equal(fresh(f.hermes).repo_checkout_behind_main, "0");
  assert.doesNotMatch(log(f.hermes), /Doctor code is behind main/);
});

const ROOT = process.cwd();
const withAlertsScript = (repo: string) => {
  mkdirSync(path.join(repo, "scripts"), { recursive: true });
  writeFileSync(path.join(repo, "scripts", "rick-app-alerts.mjs"), readFileSync(path.join(ROOT, "scripts", "rick-app-alerts.mjs")));
};
const inboxRows = (hermes: string) => JSON.parse(readFileSync(path.join(hermes, "rick-app-alerts", "inbox.json"), "utf8")).alerts as Array<{ id: string; kind: string; title: string; body: string; at: string; revision?: number }>;
const policy = async (rows: unknown[], state: unknown) => {
  const { applyPushPolicy, emptyPushState } = await import(path.join(ROOT, "control-center", "lib", "phone-push.js"));
  return applyPushPolicy(rows, { pendingGates: new Map() }, state ?? emptyPushState(), new Date());
};

test("stale code lifecycle through the real phone policy: pushed with its own wording; clearing it announces recovery and closes the stop so a later stop is pushed", async () => {
  const f = fixture(2, { featureBranch: true, dirty: true });
  withAlertsScript(f.repo);
  runPass(f.env);
  assert.equal(git(f.repo, "rev-parse", "--abbrev-ref", "HEAD"), "feature");
  assert.match(log(f.hermes), /on branch feature, not main, and could not be moved/);
  assert.match(log(f.hermes), /Doctor code is behind main: doctor copy 0 commits, repo checkout 2 commits/);
  const one = await policy(inboxRows(f.hermes), null);
  const stale = one.rows.find((r: { id: string }) => r.id === "stopped:doctor-code");
  assert.ok(stale && stale.push === true, "pushed to the phone");
  assert.match(stale.body, /out-of-date code/);
  assert.match(stale.body, /Bring the Rick repo checkout up to date with main/);
  assert.doesNotMatch(stale.body, /Restart the PC/);
  // The checkout is made clean: the next pass moves it to main, and the row goes with ONE "working again" push.
  git(f.repo, "checkout", "--", "a.txt");
  runPass(f.env);
  assert.equal(git(f.repo, "rev-parse", "--abbrev-ref", "HEAD"), "main");
  const rows2 = inboxRows(f.hermes);
  assert.ok(!rows2.some((r) => r.id === "stopped:doctor-code"), "the stale row is gone");
  const two = await policy(rows2, one.state);
  assert.ok(two.rows.some((r: { title: string; push: boolean }) => /working again/i.test(r.title) && r.push), "recovery is announced");
  assert.equal(two.state.stopOpen, null, "the stop is closed");
  // A later, independent stop is pushed (it is not swallowed by a stop episode that never closed).
  const { applyAppAlerts } = await import(path.join(ROOT, "scripts", "rick-app-alerts.mjs"));
  const later = applyAppAlerts({ alerts: rows2 }, [{ kind: "stopped", key: "login", title: "Rick has stopped", message: "Claude login expired.\nLog in again." }]).alerts;
  const three = await policy(later, two.state);
  assert.ok(three.rows.find((r: { id: string }) => r.id === "stopped:login")?.push === true);
});

test("clearing stale code while another stop is still standing does NOT announce that Rick is working again", async () => {
  const f = fixture(2, { featureBranch: true, dirty: true });
  withAlertsScript(f.repo);
  runPass(f.env);
  const { applyAppAlerts } = await import(path.join(ROOT, "scripts", "rick-app-alerts.mjs"));
  mkdirSync(path.join(f.hermes, "rick-app-alerts"), { recursive: true });
  writeFileSync(path.join(f.hermes, "rick-app-alerts", "inbox.json"), JSON.stringify(applyAppAlerts({ alerts: inboxRows(f.hermes) }, [{ kind: "stopped", key: "login", title: "Rick has stopped", message: "Claude login expired." }])));
  git(f.repo, "checkout", "--", "a.txt");
  runPass(f.env);
  const rows = inboxRows(f.hermes);
  assert.ok(!rows.some((r) => r.id === "stopped:doctor-code"));
  assert.ok(rows.some((r) => r.id === "stopped:login"), "the other stop stands");
  assert.ok(!rows.some((r) => r.kind === "working"), "no false recovery");
});
