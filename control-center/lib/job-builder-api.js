/**
 * Level 2 (Michael, 2026-12-17): lets Michael ask Rick, from a Job's own page, to actually write and run code —
 * not just the plain note log Jobs shipped with. The real work (sandboxed, Rick's own model, never Claude or
 * Cursor) lives in ../../src/lib/rick-job-builder/*.ts; this file is plain JS (Control Center has no TypeScript
 * loader), so it drives that work through two tsx CLI wrappers in scripts/ and reads back a JSON line.
 *
 * Both halves fail closed: no containment check passing means no sandbox bind, no bwrap means no run, the kill
 * switch stops a NEW build or preview from starting (same switch Michael already has for everything else), and a
 * build turn can never touch more than the one job's own repo folder.
 */
import { spawn } from "node:child_process";
import http from "node:http";
import path from "node:path";
import { appRoot } from "./env.js";
import { addJobNote, getJob, jobsRepoRoot } from "./chat-jobs.js";
import { readKillSwitch } from "./kill-switch.js";

const REPO_ROOT = path.dirname(appRoot());
const TSX_BIN = path.join(REPO_ROOT, "node_modules", ".bin", "tsx");
const BUILD_SCRIPT = path.join(REPO_ROOT, "scripts", "rick-job-builder-run.mts");
const PREVIEW_SCRIPT = path.join(REPO_ROOT, "scripts", "rick-job-builder-preview.mts");

export const JOB_BUILD_INSTRUCTION_REQUIRED = "JOB_BUILD_INSTRUCTION_REQUIRED";
export const JOB_BUILD_STOPPED = "JOB_BUILD_STOPPED";
export const JOB_BUILD_ALREADY_RUNNING = "JOB_BUILD_ALREADY_RUNNING";
export const JOB_PREVIEW_STOPPED = "JOB_PREVIEW_STOPPED";
export const JOB_PREVIEW_ALREADY_RUNNING = "JOB_PREVIEW_ALREADY_RUNNING";

function fail(code) {
  const err = new Error(code);
  err.code = code;
  return err;
}

/** jobId -> true while a build turn is running for it. At most one turn per job at a time. */
const buildsInFlight = new Set();

export function jobBuildInFlight(jobId) {
  return buildsInFlight.has(jobId);
}

/** Starts one build turn in the background and returns immediately; the result lands as a job note when it finishes. */
export function startBuildTurn(jobId, tenantBindKey, instruction, auditOpts = {}) {
  const trimmed = String(instruction || "").trim();
  if (!trimmed) throw fail(JOB_BUILD_INSTRUCTION_REQUIRED);
  const job = getJob(jobId, tenantBindKey); // tenant + existence check
  if (readKillSwitch()) throw fail(JOB_BUILD_STOPPED);
  if (buildsInFlight.has(jobId)) throw fail(JOB_BUILD_ALREADY_RUNNING);

  buildsInFlight.add(jobId);
  addJobNote(jobId, tenantBindKey, trimmed, { role: "build-request", auditOpts });

  const child = spawn(
    TSX_BIN,
    [BUILD_SCRIPT, "--repo-path", job.repoPath, "--jobs-repo-root", jobsRepoRoot(), "--instruction", trimmed],
    { stdio: ["ignore", "pipe", "pipe"] },
  );
  let out = "";
  let settled = false;
  const finish = (content) => {
    if (settled) return; // 'error' and 'close' can both fire for one failed spawn — only one note per turn
    settled = true;
    buildsInFlight.delete(jobId);
    try {
      addJobNote(jobId, tenantBindKey, content, { role: "build-result", auditOpts });
    } catch {
      // The job may be gone, or the database unavailable; a background build turn must never crash the server.
    }
  };
  child.stdout?.on("data", (d) => { out += d.toString("utf8"); });
  child.on("error", (e) => finish(`Could not start the build: ${e.message}`));
  child.on("close", () => {
    const lastLine = out.trim().split("\n").filter(Boolean).pop() || "";
    let result;
    try {
      result = JSON.parse(lastLine);
    } catch {
      result = { ok: false, detail: "the build produced no readable result" };
    }
    finish(summarizeBuildResult(result));
  });
  return { started: true };
}

