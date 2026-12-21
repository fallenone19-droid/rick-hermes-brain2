// The chat sandbox against a real bubblewrap, with a stand-in home folder so the real one is never involved.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  SANDBOX_ON_PROMPT,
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
