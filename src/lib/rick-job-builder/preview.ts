/**
 * Level 2, "run it" half (Michael, 2026-12-17): serves one job's own repo as a static site so Michael can click
 * into what Rick just built. Sandboxed the same way the builder is (bubblewrap, no network, nothing inherited),
 * which means the usual "bind a port, reverse-proxy to it" trick does not work — a TCP port inside an unshared
 * network namespace is not reachable from outside it. Instead the sandboxed server listens on a UNIX SOCKET that
 * is bound into the box, the same bridge pattern rick-local-worker/relay.ts uses for the model call; the host
 * reverse-proxies to that socket directly.
 *
 * v1 is deliberately static-files-only (serves the repo root, defaulting to index.html): the existing local-worker
 * pilot already builds this kind of small demo-site output, and it needs no package install, so there is no case
 * here for loosening the sandbox's network wall. A job whose app needs a real dev server is a later, separately
 * considered step.
 *
 * This module only launches ONE sandboxed process and hands back its socket; it keeps no state of its own.
 * Control Center (plain JS, long-running) cannot import this TypeScript module directly, so it drives it through
 * scripts/rick-job-builder-preview.mts: a thin CLI that calls `launchPreview` and then stays alive exactly as
 * long as the sandboxed server does (bwrap's own `--die-with-parent` means killing that CLI process's pid is
 * enough to tear the sandboxed server down too — no process-group tricks needed). Control Center tracks which
 * job has a preview running, and enforces "one at a time," itself.
 */
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { bwrapAvailable, checkEnv, sandboxArgs } from "../rick-local-worker/sandbox";
import { assertContainedJobRepo } from "./containment";

/**
 * The box's `--ro-bind / /` already covers wherever Node actually lives on disk — UNLESS that path falls under one
 * of the folders the box empties (/home among them). Control Center's own Node runtime is a private copy under
 * /home, so it would otherwise vanish inside the box. Resolve the real binary and hand back an ancestor directory
 * two levels up (bin/node -> the runtime root) to ro-bind, same idea as sandbox.ts's own `pythonChain`.
 */
export function nodeRuntimeRoot(): string {
  const real = fs.realpathSync(process.execPath);
  return path.dirname(path.dirname(real));
}

export const BOX_PREVIEW_SOCKET_DIR = "/run/preview";

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
};

/** Runs INSIDE the box: a GET-only static file server on a unix socket, confined to its own cwd. */
const IN_BOX_STATIC_SERVER = `
const http = require("http");
const fs = require("fs");
const path = require("path");
const root = process.cwd();
const types = ${JSON.stringify(CONTENT_TYPES)};
const server = http.createServer((req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405); res.end(); return; }
  let p = decodeURIComponent((req.url || "/").split("?")[0]);
  if (p.endsWith("/")) p += "index.html";
  const real = path.normalize(path.join(root, p));
  if (real !== root && !real.startsWith(root + path.sep)) { res.writeHead(403); res.end("forbidden"); return; }
  const rel = path.relative(root, real);
  // The job's repo is a real git working tree; Rick's build output is never meant to include it, so refuse .git
  // (and any other dotfile/dotfolder, as the same defense-in-depth) rather than serve it back through the preview.
  if (rel.split(path.sep).some((seg) => seg.startsWith("."))) { res.writeHead(404); res.end("not found"); return; }
  fs.readFile(real, (err, data) => {
    if (err) { res.writeHead(404); res.end("not found"); return; }
    res.writeHead(200, { "content-type": types[path.extname(real).toLowerCase()] || "application/octet-stream" });
    res.end(req.method === "HEAD" ? undefined : data);
  });
});
server.listen("${BOX_PREVIEW_SOCKET_DIR}/p.sock");
`;

export type LaunchedPreview = { proc: ChildProcess; hostSocketPath: string; cleanup: () => void };

/** Launches the sandboxed static server for one job's repo. Throws on containment failure or a missing sandbox. */
export function launchPreview(opts: { repoPath: string; jobsRepoRoot: string }): LaunchedPreview {
  if (!bwrapAvailable()) throw new Error("the sandbox (bubblewrap) is not available on this machine");
  const repoPath = assertContainedJobRepo(opts.repoPath, opts.jobsRepoRoot);

  // bwrap's --bind requires its source to already exist, and the socket file itself does not until the in-box
  // server creates it — so the HOST directory (which does exist) is what gets bound in, not the not-yet-existing
  // socket path. The in-box server then creates the actual socket file inside that shared, bind-mounted directory,
  // where the host can see and connect to it too (same directory, not a copy).
  const socketDir = fs.mkdtempSync(path.join(os.tmpdir(), "jb-preview-"));
  const hostSocketPath = path.join(socketDir, "p.sock");
  const cleanup = () => fs.rmSync(socketDir, { recursive: true, force: true });
  const argv = [process.execPath, "-e", IN_BOX_STATIC_SERVER];
  const args = sandboxArgs({
    workdir: repoPath,
    workdirMode: "ro",
    roBinds: [nodeRuntimeRoot()],
    binds: [[socketDir, BOX_PREVIEW_SOCKET_DIR]],
    env: checkEnv({ PATH: "/usr/local/bin:/usr/bin:/bin", HOME: "/tmp", LANG: "C.UTF-8", TERM: "dumb" }),
  });
  // Not detached: bwrap's own --die-with-parent (baked into sandboxArgs) ties its life to THIS process, which the
  // CLI wrapper around this function keeps alive for exactly as long as the preview should run.
  const proc = spawn("bwrap", [...args, ...argv], { stdio: "ignore" });
  proc.on("exit", cleanup);
  return { proc, hostSocketPath, cleanup };
}
