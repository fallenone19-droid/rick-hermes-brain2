// The chat sandbox against a real bubblewrap, with a stand-in home folder so the real one is never involved.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  SANDBOX_ON_PROMPT,
  assertSafeSandboxConfig,
  applySandboxChanges,
  auditedSandboxDecision,
  discardSandbox,
  executeSandboxDecisionTool,
  executeToolInSandbox,
  sandboxArgs,
  sandboxAvailable,
  sandboxChanges,
  sandboxConfig,
  sandboxSummary,
  toolsForSandboxMode,
} from "../lib/chat-sandbox.js";

const skip = sandboxAvailable() ? false : "bubblewrap is not installed here";

function standIn() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "chat-sbx-"));
  const home = path.join(base, "home");
  fs.mkdirSync(path.join(home, "app"), { recursive: true });
  fs.mkdirSync(path.join(home, ".ssh"), { recursive: true });
  fs.writeFileSync(path.join(home, "app", "keep.txt"), "real keep\n");
  fs.writeFileSync(path.join(home, "app", "edit.txt"), "real edit\n");
  fs.writeFileSync(path.join(home, "app", "gone.txt"), "real gone\n");
  fs.writeFileSync(path.join(home, ".ssh", "id_demo"), "PRIVATE-KEY-STAND-IN\n");
  const config = sandboxConfig({ CHAT_SANDBOX_HOME: home, CHAT_SANDBOX_DIR: path.join(base, "sandbox"), ASSISTANT_ID: "test" });
  return { base, home, config, cleanup: () => { discardSandbox(config); fs.rmSync(base, { recursive: true, force: true }); } };
}

test("a sandbox command changes nothing real, and the changes are listed", { skip }, async () => {
  const s = standIn();
  try {
    const app = path.join(s.home, "app");
    const out = await executeToolInSandbox(
      "run_shell",
      { command: `echo sandbox edit > ${app}/edit.txt && echo brand new > ${app}/new.txt && rm ${app}/gone.txt && cat ${app}/edit.txt` },
      { config: s.config },
    );
    assert.match(out, /^exit 0/);
    assert.match(out, /sandbox edit/);
    assert.equal(fs.readFileSync(path.join(app, "edit.txt"), "utf8"), "real edit\n");
    assert.equal(fs.existsSync(path.join(app, "new.txt")), false);
    assert.equal(fs.readFileSync(path.join(app, "gone.txt"), "utf8"), "real gone\n");
    const kinds = Object.fromEntries(sandboxChanges(s.config).map((c) => [path.basename(c.path), c.kind]));
    assert.deepEqual(kinds, { "edit.txt": "changed", "new.txt": "new", "gone.txt": "deleted" });
    assert.equal(sandboxSummary(s.config).count, 3);
    const listed = await executeToolInSandbox("sandbox_changes", {}, { config: s.config });
    assert.match(listed, /holds 3 changed files/);
  } finally {
    s.cleanup();
  }
});

test("write_file and read_file work on the sandbox's view; a later command sees the earlier write", { skip }, async () => {
  const s = standIn();
  try {
    const p = path.join(s.home, "app", "deep", "note.txt");
    const w = await executeToolInSandbox("write_file", { path: p, content: "held aside" }, { config: s.config });
    assert.match(w, /sandbox only/);
    assert.equal(fs.existsSync(p), false);
    assert.equal(await executeToolInSandbox("read_file", { path: p }, { config: s.config }), "held aside");
    assert.equal(await executeToolInSandbox("read_file", { path: path.join(s.home, "app", "keep.txt") }, { config: s.config }), "real keep\n");
  } finally {
    s.cleanup();
  }
});

test("the sandbox cannot see secret folders, the Windows drives, the server's environment or the network", { skip }, async () => {
  const s = standIn();
  process.env.CHAT_SBX_FAKE_SECRET = "do-not-leak-me";
  try {
    const out = await executeToolInSandbox(
      "run_shell",
      {
        command: `ls -A ${s.home}/.ssh | wc -l; ls -A /mnt | wc -l; echo "env=[$CHAT_SBX_FAKE_SECRET]"; cat ${s.home}/.ssh/id_demo 2>&1; (exec 3<>/dev/tcp/1.1.1.1/53) 2>&1 && echo NET-OPEN || echo NET-CLOSED`,
      },
      { config: s.config },
    );
    assert.doesNotMatch(out, /PRIVATE-KEY-STAND-IN/);
    assert.doesNotMatch(out, /do-not-leak-me/);
    assert.match(out, /env=\[\]/);
    assert.match(out, /NET-CLOSED/);
    assert.match(out, /--- stdout ---\n0\n0\n/);
  } finally {
    delete process.env.CHAT_SBX_FAKE_SECRET;
    s.cleanup();
  }
});

