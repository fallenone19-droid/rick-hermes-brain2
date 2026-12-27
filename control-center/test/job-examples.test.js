/**
 * lib/job-examples.js: "Put in the example folder" copies a checked job into the library's examples with a note; secrets,
 * node_modules and very large files stay out; a second job with the same name gets its own folder; a missing folder is a
 * plain refusal. Also deleteReceipt (job-receipts.js) removes only this assistant's own receipt.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { EXAMPLE_FILE_CAP, exampleSlug, libraryDir, saveJobExample } from "../lib/job-examples.js";
import { deleteReceipt, listReceipts, upsertReceipt } from "../lib/job-receipts.js";

const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));

test("a correct job is copied into examples/<slug>/ with a note, and listed for both assistants", () => {
  const lib = tmp("lib-"); const shared = tmp("shared-"); const repo = tmp("job-repo-");
  fs.writeFileSync(path.join(repo, "index.html"), "<h1>Bluegrass Plumbing</h1>");
  fs.mkdirSync(path.join(repo, "css")); fs.writeFileSync(path.join(repo, "css", "site.css"), "h1{}");
  fs.writeFileSync(path.join(repo, ".env"), "SECRET=1");
  fs.mkdirSync(path.join(repo, "node_modules", "x"), { recursive: true }); fs.writeFileSync(path.join(repo, "node_modules", "x", "i.js"), "x");
  fs.writeFileSync(path.join(repo, "big.mp4"), Buffer.alloc(EXAMPLE_FILE_CAP + 1));
  const receipt = { jobId: "job_1", name: "One-page website for a plumbing business", repoPath: repo, grade: "B", round: 2, line: "3 files" };
  const r = saveJobExample({ receipt, note: "real photos\n- phone layout fits", who: "Morty" }, { dir: lib, now: new Date("2026-12-27T15:00:00Z"), lessonsOpts: { dir: shared, owner: "morty", vaultDir: null } });
  assert.equal(r.ok, true, r.reason);
  assert.equal(r.slug, "one-page-website-for-a-plumbing-business");
  assert.deepEqual(fs.readdirSync(r.folder).sort(), ["css", "index.html"]);
  assert.deepEqual(r.leftOut, ["big.mp4"]); assert.equal(r.files, 2);
  const md = fs.readFileSync(r.note, "utf8");
  assert.match(md, /^# Example: One-page website for a plumbing business \(Morty, Inspector grade B; Michael checked it and marked it correct on 2026-12-27\)/);
  assert.match(md, /Files to look at: examples\/one-page-website-for-a-plumbing-business\/ \(css\/site.css, index.html; 1 large file left out: big.mp4\)/);
  assert.match(md, /NOT as a template/); assert.match(md, /What is good:\n- real photos\n- phone layout fits\n/); assert.match(md, /What is weak/);
  const listed = JSON.parse(fs.readFileSync(path.join(shared, "examples.jsonl"), "utf8").trim());
  assert.deepEqual({ name: listed.name, grade: listed.grade, owner: listed.owner, files: listed.files }, { name: receipt.name, grade: "B", owner: "morty", files: ["css/site.css", "index.html"] });
  // the same name again gets its own folder and note
  const again = saveJobExample({ receipt, who: "Morty" }, { dir: lib, lessonsOpts: { dir: shared, owner: "morty", vaultDir: null } });
  assert.equal(again.slug, "one-page-website-for-a-plumbing-business-2");
  assert.ok(fs.existsSync(path.join(lib, "examples", "one-page-website-for-a-plumbing-business-2.md")));
  assert.match(fs.readFileSync(again.note, "utf8"), /- Michael marked it correct; add what stood out here\./);
});

test("refusals are plain sentences: no folder, nothing to copy, no name", () => {
  const lib = tmp("lib-");
  assert.match(saveJobExample({ receipt: { name: "Gone", repoPath: "/no/such/folder" } }, { dir: lib }).reason, /folder is missing/);
  const empty = tmp("empty-"); fs.writeFileSync(path.join(empty, ".env"), "x");
  assert.match(saveJobExample({ receipt: { name: "Empty", repoPath: empty } }, { dir: lib }).reason, /no files to copy/);
  assert.match(saveJobExample({ receipt: { name: "", repoPath: empty } }, { dir: lib }).reason, /no name/);
  assert.ok(!fs.existsSync(path.join(lib, "examples")) || fs.readdirSync(path.join(lib, "examples")).length === 0);
  assert.equal(exampleSlug("  Tip Calc! v2 "), "tip-calc-v2"); assert.equal(exampleSlug("###"), "example");
  assert.equal(libraryDir({ MORTY_LIBRARY_DIR: "/x/lib" }), path.resolve("/x/lib")); assert.equal(libraryDir({ LIBRARY_DIR: "/y" }), path.resolve("/y"));
});

test("deleteReceipt removes only this assistant's own receipt and rewrites the board", () => {
  const shared = tmp("shared-");
  upsertReceipt({ jobId: "j1", name: "Tip calc" }, { dir: shared, owner: "rick", status: "completed", vaultDir: null });
  upsertReceipt({ jobId: "j1", name: "Tip calc" }, { dir: shared, owner: "morty", status: "passed", vaultDir: null });
  assert.equal(deleteReceipt("j1", { dir: shared, owner: "rick" }), true);
  assert.equal(deleteReceipt("j1", { dir: shared, owner: "rick" }), false, "already gone");
  assert.deepEqual(listReceipts({ dir: shared }).map((r) => r.owner), ["morty"]);
  assert.doesNotMatch(fs.readFileSync(path.join(shared, "RECEIPTS.md"), "utf8"), /\| Rick \|/);
});
