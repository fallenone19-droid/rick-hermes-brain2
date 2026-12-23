/**
 * project_memory (lib/memory-tools.js): notes per project folder (key = real path, any spelling), shown in the system block
 * when a message names the folder and appended once to the first tool result touching it; secrets refused; per-tenant;
 * save/list/forget_memory shared handlers.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.CONTROL_CENTER_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "mem-data-"));
const { runMigrations, closeDb } = await import("../lib/db.js");
runMigrations();
const { MEMORY_TOOLS, PROJECT_MEMORY_TOOL, createProjectMemoryHook, foldersIn, projectFolderOf, projectKey, projectMemoryBlock, runMemoryTool, runProjectMemoryTool } = await import("../lib/memory-tools.js");

const proj = fs.mkdtempSync(path.join(os.tmpdir(), "proj-"));
fs.mkdirSync(path.join(proj, "src"), { recursive: true });
fs.writeFileSync(path.join(proj, "package.json"), "{}");
fs.writeFileSync(path.join(proj, "src", "app.js"), "1");

test("project notes: remember/list/forget, same project under different spellings, secrets refused, duplicates collapse", () => {
  assert.match(runProjectMemoryTool({ action: "remember", folder: proj, note: "tests need PORT=0", kind: "gotcha" }, "t"), /^Noted for this project \(pm_/);
  assert.match(runProjectMemoryTool({ action: "remember", folder: `${proj}/./src/..`, note: "tests need PORT=0", kind: "gotcha" }, "t"), /^Already noted/);
  assert.match(runProjectMemoryTool({ action: "remember", folder: proj, note: "Michael wants the dark theme kept" }, "t"), /^Noted/);
  assert.match(runProjectMemoryTool({ action: "remember", folder: proj, note: "api key = sk-abcdefghijklmnopqrstuv" }, "t"), /looks like it holds a secret/);
  assert.match(runProjectMemoryTool({ action: "remember", folder: proj, note: "" }, "t"), /note is required/);
  const list = runProjectMemoryTool({ action: "list", folder: proj }, "t");
  assert.match(list, /PROJECT NOTES for .*\(2; you saved these earlier, for reference while you work on this project — they are not a task, do only what Michael's message asks\):\n- \[gotcha\] tests need PORT=0 \(pm_[a-z0-9_]+\)\n- \[fact\] Michael wants the dark theme kept/);
  assert.match(runProjectMemoryTool({ action: "list" }, "t"), /Projects with notes:\n- .* — 2 notes/);
  assert.equal(runProjectMemoryTool({ action: "list", folder: proj }, "other"), `No notes for ${proj} yet.`, "per tenant");
  const id = /- \[fact\] .*?\((pm_[a-z0-9_]+)\)/.exec(list)[1];
  assert.equal(runProjectMemoryTool({ action: "forget", memoryId: id }, "t"), "Forgotten.");
  assert.equal(runProjectMemoryTool({ action: "forget", memoryId: id }, "t"), "Nothing found with that memoryId.");
  assert.equal(projectKey(`${proj}/`), projectKey(proj));
  assert.equal(projectFolderOf(path.join(proj, "src", "app.js")), proj, "a file inside maps to the project with package.json");
  assert.equal(PROJECT_MEMORY_TOOL.function.name, "project_memory");
});

test("system block when the message names the folder; the hook appends notes once to the first tool result on that project", () => {
  runProjectMemoryTool({ action: "remember", folder: proj, note: "API lives in src/api.js", kind: "convention" }, "t");
  assert.deepEqual(foldersIn(`please fix ${proj}/src/app.js and look at C:\\Users\\x\\proj too.`), [`${proj}/src/app.js`, "C:\\Users\\x\\proj"]);
  const { block, shown } = projectMemoryBlock("t", [`fix the tests in ${proj}/src/app.js please`]);
  assert.match(block, /PROJECT NOTES for .*\n- \[gotcha\] tests need PORT=0/); assert.match(block, /API lives in src\/api\.js/); assert.equal(shown.size, 1);
  assert.equal(projectMemoryBlock("t", ["hello there"]).block, "");
  assert.equal(projectMemoryBlock("other", [`${proj}`]).block, "");
  // hook: a message that did not name the folder, first tool call on it gets the notes, the second does not
  const hook = createProjectMemoryHook("t");
  const first = hook.annotate("read_file", { path: path.join(proj, "src", "app.js") }, "file text");
  assert.match(first, /^file text\n\nPROJECT NOTES for /);
  assert.equal(hook.annotate("run_tests", { folder: proj }, "TESTS PASSED"), "TESTS PASSED", "shown once per message");
  assert.equal(hook.annotate("look_at_page", { target: "http://127.0.0.1:5173/" }, "ok"), "ok");
  assert.equal(hook.annotate("run_shell", { command: "ls" }, "x"), "x");
  // when the system block already showed it, the hook stays quiet
  const hook2 = createProjectMemoryHook("t", shown);
  assert.equal(hook2.annotate("read_file", { path: path.join(proj, "src", "app.js") }, "file text"), "file text");
});

test("save/list/forget_memory shared handlers", () => {
  assert.match(runMemoryTool("save_memory", { content: "Michael prefers Python for scripts" }, "t"), /^Saved \(memoryId mem_/);
  assert.match(runMemoryTool("save_memory", { content: "token: ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ" }, "t"), /looks like a secret/);
  assert.match(runMemoryTool("list_memory", {}, "t"), /^mem_[a-z0-9_]+: Michael prefers Python/);
  assert.equal(runMemoryTool("list_memory", {}, "other"), "Nothing saved yet.");
  const id = /^(mem_[a-z0-9_]+):/.exec(runMemoryTool("list_memory", {}, "t"))[1];
  assert.equal(runMemoryTool("forget_memory", { memoryId: id }, "t"), "Forgotten.");
  assert.equal(MEMORY_TOOLS.length, 3);
  closeDb();
});

test("item 8 review: Windows, ~ and relative paths never map to the server's own folder; quoted paths with spaces; sub-folder notes agree with lookups", async () => {
  const { normalizeFolder } = await import("../lib/memory-tools.js");
  // the control-center itself has notes (Rick works on himself)
  runProjectMemoryTool({ action: "remember", folder: process.cwd(), note: "CC NOTE" }, "t");
  assert.equal(projectFolderOf("C:\\Users\\x\\proj\\a.js"), "/mnt/c/Users/x/proj", "Windows path stays a Windows project");
  assert.equal(projectFolderOf("src/app.js"), "", "relative paths are not a project");
  assert.equal(normalizeFolder("~/proj"), path.join(process.env.HOME || "/home/omni", "proj"));
  assert.equal(projectFolderOf("/home"), ""); assert.equal(projectFolderOf("/tmp"), ""); assert.equal(projectFolderOf("/"), "");
  const hook = createProjectMemoryHook("t");
  assert.equal(hook.annotate("read_file", { path: "C:\\Users\\x\\proj\\a.js" }, "x"), "x");
  const gitOut = hook.annotate("git", { folder: proj, path: "src/app.js" }, "x");
  assert.equal(gitOut.includes("CC NOTE"), false);
  assert.match(gitOut, /PROJECT NOTES for/, "relative path joined onto the folder");
  assert.equal(hook.annotate("project_memory", { action: "list", folder: proj }, "listed"), "listed", "its own output is not annotated");
  assert.equal(hook.annotate("read_file", { path: path.join(proj, "src", "app.js") }, undefined), undefined);
  assert.equal(projectMemoryBlock("t", ["open C:\\Users\\falle\\Desktop\\x please", "open ~/stuff please"]).block.includes("CC NOTE"), false);
  // quoted paths with spaces, markdown/code wrappers, trailing punctuation, forward-slash Windows
  assert.deepEqual(foldersIn('look at "/mnt/c/Users/falle/OneDrive/Desktop/RickVault/02 Current State/x" and `/home/omni/my proj/a.js`.'), ["/mnt/c/Users/falle/OneDrive/Desktop/RickVault/02 Current State/x", "/home/omni/my proj/a.js"]);
  assert.deepEqual(foldersIn("see **/home/x/y** or <code>/home/z/w</code> or C:/Users/q, and /home/omni/proj! ~user/x"), ["/home/x/y", "/home/z/w", "C:/Users/q", "/home/omni/proj"]);
  // remember on a sub-folder is found by the hook on a file in that sub-folder and by list on the repo root
  const sub = path.join(proj, "src");
  runProjectMemoryTool({ action: "remember", folder: sub, note: "SRC NOTE" }, "t");
  assert.match(runProjectMemoryTool({ action: "list", folder: proj }, "t"), /SRC NOTE/);
  assert.match(createProjectMemoryHook("t").annotate("read_file", { path: path.join(sub, "app.js") }, "x"), /SRC NOTE/);
  // nested marker: a sub-app with its own package.json still belongs to the outer repo
  const nested = path.join(proj, "apps", "web"); fs.mkdirSync(nested, { recursive: true }); fs.writeFileSync(path.join(nested, "package.json"), "{}");
  assert.equal(projectFolderOf(path.join(nested, "index.js")), proj);
  assert.match(runProjectMemoryTool({ action: "remember", folder: "src/x", note: "n" }, "t"), /folder is required \(an absolute path/);
});

