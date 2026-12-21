// Tests for lib/rick-security-tools.js: the catastrophic-action blocks and the
// commit-after-every-live-chat-edit behavior added 2026-12-20 ("treat Rick like
// Morty, two hard limits" — spend/publish/deploy stays blocked by task-command.js;
// this covers the second limit, enforced at the tool-call level).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { executeRickSecurityTool, rickToolsFor, sandboxDecisionFromMessage } from "../lib/rick-security-tools.js";

function mkTmpRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-sectools-test-"));
  execFileSync("git", ["init", "-q"], { cwd: dir });
  fs.writeFileSync(path.join(dir, "a.txt"), "hello\n");
  execFileSync("git", ["add", "-A"], { cwd: dir });
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "init"], { cwd: dir });
  return dir;
}

test("write_file auto-commits inside a git repo, including from a detached HEAD", async () => {
  const dir = mkTmpRepo();
  execFileSync("git", ["checkout", "-q", "--detach", "HEAD"], { cwd: dir });
  const file = path.join(dir, "a.txt");
  const out = await executeRickSecurityTool("write_file", { path: file, content: "edited\n" });
  assert.match(out, /^ok \(committed\)/);
  const log = execFileSync("git", ["log", "--oneline", "-1"], { cwd: dir }).toString();
  assert.match(log, /Rick live-chat edit/);
  const branch = execFileSync("git", ["symbolic-ref", "-q", "--short", "HEAD"], { cwd: dir }).toString().trim();
  assert.equal(branch, "rick-live-chat-edits");
  fs.rmSync(dir, { recursive: true, force: true });
});

