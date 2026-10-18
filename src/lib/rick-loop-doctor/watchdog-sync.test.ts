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

test("a feature-branch checkout with changes to tracked files is NOT moved: it is logged and the 'out-of-date code' alert (a stopped-class row, so it is pushed) is raised", () => {
  const f = fixture(2, { featureBranch: true, dirty: true });
  mkdirSync(path.join(f.repo, "scripts"), { recursive: true });
  writeFileSync(path.join(f.repo, "scripts", "rick-app-alerts.mjs"), readFileSync(path.join(process.cwd(), "scripts", "rick-app-alerts.mjs")));
  runPass(f.env);
  assert.equal(git(f.repo, "rev-parse", "--abbrev-ref", "HEAD"), "feature");
  assert.match(log(f.hermes), /on branch feature, not main, and could not be moved/);
  assert.match(log(f.hermes), /Doctor code is behind main: doctor copy 0 commits, repo checkout 2 commits/);
  const inbox = readFileSync(path.join(f.hermes, "rick-app-alerts", "inbox.json"), "utf8");
  assert.match(inbox, /alert:guard-doctor-human/);
  assert.match(inbox, /out-of-date code/);
});