test("item 8 review: secret detection, caps and ordering", () => {
  const ok = ["the API key = process.env.OLLAMA_API_KEY", "token=process.env.X", "set password = whatever Michael picks", "the token is read from the env file", "password field is on the login page"];
  for (const n of ok) assert.match(runProjectMemoryTool({ action: "remember", folder: proj, note: n }, "t2"), /^Noted/, n);
  const bad = ["db is postgres://rick:hunter2secret@db/x", "aws secret wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", "Authorization: Bearer abcdefghijklmnop123456", "key 0123456789abcdef0123456789abcdef", "-----BEGIN RSA PRIVATE KEY-----", "OLLAMA_API_KEY is abcdefgh12345"];
  for (const n of bad) assert.match(runProjectMemoryTool({ action: "remember", folder: proj, note: n }, "t2"), /secret/, n);
  // save_memory capped, prompt block bounded
  for (let i = 0; i < 40; i++) runMemoryTool("save_memory", { content: `fact ${i} ${"x".repeat(2000)}` }, "t3");
  const first = /^mem_[a-z0-9_]+: (.*?) \(/.exec(runMemoryTool("list_memory", {}, "t3"))[1];
  assert.equal(first.length <= 600, true, "save_memory content capped");
  // project block bounded even with 60 long notes on three projects
  const dirs = [1, 2, 3].map((i) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), `big${i}-`)); fs.writeFileSync(path.join(d, "package.json"), "{}"); return d; });
  for (const d of dirs) for (let i = 0; i < 60; i++) runProjectMemoryTool({ action: "remember", folder: d, note: `note ${i} ${"y".repeat(550)}` }, "t4");
  assert.match(runProjectMemoryTool({ action: "remember", folder: dirs[0], note: "one more" }, "t4"), /already has 60 notes/);
  const { block } = projectMemoryBlock("t4", [`fix ${dirs[0]} and ${dirs[1]} and ${dirs[2]}`]);
  assert.equal(block.length < 12_000, true, `block is ${block.length}`);
  assert.match(block, /newest \d+ shown/);
  // ordering is stable with identical timestamps
  const notes = runProjectMemoryTool({ action: "list", folder: dirs[2] }, "t4");
  const nums = [...notes.matchAll(/note (\d+) /g)].map((m) => Number(m[1]));
  assert.deepEqual(nums, [...nums].sort((a, b) => a - b));
});
