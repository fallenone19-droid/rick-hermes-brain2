import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { bwrapAvailable } from "../rick-local-worker/sandbox";
import { launchPreview } from "./preview";

function jobRepo(jobsRoot: string, slug: string): string {
  const dir = path.join(jobsRoot, slug);
  fs.mkdirSync(dir, { recursive: true });
  execFileSync("git", ["init", "--quiet"], { cwd: dir });
  fs.writeFileSync(path.join(dir, "index.html"), "<h1>built by rick</h1>");
  execFileSync("git", ["add", "-A"], { cwd: dir });
  execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", "commit", "-q", "-m", "x"], { cwd: dir });
  return dir;
}

function getViaSocket(socketPath: string, reqPath: string): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request({ socketPath, path: reqPath, method: "GET" }, (res) => {
      let body = "";
      res.on("data", (c) => (body += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body }));
    });
    req.on("error", reject);
    req.end();
  });
}

test(
  "launchPreview's host-to-box socket bridge actually works: the host can fetch a file the sandboxed static server serves",
  { skip: !bwrapAvailable() },
  async () => {
    const jobsRoot = fs.mkdtempSync(path.join(os.tmpdir(), "jb-preview-jobs-"));
    const repoPath = jobRepo(jobsRoot, "demo-job");
    const launched = launchPreview({ repoPath, jobsRepoRoot: jobsRoot });
    try {
      let lastErr: unknown;
      let got: { status: number; body: string } | null = null;
      for (let i = 0; i < 40 && !got; i++) {
        try {
          got = await getViaSocket(launched.hostSocketPath, "/");
        } catch (e) {
          lastErr = e;
          await new Promise((r) => setTimeout(r, 150));
        }
      }
      assert.ok(got, `never got a response from the sandboxed server: ${String(lastErr)}`);
      assert.equal(got!.status, 200);
      assert.match(got!.body, /built by rick/);
    } finally {
      launched.proc.kill("SIGKILL");
      launched.cleanup();
    }
  },
);

test(
  "the sandboxed static server refuses .git (and any other dotfile) rather than serve it back through the preview",
  { skip: !bwrapAvailable() },
  async () => {
    const jobsRoot = fs.mkdtempSync(path.join(os.tmpdir(), "jb-preview-jobs-"));
    const repoPath = jobRepo(jobsRoot, "demo-job");
    const launched = launchPreview({ repoPath, jobsRepoRoot: jobsRoot });
    try {
      let lastErr: unknown;
      let got: { status: number; body: string } | null = null;
      for (let i = 0; i < 40 && !got; i++) {
        try {
          got = await getViaSocket(launched.hostSocketPath, "/.git/config");
        } catch (e) {
          lastErr = e;
          await new Promise((r) => setTimeout(r, 150));
        }
      }
      assert.ok(got, `never got a response from the sandboxed server: ${String(lastErr)}`);
      assert.equal(got!.status, 404, "the job's own .git/config must never be servable through the preview");
    } finally {
      launched.proc.kill("SIGKILL");
      launched.cleanup();
    }
  },
);

test("launchPreview refuses a repo path outside the jobs root (containment)", () => {
  const jobsRoot = fs.mkdtempSync(path.join(os.tmpdir(), "jb-preview-jobs-"));
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), "jb-preview-outside-"));
  assert.throws(() => launchPreview({ repoPath: outside, jobsRepoRoot: jobsRoot }));
});
