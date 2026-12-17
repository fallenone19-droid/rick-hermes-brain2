import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { assertContainedJobRepo, JobBuilderContainmentError } from "./containment";

function tmp(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test("accepts a real direct child of the jobs root", () => {
  const root = tmp("jb-root-");
  const job = path.join(root, "my-job");
  fs.mkdirSync(job);
  assert.equal(assertContainedJobRepo(job, root), fs.realpathSync(job));
});

test("refuses a path outside the jobs root entirely", () => {
  const root = tmp("jb-root-");
  const outside = tmp("jb-outside-");
  assert.throws(() => assertContainedJobRepo(outside, root), JobBuilderContainmentError);
});

test("refuses a path that is the root itself", () => {
  const root = tmp("jb-root-");
  assert.throws(() => assertContainedJobRepo(root, root), JobBuilderContainmentError);
});

test("refuses a symlink inside the root that escapes to outside it", () => {
  const root = tmp("jb-root-");
  const outside = tmp("jb-outside-");
  fs.mkdirSync(path.join(outside, "secret"), { recursive: true });
  const escapeLink = path.join(root, "escape");
  fs.symlinkSync(path.join(outside, "secret"), escapeLink, "dir");
  assert.throws(() => assertContainedJobRepo(escapeLink, root), JobBuilderContainmentError);
});

test("refuses a deeper path even when the top segment is a real job folder (no escape via a crafted sub-path)", () => {
  const root = tmp("jb-root-");
  const job = path.join(root, "my-job");
  fs.mkdirSync(path.join(job, "nested"), { recursive: true });
  assert.throws(() => assertContainedJobRepo(path.join(job, "nested"), root), JobBuilderContainmentError);
});

test("refuses the jobs root's own parent directory (a single-segment '..' escape the 'direct child' check alone would miss)", () => {
  const root = tmp("jb-root-");
  const parent = path.dirname(fs.realpathSync(root));
  // path.relative(root, parent) is exactly "..": one path segment, no path.sep in it. If the '..'/absolute check
  // were ever deleted, the later "exactly one segment under the root" check would NOT catch this on its own,
  // since rel.includes(path.sep) is false for a bare "..". This proves the '..' check is doing real work.
  assert.throws(() => assertContainedJobRepo(parent, root), JobBuilderContainmentError);
});

test("refuses a path that does not exist", () => {
  const root = tmp("jb-root-");
  assert.throws(() => assertContainedJobRepo(path.join(root, "nope"), root), JobBuilderContainmentError);
});

test("refuses when the jobs root itself does not exist", () => {
  const root = path.join(tmp("jb-root-"), "missing");
  assert.throws(() => assertContainedJobRepo(root, root), JobBuilderContainmentError);
});
