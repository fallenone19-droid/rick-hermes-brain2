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
/** builder.ts's own sandbox timeout is 10 minutes; this is the outer kill timer on the wrapper process itself (L-009). */
const BUILD_CHILD_KILL_MS = 12 * 60_000;
/** Only these ever cross the preview proxy — never cookie/authorization (Michael's session) in either direction. */
const PREVIEW_REQUEST_HEADER_ALLOWLIST = new Set(["accept", "accept-encoding", "range", "if-none-match", "if-modified-since"]);
const PREVIEW_RESPONSE_HEADER_ALLOWLIST = new Set(["content-type", "content-length", "etag", "last-modified", "cache-control"]);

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
  const killTimer = setTimeout(() => {
    try {
      child.kill("SIGKILL");
    } catch {
      /* already gone */
    }
  }, BUILD_CHILD_KILL_MS);
  const finish = (content) => {
    if (settled) return; // 'error' and 'close' can both fire for one failed spawn — only one note per turn
    settled = true;
    clearTimeout(killTimer);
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

/** Plain-English for every refusalReason builder.ts can return — Michael never sees a raw internal code. */
const BUILD_REFUSAL_MESSAGES = {
  bwrap_unavailable: "Rick's sandbox isn't available on this machine, so nothing ran — ask Michael's setup to check it.",
  ollama_api_key_not_configured: "Rick's model key isn't set up yet, so nothing ran.",
  instruction_required: "Tell Rick what to build first.",
  change_too_large: "Rick's turn changed too much at once, so it was thrown away — try a smaller step.",
};

export function summarizeBuildResult(result) {
  if (result.ok) {
    const n = Array.isArray(result.filesChanged) ? result.filesChanged.length : 0;
    if (n === 0) return "Rick ran that turn but didn't change any files.";
    const names = result.filesChanged.slice(0, 8).map((f) => f.path).join(", ");
    return `Rick changed ${n} file${n === 1 ? "" : "s"}: ${names}${n > 8 ? ", ..." : ""}.`;
  }
  return BUILD_REFUSAL_MESSAGES[result.refusalReason] || "Rick couldn't finish that build turn.";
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
    // Only one preview runs at a time, globally — replacing another job's (possibly another tenant's) running
    // preview is an internal bookkeeping move, not an action taken on that job's behalf, so no tenant check here.
    killActivePreviewProcess();
  }
  if (activePreview && activePreview.jobId === jobId) return { started: true, alreadyRunning: true };

  return new Promise((resolve) => {
    // detached: a real process group of its own, so stopJobPreview can kill the whole group (bwrap included) at
    // once rather than trust bwrap's --die-with-parent alone to tear everything down.
    const child = spawn(TSX_BIN, [PREVIEW_SCRIPT, "--repo-path", job.repoPath, "--jobs-repo-root", jobsRepoRoot()], {
      stdio: ["ignore", "pipe", "ignore"],
      detached: true,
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

function killActivePreviewProcess() {
  const pid = activePreview.proc.pid;
  try {
    process.kill(-pid, "SIGKILL"); // the whole process group: the tsx wrapper and bwrap under it, together
  } catch {
    try {
      activePreview.proc.kill("SIGKILL"); // not a group leader for some reason — still kill what we can
    } catch {
      /* already gone */
    }
  }
  activePreview = null;
  return { stopped: true };
}

export function stopJobPreview(jobId, tenantBindKey) {
  getJob(jobId, tenantBindKey); // tenant + existence check — never stop (or leak the existence of) another tenant's preview
  if (!activePreview || activePreview.jobId !== jobId) return { stopped: false };
  return killActivePreviewProcess();
}

/**
 * The host side of the preview bridge: forwards one request to the job's sandboxed static server. The sandboxed
 * server runs Rick-written code served from Control Center's own origin, so it is further isolated by the iframe's
 * own `sandbox="allow-scripts"` (stage-a-pages.js) and by never letting Michael's session cross this boundary in
 * either direction: only a narrow header allowlist crosses, and a matching `content-security-policy: sandbox
 * allow-scripts` is added to every response (the same token as the iframe attribute — omitting it would make the
 * CSP MORE restrictive than the iframe and silently block every script the preview needs to actually run), which
 * forces the content into an opaque origin regardless of how it is embedded, while still allowing scripts to run.
 */
export function proxyJobPreview(jobId, tenantBindKey, subPath, req, res) {
  try {
    getJob(jobId, tenantBindKey); // tenant + existence check — a wrong-tenant caller gets the same 404 as a job that doesn't exist
  } catch {
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("no preview is running for this job");
    return;
  }
  if (!activePreview || activePreview.jobId !== jobId) {
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("no preview is running for this job");
    return;
  }
  const forwardHeaders = {};
  for (const [k, v] of Object.entries(req.headers)) {
    if (PREVIEW_REQUEST_HEADER_ALLOWLIST.has(k.toLowerCase())) forwardHeaders[k] = v;
  }
  const up = http.request(
    { socketPath: activePreview.hostSocketPath, path: subPath || "/", method: req.method, headers: forwardHeaders },
    (r) => {
      const headers = { "content-security-policy": "sandbox allow-scripts" };
      for (const [k, v] of Object.entries(r.headers)) {
        if (PREVIEW_RESPONSE_HEADER_ALLOWLIST.has(k.toLowerCase())) headers[k] = v;
      }
      res.writeHead(r.statusCode ?? 502, headers);
      r.pipe(res);
    },
  );
  up.on("error", () => {
    if (!res.headersSent) res.writeHead(502, { "content-type": "text/plain", "content-security-policy": "sandbox allow-scripts" });
    res.end("preview server error");
  });
  req.pipe(up);
}

/** For a clean server shutdown / tests — no tenant to check against, so this kills whatever is running outright. */
export function stopAllJobPreviews() {
  if (activePreview) killActivePreviewProcess();
}

/**
 * Test-only seam: lets a test stand in a fake unix-socket server for `activePreview` without spawning the real
 * bwrap/tsx pipeline, so proxyJobPreview's header-filtering wall can be tested deterministically. Never called
 * from production code.
 */
export function __setActivePreviewForTest(value) {
  activePreview = value;
}