test("write_file outside any git repo does not error and says so", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-sectools-norepo-"));
  const file = path.join(dir, "a.txt");
  const out = await executeRickSecurityTool("write_file", { path: file, content: "x\n" });
  assert.match(out, /not inside a git repo/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("write_file refuses hermes.env / .env paths", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-sectools-env-"));
  const out = await executeRickSecurityTool("write_file", { path: path.join(dir, "hermes.env"), content: "X=1\n" });
  assert.match(out, /^BLOCKED:/);
  assert.ok(!fs.existsSync(path.join(dir, "hermes.env")));
  fs.rmSync(dir, { recursive: true, force: true });
});

test("run_shell refuses to rm -rf a repo or .git directory", async () => {
  const out = await executeRickSecurityTool("run_shell", { command: "rm -rf /home/omni/wt-security/.git" });
  assert.match(out, /^BLOCKED:.*deletes a repo or \.git directory/);
});

test("run_shell refuses a force-push over main/master", async () => {
  const out = await executeRickSecurityTool("run_shell", { command: "git push --force origin main" });
  assert.match(out, /^BLOCKED:.*force-pushes over main\/master/);
});

test("run_shell refuses git reset --hard", async () => {
  const out = await executeRickSecurityTool("run_shell", { command: "git reset --hard HEAD~1" });
  assert.match(out, /^BLOCKED:.*reset --hard/);
});

test("run_shell still allows an ordinary rm -rf of a scratch directory", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-sectools-scratch-"));
  const out = await executeRickSecurityTool("run_shell", { command: `rm -rf ${dir}/sub && mkdir ${dir}/sub` });
  assert.doesNotMatch(out, /^BLOCKED:/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("ask_morty reports a clear error when Morty's token file is missing", async () => {
  const prevFile = process.env.MORTY_INTERNAL_TOKEN_FILE;
  process.env.MORTY_INTERNAL_TOKEN_FILE = "/tmp/rick-sectools-test-no-such-token-file";
  const mod = await import(`../lib/rick-security-tools.js?cachebust=${Date.now()}`);
  const out = await mod.executeRickSecurityTool("ask_morty", { message: "hi" });
  assert.match(out, /error: can't reach Morty/);
  if (prevFile === undefined) delete process.env.MORTY_INTERNAL_TOKEN_FILE;
  else process.env.MORTY_INTERNAL_TOKEN_FILE = prevFile;
});

test("ask_morty requires a non-empty message", async () => {
  const out = await executeRickSecurityTool("ask_morty", { message: "" });
  assert.match(out, /^error: message is required/);
});

test("read_file refuses a secrets file by name, and nothing from it is returned", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-sectools-secret-"));
  try {
    for (const name of ["hermes.env", ".env", ".env.local"]) {
      const p = path.join(dir, name);
      fs.writeFileSync(p, "API_KEY=supersecret\n");
      const out = await executeRickSecurityTool("read_file", { path: p });
      assert.match(out, /^BLOCKED: .* is a secrets file/);
      assert.doesNotMatch(out, /supersecret/);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the refused-command list is a seat belt, not a wall: another spelling runs, and the repo comes back from the spare copy made first", async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "rick-sectools-backup-"));
  const repo = path.join(base, "demo-repo");
  fs.mkdirSync(repo);
  const git = (cwd, ...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd, encoding: "utf8" }).trim();
  git(repo, "init", "-q", "-b", "main");
  fs.writeFileSync(path.join(repo, "a.txt"), "committed work\n");
  git(repo, "add", "-A");
  git(repo, "commit", "-q", "-m", "work worth keeping");
  process.env.RICK_BACKUP_REPOS = repo;
  process.env.RICK_REPO_BACKUP_DIR = path.join(base, "backups");
  try {
    // the plain spelling is refused and nothing is deleted
    assert.match(await executeRickSecurityTool("run_shell", { command: `rm -rf ${repo}/.git` }), /^BLOCKED: /);
    assert.equal(fs.existsSync(path.join(repo, ".git")), true);
    // the Inspector's own probe (2026-12-20): this spelling is not recognised, so it runs
    const out = await executeRickSecurityTool("run_shell", { command: `find ${repo} -name .git -exec rm -r -f {} +` });
    assert.match(out, /^exit 0/);
    assert.equal(fs.existsSync(path.join(repo, ".git")), false);
    // recovery: the spare copy was refreshed before the command ran
    const restored = path.join(base, "restored");
    git(base, "clone", "-q", path.join(base, "backups", "demo-repo.git"), restored);
    assert.equal(git(restored, "log", "--format=%s", "-1", "origin/main"), "work worth keeping");
    assert.equal(fs.readFileSync(path.join(restored, "a.txt"), "utf8"), "committed work\n");
  } finally {
    delete process.env.RICK_BACKUP_REPOS;
    delete process.env.RICK_REPO_BACKUP_DIR;
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test("a secrets file is refused under every spelling: a link to it, a ../ path, a ~/ path, and any file in a secrets folder", async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "rick-sectools-secret-"));
  const home = path.join(base, "home");
  fs.mkdirSync(path.join(home, "cfg"), { recursive: true });
  fs.mkdirSync(path.join(home, "work", "deep"), { recursive: true });
  fs.mkdirSync(path.join(home, ".ssh"));
  const SECRET = "STAND-IN-SECRET-VALUE-0000";
  fs.writeFileSync(path.join(home, "cfg", "hermes.env"), `OLLAMA_API_KEY=${SECRET}\n`);
  fs.writeFileSync(path.join(home, ".ssh", "config"), `Host x ${SECRET}\n`);
  fs.symlinkSync(path.join(home, "cfg", "hermes.env"), path.join(home, "work", "notes.txt"));
  fs.symlinkSync(path.join(home, ".ssh"), path.join(home, "work", "folder-link"));
  const oldHome = process.env.HOME;
  process.env.HOME = home;
  try {
    const spellings = [
      path.join(home, "work", "notes.txt"), // a link with a harmless name
      `${home}/work/deep/../../cfg/hermes.env`, // a ../ path
      "~/cfg/hermes.env", // a ~/ path
      path.join(home, ".ssh", "config"), // a harmless name inside a secrets folder
      path.join(home, "work", "folder-link", "config"), // the same folder through a link
    ];
    for (const p of spellings) {
      const read = await executeRickSecurityTool("read_file", { path: p });
      assert.match(read, /^BLOCKED: /, `read ${p}`);
      assert.doesNotMatch(read, new RegExp(SECRET), `read ${p}`);
      assert.match(await executeRickSecurityTool("write_file", { path: p, content: "overwritten" }), /^BLOCKED: /, `write ${p}`);
    }
    // the Sandbox button does not open a way round: what is read there still goes to the model provider
    for (const p of spellings.slice(0, 3)) {
      const read = await executeRickSecurityTool("read_file", { path: p }, { sandbox: true });
      assert.match(read, /^BLOCKED: /, `sandbox read ${p}`);
      assert.doesNotMatch(read, new RegExp(SECRET), `sandbox read ${p}`);
    }
    // nothing on disk changed
    assert.equal(fs.readFileSync(path.join(home, "cfg", "hermes.env"), "utf8"), `OLLAMA_API_KEY=${SECRET}\n`);
    assert.equal(fs.readFileSync(path.join(home, ".ssh", "config"), "utf8"), `Host x ${SECRET}\n`);
    // an ordinary file beside them still reads
    fs.writeFileSync(path.join(home, "work", "plain.txt"), "plain\n");
    assert.equal(await executeRickSecurityTool("read_file", { path: path.join(home, "work", "plain.txt") }), "plain\n");
  } finally {
    process.env.HOME = oldHome;
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test("only Michael's own message or his button can keep or throw away the sandbox's changes", async () => {
  // the message must BE the instruction (greetings and "please" aside)
  for (const t of [
    "I like it, make the change", "alright commit", "ok make the app", "I like it make the change", "I like make the change",
    "make the change please", "commit it", "keep it", "ok Rick, keep the changes.", "Keep changes", "yes go ahead and apply it", "looks good, keep it!", "keep", "keep everything", "save it",
  ]) assert.equal(sandboxDecisionFromMessage(t), "apply", t);
  for (const t of ["no, throw it away", "ok drop it", "throw it away", "nah, scrap it", "discard the sandbox", "I don\u2019t like it, throw it away", "throw it out", "nope, get rid of it please"]) {
    assert.equal(sandboxDecisionFromMessage(t), "discard", t);
  }
  // anything else decides nothing: a "not", a question, a maybe, a mention, a longer thought, or both at once
  for (const t of [
    "no commit", "commit no", "keep it no", "commit, no thanks", "no thanks, commit", "ok no commit", "keep it \u{1F44E}", "commit \u274C",
    "no discard the idea of keeping", "no keep it", "discard no", "drop it no",
    "what changed?", "keep it?", "commit?", "throw it away?", "don't keep it", "don\u2019t keep it", "do not apply it yet", "don't commit", "do not commit", "never commit",
    "do not under any circumstances keep it", "I didn't say keep it", "I like it, but don't apply it yet",
    "keep it simple", "keep that in mind for later", "make the app faster", "should I keep it?", "should I keep it",
    "please commit and push my branch", "drop it in the downloads folder", "don\u2019t throw it away",
    "scrap that, let's talk about the phone app instead", "keep it, don't throw it away", "never make the change without asking",
    "tell me about commit", "git commit", "did you commit", "can you commit", "you said commit, why", "maybe keep it",
    "I might keep it", "let me think before i keep it", "im unsure whether to commit", "if tests pass, keep it",
    "keep it, unless tests fail", "i hate it, commit", "should we discard", "why did you drop it", "he told me to drop it",
    "the word discard", "keep it or drop it, your call", "I like it, throw it away", "I like it keep it we need to fix ricks chat now",
  ]) {
    assert.equal(sandboxDecisionFromMessage(t), null, t);
  }
  const names = (text) => rickToolsFor(false, text).map((t) => t.function.name);
  assert.ok(!names("what changed?").includes("apply_sandbox_changes"));
  assert.ok(!names("what changed?").includes("discard_sandbox"));
  assert.ok(names("make the change").includes("apply_sandbox_changes"));
  assert.ok(!names("make the change").includes("discard_sandbox"));
  assert.ok(names("throw it away").includes("discard_sandbox"));
  for (const name of ["apply_sandbox_changes", "discard_sandbox"]) {
    assert.match(await executeRickSecurityTool(name, {}, { userText: "what changed?" }), /^Not run: Michael has not said/);
    assert.match(await executeRickSecurityTool(name, {}), /^Not run: Michael has not said/);
  }
  // saying keep does not allow throwing away, and the other way round
  assert.match(await executeRickSecurityTool("discard_sandbox", {}, { userText: "make the change" }), /^Not run: /);
  assert.match(await executeRickSecurityTool("apply_sandbox_changes", {}, { userText: "throw it away" }), /^Not run: /);
});

test("a relative path is checked and read as the same file, so it cannot name a secrets folder another way", async () => {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "rick-sectools-rel-")));
  const oldHome = process.env.HOME;
  const oldCwd = process.cwd();
  fs.mkdirSync(path.join(base, ".ssh"));
  fs.writeFileSync(path.join(base, ".ssh", "token.txt"), "STAND-IN-TOKEN\n");
  fs.writeFileSync(path.join(base, "plain.txt"), "plain\n");
  process.env.HOME = base;
  process.chdir(base);
  try {
    const out = await executeRickSecurityTool("read_file", { path: ".ssh/token.txt" });
    assert.match(out, /^BLOCKED: /);
    assert.doesNotMatch(out, /STAND-IN-TOKEN/);
    assert.match(await executeRickSecurityTool("write_file", { path: ".ssh/token.txt", content: "x" }), /^BLOCKED: /);
    assert.equal(fs.readFileSync(path.join(base, ".ssh", "token.txt"), "utf8"), "STAND-IN-TOKEN\n");
    assert.equal(await executeRickSecurityTool("read_file", { path: "plain.txt" }), "plain\n");
    assert.equal(await executeRickSecurityTool("read_file", { path: "~/plain.txt" }), "plain\n");
  } finally {
    process.chdir(oldCwd);
    process.env.HOME = oldHome;
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test("the commit after an edit holds that file only, not work someone else had already staged", async () => {
  const dir = mkTmpRepo();
  try {
    fs.writeFileSync(path.join(dir, "staged-by-michael.txt"), "not ready\n");
    execFileSync("git", ["add", "staged-by-michael.txt"], { cwd: dir });
    assert.match(await executeRickSecurityTool("write_file", { path: path.join(dir, "rick.txt"), content: "rick\n" }), /committed/);
    const inCommit = execFileSync("git", ["show", "--name-only", "--format=", "HEAD"], { cwd: dir, encoding: "utf8" }).trim();
    assert.equal(inCommit, "rick.txt");
    assert.match(execFileSync("git", ["status", "--short"], { cwd: dir, encoding: "utf8" }), /^A  staged-by-michael\.txt$/m);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("everything the sandbox hides is refused to read_file with the button off too, and so is a program's environment", async () => {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "rick-sectools-hidden-")));
  const oldHome = process.env.HOME;
  process.env.HOME = base;
  try {
    fs.mkdirSync(path.join(base, "morty-center"), { recursive: true });
    for (const name of [".netrc", ".git-credentials", ".npmrc", "morty-center/search.env"]) {
      fs.writeFileSync(path.join(base, name), "STAND-IN-CREDENTIAL\n");
      const out = await executeRickSecurityTool("read_file", { path: path.join(base, name) });
      assert.match(out, /^BLOCKED: /, name);
      assert.doesNotMatch(out, /STAND-IN-CREDENTIAL/, name);
    }
    for (const p of ["/proc/self/environ", `/proc/self/task/${process.pid}/environ`, "/proc/thread-self/environ"]) {
      assert.match(await executeRickSecurityTool("read_file", { path: p }), /^BLOCKED: /, p);
    }
  } finally {
    process.env.HOME = oldHome;
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test("write_file refuses content that still holds the blanked-secret placeholder", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-sectools-marker-"));
  try {
    const file = path.join(dir, "config.js");
    fs.writeFileSync(file, "const apiKey = real;\n");
    assert.match(await executeRickSecurityTool("write_file", { path: file, content: 'const apiKey = "[secret removed]";\n' }), /^BLOCKED: the content holds the placeholder/);
    assert.equal(fs.readFileSync(file, "utf8"), "const apiKey = real;\n");
    // the same in the sandbox: a kept sandbox change would carry the placeholder onto the real file
    assert.match(await executeRickSecurityTool("write_file", { path: file, content: "x [secret removed] y" }, { sandbox: true }), /^BLOCKED: the content holds the placeholder/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a path written the Windows way reaches the same file under the drives folder, through the real read and write tools", async () => {
  const { linuxPath, isNetworkPath } = await import("../lib/chat-sandbox.js");
  const drives = fs.mkdtempSync(path.join(os.tmpdir(), "rick-sectools-drives-"));
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "rick-sectools-cwd-"));
  const before = { root: process.env.CHAT_WINDOWS_DRIVES_ROOT, hermes: process.env.HERMES_HOME, cwd: process.cwd() };
  process.env.CHAT_WINDOWS_DRIVES_ROOT = drives;
  process.env.HERMES_HOME = "C:\\Users\\someone\\AppData\\Local\\hermes"; // written the Windows way, as on the real PC
  process.chdir(work);
  try {
    assert.equal(linuxPath("C:\\Users\\someone\\notes\\a.txt"), `${drives}/c/Users/someone/notes/a.txt`);
    assert.equal(linuxPath("D:/work/b.txt"), `${drives}/d/work/b.txt`);
    assert.equal(linuxPath("C:"), `${drives}/c`);
    for (const same of ["/home/someone/a.txt", "notes.txt", "~/a.txt", "c:relative.txt", ""]) assert.equal(linuxPath(same), same);

    fs.mkdirSync(path.join(drives, "c", "Users", "someone", "notes"), { recursive: true });
    const typed = "C:\\Users\\someone\\notes\\a.txt";
    const wrote = await executeRickSecurityTool("write_file", { path: typed, content: "from chat\n" });
    assert.doesNotMatch(wrote, /^(error|BLOCKED)/);
    assert.equal(fs.readFileSync(path.join(drives, "c", "Users", "someone", "notes", "a.txt"), "utf8"), "from chat\n");
    assert.deepEqual(fs.readdirSync(work), []); // no file whose NAME is the whole Windows path
    assert.equal(await executeRickSecurityTool("read_file", { path: typed }), "from chat\n");

    // the secrets rule sees the converted path: an ordinary file name inside the Hermes folder is refused only because of where it is
    const hermes = path.join(drives, "c", "Users", "someone", "AppData", "Local", "hermes");
    fs.mkdirSync(hermes, { recursive: true });
    fs.writeFileSync(path.join(hermes, "notes.txt"), "inside the secrets folder\n");
    const read = await executeRickSecurityTool("read_file", { path: "C:\\Users\\someone\\AppData\\Local\\hermes\\notes.txt" });
    assert.match(read, /^BLOCKED: /);
    assert.doesNotMatch(read, /inside the secrets folder/);
    const write = await executeRickSecurityTool("write_file", { path: "C:/Users/someone/AppData/Local/hermes/new.txt", content: "x" });
    assert.match(write, /^BLOCKED: /);
    assert.equal(fs.existsSync(path.join(hermes, "new.txt")), false);

    // a network path has no Linux form: refused by name, nothing written
    assert.equal(isNetworkPath("\\\\server\\share\\a.txt"), true);
    assert.match(await executeRickSecurityTool("write_file", { path: "\\\\server\\share\\a.txt", content: "x" }), /^Not done: a Windows network path/);
    assert.match(await executeRickSecurityTool("read_file", { path: "\\\\server\\share\\a.txt" }), /^Not done: a Windows network path/);
    assert.deepEqual(fs.readdirSync(work), []);
  } finally {
    process.chdir(before.cwd);
    if (before.root === undefined) delete process.env.CHAT_WINDOWS_DRIVES_ROOT;
    else process.env.CHAT_WINDOWS_DRIVES_ROOT = before.root;
    if (before.hermes === undefined) delete process.env.HERMES_HOME;
    else process.env.HERMES_HOME = before.hermes;
    fs.rmSync(drives, { recursive: true, force: true });
    fs.rmSync(work, { recursive: true, force: true });
  }
});