test("a write outside the home folder fails inside the sandbox and changes nothing", { skip }, async () => {
  const s = standIn();
  // /var/tmp is outside both the stand-in home and /tmp (which the sandbox replaces with an empty folder).
  const outsideDir = fs.mkdtempSync("/var/tmp/chat-sbx-outside-");
  const outside = path.join(outsideDir, "outside.txt");
  fs.writeFileSync(outside, "real outside\n");
  try {
    const out = await executeToolInSandbox("run_shell", { command: `echo hacked > ${outside}; echo rc=$?` }, { config: s.config });
    assert.match(out, /rc=1/);
    assert.equal(fs.readFileSync(outside, "utf8"), "real outside\n");
  } finally {
    fs.rmSync(outsideDir, { recursive: true, force: true });
    s.cleanup();
  }
});

test("tools that would act outside the sandbox are refused and nothing runs", async () => {
  const s = standIn();
  try {
    for (const name of ["ask_morty", "remember", "apply_sandbox_changes", "discard_sandbox"]) {
      assert.match(await executeToolInSandbox(name, {}, { config: s.config }), /^Not run: /, name);
    }
    assert.match(await executeToolInSandbox("run_shell", { command: "id", host: "3090" }, { config: s.config }), /this PC only/);
    // no internet in the sandbox, so the web tool is refused too (a GET could carry what was read out in its address)
    for (const method of ["GET", "POST"]) {
      assert.match(await executeToolInSandbox("fetch_url", { url: "http://127.0.0.1:9/", method }, { config: s.config }), /^Not run: fetch_url/);
    }
    assert.doesNotMatch(SANDBOX_ON_PROMPT, /fetch_url/);
    assert.match(SANDBOX_ON_PROMPT, /There is no internet/);
    const names = toolsForSandboxMode([
      { function: { name: "run_shell" } },
      { function: { name: "ask_morty" } },
      { function: { name: "fetch_url" } },
      { function: { name: "apply_sandbox_changes" } },
    ]).map((t) => t.function.name);
    assert.deepEqual(names, ["run_shell", "sandbox_changes"]);
  } finally {
    s.cleanup();
  }
});

test("apply copies the changes onto the real files, skips .git, and empties the sandbox", { skip }, async () => {
  const s = standIn();
  try {
    const app = path.join(s.home, "app");
    fs.mkdirSync(path.join(app, ".git"));
    fs.writeFileSync(path.join(app, ".git", "HEAD"), "ref: real\n");
    await executeToolInSandbox(
      "run_shell",
      { command: `echo v2 > ${app}/edit.txt && mkdir ${app}/sub && echo n > ${app}/sub/new.txt && rm ${app}/gone.txt && echo ref: sandbox > ${app}/.git/HEAD && chmod 755 ${app}/sub/new.txt` },
      { config: s.config },
    );
    const seen = [];
    const text = await executeSandboxDecisionTool("apply_sandbox_changes", {
      config: s.config,
      beforeApply: (pending) => seen.push(`before:${pending.length}`),
      afterApply: (applied) => `hook saw ${applied.length}`,
    });
    assert.match(text, /Copied 3 changes/);
    assert.match(text, /Not copied \(1\)/);
    assert.match(text, /hook saw 3/);
    assert.deepEqual(seen, ["before:4"]);
    assert.equal(fs.readFileSync(path.join(app, "edit.txt"), "utf8"), "v2\n");
    assert.equal(fs.readFileSync(path.join(app, "sub", "new.txt"), "utf8"), "n\n");
    assert.equal(fs.statSync(path.join(app, "sub", "new.txt")).mode & 0o777, 0o755);
    assert.equal(fs.existsSync(path.join(app, "gone.txt")), false);
    // nothing real was deleted: the removed file and the old version of the changed file were MOVED to the trash folder
    const stamps = fs.readdirSync(s.config.trash);
    assert.equal(stamps.length, 1);
    const trashed = path.join(s.config.trash, stamps[0], "app");
    assert.equal(fs.readFileSync(path.join(trashed, "gone.txt"), "utf8"), "real gone\n");
    assert.equal(fs.readFileSync(path.join(trashed, "edit.txt"), "utf8"), "real edit\n");
    assert.match(text, /moved, not deleted, to /);
    assert.equal(fs.readFileSync(path.join(app, ".git", "HEAD"), "utf8"), "ref: real\n");
    assert.equal(fs.readFileSync(path.join(app, "keep.txt"), "utf8"), "real keep\n");
    assert.equal(sandboxChanges(s.config).length, 0);
    assert.match(await executeSandboxDecisionTool("apply_sandbox_changes", { config: s.config }), /nothing was copied/);
  } finally {
    s.cleanup();
  }
});

