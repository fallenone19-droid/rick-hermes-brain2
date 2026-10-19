import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";

const root = process.cwd();
const hasPowerShell = spawnSync("powershell.exe", ["-NoProfile", "-Command", "1"], { encoding: "utf8" }).status === 0;
const WIN_TMP = process.env.RICK_SMOKE_WIN_TMP || "/mnt/c/Users/falle/AppData/Local/Temp";

const made: string[] = [];
after(() => {
  for (const d of made) fs.rmSync(d, { recursive: true, force: true });
});

const sh = (cwd: string, cmd: string, args: string[]) => {
  const r = spawnSync(cmd, args, { cwd, encoding: "utf8", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" } });
  assert.equal(r.status, 0, `${cmd} ${args.join(" ")}: ${r.stderr}`);
  return r.stdout.trim();
};

const toWin = (p: string) => spawnSync("wslpath", ["-w", p], { encoding: "utf8" }).stdout.trim();

const PACK = (names: string[]) => `$hermesPollPack = @(\n${names.map((n) => `    "${n}"`).join(",\n")}\n  )\n`;

/**
 * A temp repo whose commit 2 adds dummy-new-tool.ps1 to BOTH lists (the instruction list and the installer's
 * poll pack). The "installed bootstrapper" only exports what commit 1 knew. One reconcile must stage the rest.
 */
function scenario(opts: { dummyInCommit: boolean }) {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "reconcile-repo-"));
  made.push(repo);
  sh(repo, "git", ["init", "-q", "-b", "main"]);
  fs.mkdirSync(path.join(repo, "scripts"), { recursive: true });
  fs.writeFileSync(path.join(repo, "scripts", "old-tool.ps1"), "# old\n");
  fs.writeFileSync(path.join(repo, "scripts", "RICK_INSTRUCTION_SCRIPTS.txt"), "# comment\nold-tool.ps1\n");
  fs.writeFileSync(path.join(repo, "scripts", "sync-hermes.ps1"), `# installer\n${PACK(["old-tool.ps1"])}`);
  sh(repo, "git", ["add", "-A"]);
  sh(repo, "git", ["commit", "-q", "-m", "one"]);
  // commit 2: the dummy joins both lists (and, optionally, the file itself)
  if (opts.dummyInCommit) fs.writeFileSync(path.join(repo, "scripts", "dummy-new-tool.ps1"), "# dummy\n");
  fs.writeFileSync(path.join(repo, "scripts", "RICK_INSTRUCTION_SCRIPTS.txt"), "# comment\nold-tool.ps1\ndummy-new-tool.ps1\n");
  fs.writeFileSync(path.join(repo, "scripts", "sync-hermes.ps1"), `# installer\n${PACK(["old-tool.ps1", "dummy-new-tool.ps1"])}`);
  sh(repo, "git", ["add", "-A"]);
  sh(repo, "git", ["commit", "-q", "-m", "two"]);
  const commit = sh(repo, "git", ["rev-parse", "HEAD"]);
  // what the OLD bootstrapper exports: its own built-in list, which does not know the dummy
  const staging = fs.mkdtempSync(path.join(WIN_TMP, "reconcile-staging-"));
  made.push(staging);
  const tar = path.join(os.tmpdir(), `reconcile-${path.basename(repo)}.tar`);
  made.push(tar);
  sh(repo, "git", ["archive", "--format=tar", `--output=${tar}`, commit, "scripts/old-tool.ps1", "scripts/RICK_INSTRUCTION_SCRIPTS.txt", "scripts/sync-hermes.ps1"]);
  sh(repo, "tar", ["-xf", tar, "-C", staging]);
  return { repo, commit, staging };
}

function reconcile(s: { repo: string; commit: string; staging: string }) {
  const r = spawnSync(
    "powershell.exe",
    ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", toWin(path.join(root, "scripts", "rick-canonical-sync.ps1")), "-ReconcileSelfTest", "-SelfTestRepo", s.repo, "-SelfTestCommit", s.commit, "-SelfTestStaging", toWin(s.staging)],
    { encoding: "utf8", timeout: 120_000 },
  );
  return { code: r.status, out: `${r.stdout}\n${r.stderr}` };
}

test("a script added to the target's install lists is staged in ONE sync, by an older bootstrapper (Windows PowerShell 5.1)", { skip: !hasPowerShell }, () => {
  const s = scenario({ dummyInCommit: true });
  assert.equal(fs.existsSync(path.join(s.staging, "scripts", "dummy-new-tool.ps1")), false, "the old export does not have it (the 551 situation)");
  const r = reconcile(s);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /RECONCILE_ADDED=scripts\/dummy-new-tool\.ps1/);
  assert.match(r.out, /RECONCILE_STAGING=ADDED 1/);
  assert.equal(fs.readFileSync(path.join(s.staging, "scripts", "dummy-new-tool.ps1"), "utf8"), "# dummy\n");
  assert.equal(fs.existsSync(path.join(s.staging, "RICK_EXPORT_RECONCILE.tar")), false);
  // nothing left over in the staging folder from the helper tar
  const again = reconcile(s);
  assert.match(again.out, /RECONCILE_STAGING=OK/);
  assert.doesNotMatch(again.out, /RECONCILE_ADDED/);
});

test("a name the target lists but does not contain is reported, not invented", { skip: !hasPowerShell }, () => {
  const s = scenario({ dummyInCommit: false });
  const r = reconcile(s);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /RECONCILE_NOT_IN_COMMIT=dummy-new-tool\.ps1/);
  assert.equal(fs.existsSync(path.join(s.staging, "scripts", "dummy-new-tool.ps1")), false);
});

test("the bootstrapper runs the reconcile after the export and before it hashes the staging folder", () => {
  const raw = fs.readFileSync(path.join(root, "scripts", "rick-canonical-sync.ps1"), "utf8");
  // L-013: only live code counts: PowerShell block comments and line comments are removed first, so a switched-off call fails this test
  const text = raw.replace(/<#[\s\S]*?#>/g, "").replace(/^[ \t]*#.*$/gm, "");
  const extract = text.indexOf('-xf", $wslTar, "-C", $wslStaging');
  const reconcileCall = text.search(/^\$reconciled = Invoke-RickReconcileStaging/m);
  const hashes = text.indexOf("$payloadHashes = @{}");
  assert.ok(extract > 0 && extract < reconcileCall && reconcileCall < hashes);
  // it must stay one self-contained file with only plain ASCII (PowerShell 5.1 reads it without a BOM)
  assert.ok(!/[^\x00-\x7f]/.test(text), "non-ASCII character in rick-canonical-sync.ps1");
});

test("the real repo: every script the instruction list and the installer's poll pack name is exportable from this commit", () => {
  const instr = fs.readFileSync(path.join(root, "scripts", "RICK_INSTRUCTION_SCRIPTS.txt"), "utf8").split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
  const sync = fs.readFileSync(path.join(root, "scripts", "sync-hermes.ps1"), "utf8");
  const pack = /\$hermesPollPack\s*=\s*@\(([\s\S]*?)\r?\n\s*\)/.exec(sync);
  assert.ok(pack, "could not find $hermesPollPack in sync-hermes.ps1");
  const names = new Set([...instr, ...[...pack![1]!.matchAll(/"([^"\r\n]+)"/g)].map((m) => m[1]!)]);
  for (const n of names) {
    assert.ok(fs.existsSync(path.join(root, "scripts", n)) || fs.existsSync(path.join(root, "control-center", "lib", n)), `${n} is named by the installer but is not in the repo`);
  }
});
