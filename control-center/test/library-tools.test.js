/**
 * search_library (lib/library-tools.js): lists examples by their note, finds lines by how many words they hold, reads
 * .ts/.tsx and long files in parts, and never reads outside the library or writes anything.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { LIBRARY_TOOL, libraryEnabled, runLibraryTool } from "../lib/library-tools.js";
import { saveJobExample } from "../lib/job-examples.js";
import { RICK_SECURITY_TOOLS, executeRickSecurityTool } from "../lib/rick-security-tools.js";

const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));
function library() {
  const root = tmp("library-"), ex = path.join(root, "examples");
  fs.mkdirSync(path.join(ex, "chat-app", "app"), { recursive: true });
  fs.writeFileSync(path.join(ex, "chat-app.md"), "# Example: Chat App (Michael's)\nRead receipts are shown with ticks.\n");
  fs.writeFileSync(path.join(ex, "chat-app", "app", "[id].tsx"), "export default function Chat() {\n  // read receipts as ticks\n}\n");
  fs.writeFileSync(path.join(ex, "chat-app", "long.ts"), Array.from({ length: 900 }, (_, i) => `const line${i + 1} = "some text to fill";`).join("\n"));
  fs.writeFileSync(path.join(ex, "chat-app", "icon.png"), "x");
  return root;
}

test("list shows each example once with its headline and file count; with a name, its files", () => {
  const root = library();
  const out = runLibraryTool({ action: "list" }, { root });
  assert.match(out, /^- examples\/chat-app\.md: Chat App \(Michael's\) \[2 files in examples\/chat-app\/\]$/m);
  assert.doesNotMatch(out, /\.tsx/);
  const files = runLibraryTool({ action: "list", example: "chat-app" }, { root });
  assert.match(files, /examples\/chat-app\/app\/\[id\]\.tsx/); assert.doesNotMatch(files, /icon\.png/);
  assert.match(runLibraryTool({ action: "list", example: "nope" }, { root }), /No example called "nope"/);
});

test("search puts the line with the most words first and the note before the code", () => {
  const out = runLibraryTool({ action: "search", query: "read receipts ticks" }, { root: library() }).split("\n");
  assert.match(out[0], /^examples\/chat-app\.md:2:/); assert.match(out[1], /\[id\]\.tsx:2:/);
  assert.match(runLibraryTool({ action: "search", query: "zzzz" }, { root: library() }), /No matches/);
  assert.match(runLibraryTool({ action: "search" }, { root: library() }), /^error: query/);
});

test("read: a long file comes in parts that join up to the whole file", () => {
  const root = library(), p = "examples/chat-app/long.ts";
  let from = 1, all = "", rounds = 0;
  for (;;) {
    const out = runLibraryTool({ action: "read", path: p, from }, { root }); rounds += 1;
    assert.ok(out.length < 12_000);
    const more = /\n…\(lines \d+ to \d+ of 900; go on with from: (\d+)\)$/.exec(out);
    all += more ? out.slice(0, more.index + 1) : out;
    if (!more) break;
    from = Number(more[1]);
  }
  assert.ok(rounds > 1);
  assert.equal(all.trimEnd(), fs.readFileSync(path.join(root, p), "utf8"));
});

test("nothing outside the library can be read: .., absolute paths, links; pictures are refused; an empty library says so", () => {
  const root = library(), secret = path.join(tmp("outside-"), "secret.txt");
  fs.writeFileSync(secret, "TOP-SECRET");
  fs.symlinkSync(secret, path.join(root, "examples", "link.txt"));
  for (const p of [secret, `../${path.basename(path.dirname(secret))}/secret.txt`, "examples/link.txt", "", "examples"]) assert.match(runLibraryTool({ action: "read", path: p }, { root }), /^error: no such file/);
  assert.doesNotMatch(runLibraryTool({ action: "search", query: "TOP SECRET" }, { root }), /TOP-SECRET/);
  assert.match(runLibraryTool({ action: "read", path: "examples/chat-app/icon.png" }, { root }), /only text files/);
  assert.equal(runLibraryTool({ action: "list" }, { root: path.join(root, "none") }), "The library is empty.");
  assert.match(runLibraryTool({ action: "delete" }, { root }), /^error: action must be/);
});

test("Rick has the tool, and a job saved with the example button shows up in it", async () => {
  assert.ok(RICK_SECURITY_TOOLS.some((t) => t.function.name === LIBRARY_TOOL.function.name));
  assert.equal(libraryEnabled({}), true); assert.equal(libraryEnabled({ LIBRARY_TOOL: "0" }), false);
  const root = tmp("library-"), repo = tmp("repo-"), before = process.env.LIBRARY_DIR;
  fs.writeFileSync(path.join(repo, "index.html"), "<h1>Hi</h1>");
  assert.ok(saveJobExample({ receipt: { name: "Plumbing site", repoPath: repo } }, { dir: root, lessonsOpts: { dir: tmp("shared-"), owner: "rick", vaultDir: null } }).ok);
  process.env.LIBRARY_DIR = root;
  try { assert.match(String(await executeRickSecurityTool("search_library", { action: "list" }, {})), /examples\/plumbing-site\.md: Plumbing site/); }
  finally { if (before === undefined) delete process.env.LIBRARY_DIR; else process.env.LIBRARY_DIR = before; }
});
