/**
 * The hand-rolled ZIP writer (no `zip` binary, no npm package on this box) and the job-repo walker that
 * feeds it. A real external unzip (Python's stdlib zipfile) checks the bytes are a genuinely valid archive,
 * not just internally self-consistent.
 */
import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createZip, collectZipEntries, ZIP_SKIP_DIRS } from "../lib/zip-writer.js";

function readWithPython(zipPath, pyExpr) {
  return execFileSync("python3", ["-I", "-c", pyExpr, zipPath], { encoding: "utf8" });
}

describe("createZip", () => {
  let dir;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-zip-"));
  });
  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("produces a real, externally-valid zip — every entry round-trips byte for byte, including an empty file", () => {
    const zip = createZip([
      { path: "hello.txt", data: Buffer.from("hello world") },
      { path: "sub/dir/second.txt", data: Buffer.from("second file content, repeated repeated repeated for deflate to matter") },
      { path: "sub/dir/empty.txt", data: Buffer.alloc(0) },
    ]);
    const zipPath = path.join(dir, "out.zip");
    fs.writeFileSync(zipPath, zip);

    const names = readWithPython(
      zipPath,
      "import sys, zipfile; z = zipfile.ZipFile(sys.argv[1]); print('\\n'.join(z.namelist()))",
    ).trim().split("\n");
    assert.deepEqual(names, ["hello.txt", "sub/dir/second.txt", "sub/dir/empty.txt"]);

    const testResult = readWithPython(
      zipPath,
      "import sys, zipfile; z = zipfile.ZipFile(sys.argv[1]); print(z.testzip())",
    ).trim();
    assert.equal(testResult, "None", "every entry's CRC-32 must check out");

    const helloContent = readWithPython(
      zipPath,
      "import sys, zipfile; z = zipfile.ZipFile(sys.argv[1]); sys.stdout.buffer.write(z.read('hello.txt'))",
    );
    assert.equal(helloContent, "hello world");
  });

  it("an empty entries list is still a valid (empty) zip", () => {
    const zip = createZip([]);
    const zipPath = path.join(dir, "empty.zip");
    fs.writeFileSync(zipPath, zip);
    const names = readWithPython(zipPath, "import sys, zipfile; z = zipfile.ZipFile(sys.argv[1]); print(len(z.namelist()))").trim();
    assert.equal(names, "0");
  });
});

describe("collectZipEntries (job repo walker)", () => {
  let dir;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-zip-walk-"));
  });
  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("walks real files recursively, with forward-slash relative paths", () => {
    fs.mkdirSync(path.join(dir, "src"), { recursive: true });
    fs.writeFileSync(path.join(dir, "README.md"), "# a job");
    fs.writeFileSync(path.join(dir, "src", "index.js"), "console.log(1)");
    const entries = collectZipEntries(dir).map((e) => e.path).sort();
    assert.deepEqual(entries, ["README.md", "src/index.js"]);
  });

  it("skips .git, node_modules, bin/obj and every other hidden directory — never ships them in the download", () => {
    for (const skip of [...ZIP_SKIP_DIRS, ".vs"]) {
      fs.mkdirSync(path.join(dir, skip), { recursive: true });
      fs.writeFileSync(path.join(dir, skip, "junk.txt"), "should never appear");
    }
    fs.writeFileSync(path.join(dir, "real.txt"), "the one file that matters");
    const entries = collectZipEntries(dir).map((e) => e.path);
    assert.deepEqual(entries, ["real.txt"]);
  });

  it("keeps ordinary dotfiles like .gitignore (only directories are skipped for being hidden)", () => {
    fs.writeFileSync(path.join(dir, ".gitignore"), "node_modules/");
    const entries = collectZipEntries(dir).map((e) => e.path);
    assert.deepEqual(entries, [".gitignore"]);
  });

  it("throws RICK_ZIP_TOO_BIG rather than silently truncating an oversized repo", () => {
    fs.writeFileSync(path.join(dir, "big.bin"), Buffer.alloc(2048, 7));
    assert.throws(() => collectZipEntries(dir, { maxBytes: 1024 }), (e) => e.code === "RICK_ZIP_TOO_BIG");
  });

  it("throws RICK_ZIP_TOO_MANY_FILES past the file-count cap", () => {
    for (let i = 0; i < 5; i++) fs.writeFileSync(path.join(dir, `f${i}.txt`), "x");
    assert.throws(() => collectZipEntries(dir, { maxFiles: 3 }), (e) => e.code === "RICK_ZIP_TOO_MANY_FILES");
  });

  it("a folder that does not exist yields no entries rather than throwing", () => {
    assert.deepEqual(collectZipEntries(path.join(dir, "nope")), []);
  });
});
