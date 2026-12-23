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