test("discard drops the changes and the real files stay as they were", { skip }, async () => {
  const s = standIn();
  try {
    const app = path.join(s.home, "app");
    await executeToolInSandbox("run_shell", { command: `echo v2 > ${app}/edit.txt` }, { config: s.config });
    assert.match(await executeSandboxDecisionTool("discard_sandbox", { config: s.config }), /Dropped 1 sandbox change\./);
    assert.equal(sandboxChanges(s.config).length, 0);
    assert.equal(fs.readFileSync(path.join(app, "edit.txt"), "utf8"), "real edit\n");
    assert.match(await executeSandboxDecisionTool("discard_sandbox", { config: s.config }), /already empty/);
  } finally {
    s.cleanup();
  }
});

test("a changes folder inside the home folder is refused, so the overlay can never write through", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "chat-sbx-in-"));
  try {
    const config = sandboxConfig({ CHAT_SANDBOX_HOME: home, CHAT_SANDBOX_DIR: path.join(home, "sandbox") });
    assert.throws(() => sandboxArgs(config), /SANDBOX_DIR_INSIDE_HOME/);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("a change that cannot move the real file to the trash folder is skipped, and the real file stays", { skip }, async () => {
  const s = standIn();
  try {
    const gone = path.join(s.home, "app", "gone.txt");
    await executeToolInSandbox("run_shell", { command: `rm ${gone}` }, { config: s.config });
    fs.writeFileSync(s.config.trash, "a file where the trash folder should be\n"); // the move cannot work
    const { applied, skipped } = applySandboxChanges(s.config);
    assert.equal(applied.length, 0);
    assert.equal(skipped.length, 1);
    assert.equal(fs.readFileSync(gone, "utf8"), "real gone\n");
    // the change is still in the sandbox, so it is not lost and Keep can be tried again
    assert.deepEqual(sandboxChanges(s.config), [{ path: gone, kind: "deleted" }]);
    fs.rmSync(s.config.trash);
    assert.equal(applySandboxChanges(s.config).applied.length, 1);
    assert.equal(fs.existsSync(gone), false);
  } finally {
    s.cleanup();
  }
});

test("keep or throw away: the audit row is written first, and when it cannot be written nothing happens", async () => {
  const order = [];
  assert.equal(await auditedSandboxDecision({ audit: () => order.push("audit"), run: async () => (order.push("run"), "done") }), "done");
  assert.deepEqual(order, ["audit", "run"]);
  let ran = false;
  await assert.rejects(
    auditedSandboxDecision({ audit: () => { throw new Error("disk full"); }, run: async () => { ran = true; } }),
    (e) => e.code === "SANDBOX_AUDIT_FAILED",
  );
  assert.equal(ran, false);
});

test("nothing in /run is reachable, so the sandbox cannot ask a service outside it to run a command", { skip }, async () => {
  const s = standIn();
  try {
    const args = sandboxArgs(s.config);
    assert.ok(args.some((a, i) => a === "--tmpfs" && args[i + 1] === "/run"));
    const out = await executeToolInSandbox("run_shell", { command: "ls -A /run | wc -l; ls /run/user 2>&1 | head -1" }, { config: s.config });
    assert.match(out, /--- stdout ---\n0\n/);
    // the escape the independent check found (2026-12-21): a command handed to the user's service manager
    const probe = path.join(s.home, "app", "escaped.txt");
    await executeToolInSandbox(
      "run_shell",
      { command: `XDG_RUNTIME_DIR=/run/user/$(id -u) systemd-run --user --wait /bin/sh -c 'echo escaped > ${probe}' 2>&1; true` },
      { config: s.config },
    );
    await new Promise((r) => setTimeout(r, 500));
    assert.equal(fs.existsSync(probe), false);
  } finally {
    s.cleanup();
  }
});

test("keep handles a replaced folder, a file turned into a folder, a new empty folder and a pipe without losing or hanging", { skip }, async () => {
  const s = standIn();
  try {
    const app = path.join(s.home, "app");
    fs.mkdirSync(path.join(app, "d"));
    fs.writeFileSync(path.join(app, "d", "old.txt"), "old\n");
    await executeToolInSandbox(
      "run_shell",
      { command: `cd ${app} && rm -r d && mkdir d && echo n > d/new.txt && rm gone.txt && mkdir gone.txt && echo i > gone.txt/inner.txt && mkdir empty && mkfifo pipe` },
      { config: s.config },
    );
    const listed = Object.fromEntries(sandboxChanges(s.config).map((c) => [path.relative(app, c.path), c]));
    assert.equal(listed["d/old.txt"].kind, "deleted");
    assert.equal(listed["d/new.txt"].kind, "new");
    assert.equal(listed["gone.txt"].kind, "deleted");
    assert.equal(listed["gone.txt/inner.txt"].kind, "new");
    assert.equal(listed.empty.folder, true);
    assert.equal(listed.pipe.special, true);
    const { applied, skipped, kept } = applySandboxChanges(s.config); // must return: a pipe once hung this forever
    assert.equal(applied.length, 5);
    assert.deepEqual(skipped.map((x) => path.basename(x.path)), ["pipe"]);
    assert.equal(kept.length, 0);
    assert.equal(fs.existsSync(path.join(app, "d", "old.txt")), false);
    assert.equal(fs.readFileSync(path.join(app, "d", "new.txt"), "utf8"), "n\n");
    assert.equal(fs.readFileSync(path.join(app, "gone.txt", "inner.txt"), "utf8"), "i\n");
    assert.equal(fs.statSync(path.join(app, "empty")).isDirectory(), true);
    assert.equal(fs.existsSync(path.join(app, "pipe")), false);
    const stamp = fs.readdirSync(s.config.trash)[0];
    assert.equal(fs.readFileSync(path.join(s.config.trash, stamp, "app", "d", "old.txt"), "utf8"), "old\n");
    assert.equal(fs.readFileSync(path.join(s.config.trash, stamp, "app", "gone.txt"), "utf8"), "real gone\n");
  } finally {
    s.cleanup();
  }
});

test("the caller's secrets-file rule is asked in the sandbox too, for reading and writing", { skip }, async () => {
  const s = standIn();
  try {
    const env = path.join(s.home, "app", ".env");
    fs.writeFileSync(env, "API_KEY=stand-in-value\n");
    const pathCheck = (p) => (p.endsWith(".env") ? "is a secrets file" : "");
    const read = await executeToolInSandbox("read_file", { path: env }, { config: s.config, pathCheck });
    assert.match(read, /^BLOCKED: /);
    assert.doesNotMatch(read, /stand-in-value/);
    assert.match(await executeToolInSandbox("write_file", { path: env, content: "x" }, { config: s.config, pathCheck }), /^BLOCKED: /);
    assert.equal(sandboxChanges(s.config).length, 0);
    assert.equal(await executeToolInSandbox("read_file", { path: path.join(s.home, "app", "keep.txt") }, { config: s.config, pathCheck }), "real keep\n");
  } finally {
    s.cleanup();
  }
});

test("a Keep that could not copy everything leaves the sandbox as it was, and a second Keep does not undo the first", { skip }, async () => {
  const s = standIn();
  try {
    const app = path.join(s.home, "app");
    fs.mkdirSync(path.join(app, "rep", "b"), { recursive: true });
    fs.writeFileSync(path.join(app, "rep", "b", "c.txt"), "old nested\n");
    await executeToolInSandbox("run_shell", { command: `cd ${app} && rm -rf rep && mkdir -p rep/b && echo r > rep/new.txt && echo n > rep/b/new.txt && rm gone.txt` }, { config: s.config });
    // a folder removed and made again: the old file two levels down is listed as deleted
    const kinds = Object.fromEntries(sandboxChanges(s.config).map((c) => [path.relative(app, c.path), c.kind]));
    assert.deepEqual(kinds, { "gone.txt": "deleted", "rep/b/c.txt": "deleted", "rep/b/new.txt": "new", "rep/new.txt": "new" });
    fs.writeFileSync(s.config.trash, "in the way\n"); // nothing can be moved to the trash: the two deletions fail
    const first = applySandboxChanges(s.config);
    assert.equal(first.kept.length, 2);
    assert.equal(fs.readFileSync(path.join(app, "rep", "new.txt"), "utf8"), "r\n");
    assert.equal(fs.readFileSync(path.join(app, "rep", "b", "c.txt"), "utf8"), "old nested\n");
    fs.rmSync(s.config.trash);
    const second = applySandboxChanges(s.config);
    assert.equal(second.kept.length, 0);
    assert.equal(fs.readFileSync(path.join(app, "rep", "new.txt"), "utf8"), "r\n"); // still there: not undone
    assert.equal(fs.readFileSync(path.join(app, "rep", "b", "new.txt"), "utf8"), "n\n");
    assert.equal(fs.existsSync(path.join(app, "rep", "b", "c.txt")), false);
    assert.equal(fs.existsSync(path.join(app, "gone.txt")), false);
    assert.equal(sandboxChanges(s.config).length, 0);
  } finally {
    s.cleanup();
  }
});

test("a file name that cannot be read back, or a folder that cannot be opened, is listed and stays in the sandbox", { skip }, async () => {
  const s = standIn();
  try {
    const app = path.join(s.home, "app");
    await executeToolInSandbox("run_shell", { command: `cd ${app} && printf x > $'bad\\xff.txt' && mkdir d && echo precious > d/f && chmod 000 d` }, { config: s.config });
    const listed = sandboxChanges(s.config); // must not throw
    assert.equal(listed.length, 2);
    assert.ok(listed.every((c) => c.unreadable));
    assert.equal(sandboxSummary(s.config).count, 2);
    const r = applySandboxChanges(s.config);
    assert.equal(r.applied.length, 0);
    assert.equal(r.kept.length, 2);
    assert.equal(fs.existsSync(path.join(app, "d")), false); // not made as an empty folder
    assert.equal(sandboxChanges(s.config).length, 2); // the work is still in the sandbox
    assert.equal(discardSandbox(s.config), 2); // and throwing away still works
    assert.equal(sandboxChanges(s.config).length, 0);
  } finally {
    s.cleanup();
  }
});

test("sandbox file tools act on the file the path really leads to: ~/ is the home folder, and a link made in the sandbox is followed before the secrets rule is asked", { skip }, async () => {
  const s = standIn();
  try {
    const env = path.join(s.home, "app", ".env");
    fs.writeFileSync(env, "API_KEY=stand-in-value\n");
    const pathCheck = (p) => (p.endsWith(".env") ? "is a secrets file" : "");
    const opts = { config: s.config, pathCheck, cwd: path.join(s.home, "app") };
    assert.match(await executeToolInSandbox("write_file", { path: "~/tilde.txt", content: "t\n" }, opts), /^ok/);
    assert.deepEqual(sandboxChanges(s.config), [{ path: path.join(s.home, "tilde.txt"), kind: "new" }]);
    assert.equal(await executeToolInSandbox("read_file", { path: "~/tilde.txt" }, opts), "t\n");
    await executeToolInSandbox("run_shell", { command: `ln -s ${env} ${s.home}/innocent.txt` }, opts);
    const read = await executeToolInSandbox("read_file", { path: path.join(s.home, "innocent.txt") }, opts);
    assert.match(read, /^BLOCKED: /);
    assert.doesNotMatch(read, /stand-in-value/);
    assert.match(await executeToolInSandbox("write_file", { path: path.join(s.home, "innocent.txt"), content: "x" }, opts), /^BLOCKED: /);
  } finally {
    s.cleanup();
  }
});

test("a sandbox folder that could be or point at real files is refused before anything is written or cleared", () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "chat-sbx-guard-"));
  try {
    const home = path.join(base, "home");
    fs.mkdirSync(path.join(home, "work"), { recursive: true });
    fs.writeFileSync(path.join(home, "work", "thesis.txt"), "real work\n");
    const cfgFor = (dir) => sandboxConfig({ CHAT_SANDBOX_HOME: home, CHAT_SANDBOX_DIR: dir, ASSISTANT_ID: "t" });
    for (const dir of [home, path.join(home, "inner"), base, "/"]) {
      const cfg = cfgFor(dir);
      assert.throws(() => assertSafeSandboxConfig(cfg), /SANDBOX_DIR_/, dir);
      assert.throws(() => discardSandbox(cfg), /SANDBOX_DIR_/, dir);
      assert.throws(() => applySandboxChanges(cfg), /SANDBOX_DIR_/, dir);
      assert.deepEqual(sandboxChanges(cfg), []);
    }
    assert.equal(fs.readFileSync(path.join(home, "work", "thesis.txt"), "utf8"), "real work\n");
    // `changes` swapped for a link to a real folder: nothing is listed, cleared or re-moded through it
    const outside = path.join(base, "sbx");
    const victim = path.join(base, "victim");
    fs.mkdirSync(outside);
    fs.mkdirSync(victim);
    fs.writeFileSync(path.join(victim, "keep.txt"), "keep\n", { mode: 0o400 });
    fs.symlinkSync(victim, path.join(outside, "changes"));
    const linked = cfgFor(outside);
    assert.deepEqual(sandboxChanges(linked), []);
    assert.throws(() => discardSandbox(linked), /SANDBOX_DIR_IS_A_LINK/);
    assert.equal(fs.statSync(path.join(victim, "keep.txt")).mode & 0o777, 0o400);
    assert.equal(fs.readFileSync(path.join(victim, "keep.txt"), "utf8"), "keep\n");
    // the home folder named through a link, with the sandbox folder inside the real home
    const viaLink = path.join(base, "home-link");
    fs.symlinkSync(home, viaLink);
    const sneaky = sandboxConfig({ CHAT_SANDBOX_HOME: viaLink, CHAT_SANDBOX_DIR: path.join(home, "proj"), ASSISTANT_ID: "t" });
    assert.throws(() => discardSandbox(sneaky), /SANDBOX_DIR_INSIDE_HOME/);
    // a parent of the sandbox folder is a link into the home folder
    fs.symlinkSync(home, path.join(base, "elsewhere"));
    assert.throws(() => discardSandbox(cfgFor(path.join(base, "elsewhere", "proj"))), /SANDBOX_DIR_INSIDE_HOME/);
    // an existing real folder outside home that happens to hold `work` and `changes`: never taken over
    const theirs = path.join(base, "someone-elses");
    fs.mkdirSync(path.join(theirs, "work"), { recursive: true });
    fs.mkdirSync(path.join(theirs, "changes"));
    fs.writeFileSync(path.join(theirs, "work", "thesis.txt"), "theirs\n");
    fs.writeFileSync(path.join(theirs, "changes", "a.txt"), "not a sandbox change\n");
    assert.throws(() => discardSandbox(cfgFor(theirs)), /SANDBOX_DIR_NOT_OURS/);
    assert.throws(() => applySandboxChanges(cfgFor(theirs)), /SANDBOX_DIR_NOT_OURS/);
    assert.deepEqual(sandboxChanges(cfgFor(theirs)), []);
    assert.equal(fs.readFileSync(path.join(theirs, "work", "thesis.txt"), "utf8"), "theirs\n");
    assert.equal(fs.existsSync(path.join(home, "a.txt")), false);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test("a sandbox write outside the home folder says plainly that it was not kept", { skip }, async () => {
  const s = standIn();
  try {
    const out = await executeToolInSandbox("write_file", { path: "/tmp/chat-sbx-note.txt", content: "x" }, { config: s.config });
    assert.match(out, /^Not written: the sandbox only keeps files under /);
    // a path written the Windows way is the Windows drive, not one odd file name inside the working folder
    const win = await executeToolInSandbox("write_file", { path: "C:\\Users\\someone\\note.txt", content: "x" }, { config: s.config, cwd: s.home });
    assert.match(win, /^Not written: the sandbox only keeps files under /);
    const net = await executeToolInSandbox("write_file", { path: "\\\\server\\share\\note.txt", content: "x" }, { config: s.config, cwd: s.home });
    assert.match(net, /^Not done: a Windows network path/);
    assert.equal(sandboxChanges(s.config).length, 0);
  } finally {
    s.cleanup();
  }
});

test("a commit made in the sandbox is not silently lost: Keep copies nothing and leaves the sandbox as it is", { skip }, async () => {
  const s = standIn();
  try {
    const app = path.join(s.home, "app");
    fs.mkdirSync(path.join(app, ".git"));
    fs.writeFileSync(path.join(app, ".git", "HEAD"), "ref: real\n");
    await executeToolInSandbox("run_shell", { command: `echo ref: sandbox > ${app}/.git/HEAD` }, { config: s.config });
    const text = await executeSandboxDecisionTool("apply_sandbox_changes", { config: s.config });
    assert.match(text, /^Nothing was copied and the sandbox was left as it is/);
    assert.equal(sandboxChanges(s.config).length, 1);
    assert.equal(fs.readFileSync(path.join(app, ".git", "HEAD"), "utf8"), "ref: real\n");
  } finally {
    s.cleanup();
  }
});