function summarizeBuildResult(result) {
  if (result.ok) {
    const n = Array.isArray(result.filesChanged) ? result.filesChanged.length : 0;
    if (n === 0) return "Rick ran that turn but didn't change any files.";
    const names = result.filesChanged.slice(0, 8).map((f) => f.path).join(", ");
    return `Rick changed ${n} file${n === 1 ? "" : "s"}: ${names}${n > 8 ? ", ..." : ""}.`;
  }
  const reason = result.refusalReason || "error";
  return `Rick couldn't do that: ${reason} — ${result.detail || "no further detail"}.`;
}

/** jobId -> { proc, hostSocketPath }. At most one job's preview runs at a time. */
let activePreview = null;

export function previewStatusFor(jobId) {
  return { running: Boolean(activePreview && activePreview.jobId === jobId) };
}

export function startJobPreview(jobId, tenantBindKey) {
  const job = getJob(jobId, tenantBindKey); // tenant + existence check
  if (readKillSwitch()) throw fail(JOB_PREVIEW_STOPPED);
  if (activePreview && activePreview.jobId !== jobId) {
    stopJobPreview(activePreview.jobId);
  }
  if (activePreview && activePreview.jobId === jobId) return { started: true, alreadyRunning: true };

  return new Promise((resolve) => {
    const child = spawn(TSX_BIN, [PREVIEW_SCRIPT, "--repo-path", job.repoPath, "--jobs-repo-root", jobsRepoRoot()], {
      stdio: ["ignore", "pipe", "ignore"],
    });
    let settled = false;
    let out = "";
    child.stdout?.on("data", (d) => {
      out += d.toString("utf8");
      if (settled) return;
      const nl = out.indexOf("\n");
      if (nl === -1) return;
      settled = true;
      let line;
      try {
        line = JSON.parse(out.slice(0, nl));
      } catch {
        line = { ok: false, detail: "no readable startup line" };
      }
      if (line.ok) {
        activePreview = { jobId, proc: child, hostSocketPath: line.hostSocketPath };
        resolve({ started: true });
      } else {
        resolve({ started: false, detail: line.detail });
      }
    });
    child.on("error", (e) => {
      if (!settled) {
        settled = true;
        resolve({ started: false, detail: e.message });
      }
    });
    child.on("exit", () => {
      if (activePreview && activePreview.proc === child) activePreview = null;
      if (!settled) {
        settled = true;
        resolve({ started: false, detail: "the preview process exited before it was ready" });
      }
    });
  });
}

export function stopJobPreview(jobId) {
  if (!activePreview || activePreview.jobId !== jobId) return { stopped: false };
  try {
    activePreview.proc.kill("SIGKILL");
  } catch {
    /* already gone */
  }
  activePreview = null;
  return { stopped: true };
}

/** The host side of the preview bridge: forwards one request to the job's sandboxed static server. */
export function proxyJobPreview(jobId, subPath, req, res) {
  if (!activePreview || activePreview.jobId !== jobId) {
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("no preview is running for this job");
    return;
  }
  const up = http.request(
    { socketPath: activePreview.hostSocketPath, path: subPath || "/", method: req.method, headers: req.headers },
    (r) => {
      res.writeHead(r.statusCode ?? 502, r.headers);
      r.pipe(res);
    },
  );
  up.on("error", () => {
    if (!res.headersSent) res.writeHead(502, { "content-type": "text/plain" });
    res.end("preview server error");
  });
  req.pipe(up);
}

/** For a clean server shutdown / tests. */
export function stopAllJobPreviews() {
  if (activePreview) stopJobPreview(activePreview.jobId);
}
