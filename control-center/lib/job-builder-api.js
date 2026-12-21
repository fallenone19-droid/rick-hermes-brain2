/**
 * Level 2 (Michael, 2026-12-17): lets Michael ask Rick, from a Job's own page, to actually write and run code —
 * not just the plain note log Jobs shipped with. The real work (sandboxed, Rick's own model, never Claude or
 * Cursor) lives in ../../src/lib/rick-job-builder/*.ts; this file is plain JS (Control Center has no TypeScript
 * loader), so it drives that work through two self-contained bundles in ./job-builder-bundle/ (built from
 * scripts/rick-job-builder-{run,preview}.mts by scripts/build-job-builder-bundle.mjs, kept current by a test) and
 * reads back a JSON line. They ship inside control-center/lib because that is all the live deploy copies: running
 * the .mts files through tsx needed src/, scripts/ and node_modules/tsx in the live folder, which it never had.
 *
 * Both halves fail closed: no containment check passing means no sandbox bind, no bwrap means no run, the kill
 * switch stops a NEW build or preview from starting (same switch Michael already has for everything else), and a
 * build turn can never touch more than the one job's own repo folder.
 */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { addJobNote, getJob, jobsRepoRoot, listInterruptedBuildJobs, listJobNotes } from "./chat-jobs.js";
import { readKillSwitch } from "./kill-switch.js";
import { saveChatFile } from "./chat-files.js";
import { createZip, collectZipEntries } from "./zip-writer.js";
import { heartbeat, upsertReceipt } from "./job-receipts.js";
import { withLearned } from "./job-lessons.js";

/** The receipt is a courtesy to the other assistant; a failure to write it must never stop a build. */
const receipt = (job, patch) => {
  try {
    upsertReceipt(job, patch);
  } catch {
    /* shared folder unavailable */
  }
};

const BUNDLE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "job-builder-bundle");
let BUILD_SCRIPT = path.join(BUNDLE_DIR, "run.mjs");
/** Test seam: run a stub in place of the real bundle. */
export function __setBuildScriptForTest(p) {
  BUILD_SCRIPT = p || path.join(BUNDLE_DIR, "run.mjs");
}
/** Asking the questions is one short model call; this is its outer kill timer. */
const CLARIFY_CHILD_KILL_MS = 4 * 60_000;
const PREVIEW_SCRIPT = path.join(BUNDLE_DIR, "preview.mjs");
/** One turn is at most 10 minutes in the sandbox plus 2 for the test check, and a build may add 2 repair turns after a
 * failing test run or failing answer checks (builder.ts runBuildTurnWithRepair): 3 x 12 = 36. After each turn the answer checks
 * replay acceptance.json (acceptance.ts: at most 4 cases x 30 s = 2 min a turn, so up to 6 min over 3 turns), and the browser
 * check afterwards adds up to about 2 min (look.ts): 44, leaving about 6 minutes of slack.
 * This is the outer kill timer on the wrapper process itself (L-009). */
const BUILD_CHILD_KILL_MS = 50 * 60_000;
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

/**
 * Starts one build turn in the background and returns immediately; the result lands as a job note when it
 * finishes. `hooks.onResult(content, job)` is optional and fires after that note is written — the chat
 * auto-lane uses it to also post the result into the chat thread the job came from; nothing else needs it,
 * so this file stays unaware of chat (no import of rick-chat.js, which itself imports this one).
 */
export function startBuildTurn(jobId, tenantBindKey, instruction, auditOpts = {}, hooks = {}) {
  const trimmed = String(instruction || "").trim();
  if (!trimmed) throw fail(JOB_BUILD_INSTRUCTION_REQUIRED);
  const job = getJob(jobId, tenantBindKey); // tenant + existence check
  if (readKillSwitch()) throw fail(JOB_BUILD_STOPPED);
  if (buildsInFlight.has(jobId)) throw fail(JOB_BUILD_ALREADY_RUNNING);

  buildsInFlight.add(jobId);
  addJobNote(jobId, tenantBindKey, trimmed, { role: "build-request", auditOpts });
  receipt(job, { status: "in_progress", line: `Building: ${trimmed.replace(/\s+/g, " ").slice(0, 140)}` });
  const beat = setInterval(() => heartbeat(jobId), 5 * 60_000);
  beat.unref?.();

  // The builder gets what was asked plus what earlier inspections taught (job-lessons.js); the note above keeps the plain request.
  const child = spawn(
    process.execPath,
    [BUILD_SCRIPT, "--repo-path", job.repoPath, "--jobs-repo-root", jobsRepoRoot(), "--instruction", withLearned(trimmed), ...(hooks.clarified ? ["--clarified", JSON.stringify(hooks.clarified)] : [])],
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
    clearInterval(beat);
    buildsInFlight.delete(jobId);
    receipt(job, { status: "completed", line: String(content).replace(/\s+/g, " ").slice(0, 200) });
    try {
      addJobNote(jobId, tenantBindKey, content, { role: "build-result", auditOpts });
    } catch {
      // The job may be gone, or the database unavailable; a background build turn must never crash the server.
    }
    if (typeof hooks.onResult === "function") {
      try {
        hooks.onResult(content, job);
      } catch {
        // The hook's own failure (e.g. its source chat thread was archived meanwhile) must not lose the note above.
      }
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
    finish(resultContentWithZip(result, job, tenantBindKey));
  });
  return { started: true };
}

/**
 * Ask first (clarify.ts): runs the intake step for a NEW request instead of building. Calls exactly one of the hooks:
 *   hooks.onQuestions(message, job)  the questions were saved as a "clarify-questions" note; `message` is what to post in the chat
 *   hooks.onNoQuestions()            nothing to ask (model unreachable, asked not to ask, no tools): the caller builds right away
 * The job counts as busy while the questions are being written, so a second message cannot start a build underneath it.
 */
export function startClarifyTurn(jobId, tenantBindKey, request, auditOpts = {}, hooks = {}) {
  const trimmed = String(request || "").trim();
  if (!trimmed) throw fail(JOB_BUILD_INSTRUCTION_REQUIRED);
  const job = getJob(jobId, tenantBindKey);
  if (readKillSwitch()) throw fail(JOB_BUILD_STOPPED);
  if (buildsInFlight.has(jobId)) throw fail(JOB_BUILD_ALREADY_RUNNING);
  buildsInFlight.add(jobId);
  const child = spawn(process.execPath, [BUILD_SCRIPT, "--clarify", "--repo-path", job.repoPath, "--jobs-repo-root", jobsRepoRoot(), "--instruction", trimmed], { stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  let settled = false;
  const killTimer = setTimeout(() => {
    try {
      child.kill("SIGKILL");
    } catch {
      /* already gone */
    }
  }, CLARIFY_CHILD_KILL_MS);
  const finish = (questions, message, note) => {
    if (settled) return;
    settled = true;
    clearTimeout(killTimer);
    buildsInFlight.delete(jobId);
    if (questions.length) {
      receipt(job, { status: "waiting", line: "Waiting for Michael to answer the questions." });
      try {
        addJobNote(jobId, tenantBindKey, note, { role: "clarify-questions", auditOpts });
      } catch {
        // job gone or database unavailable: fall through and build, never strand the request
        questions = [];
      }
    }
    try {
      if (questions.length) hooks.onQuestions?.(message, job);
      else hooks.onNoQuestions?.();
    } catch {
      // a hook's own failure must not crash the server
    }
  };
  child.stdout?.on("data", (d) => { out += d.toString("utf8"); });
  child.on("error", () => finish([], "", ""));
  child.on("close", () => {
    const lastLine = out.trim().split("\n").filter(Boolean).pop() || "";
    try {
      const c = JSON.parse(lastLine)?.clarify;
      const qs = Array.isArray(c?.questions) ? c.questions.filter((q) => typeof q === "string" && q.trim()) : [];
      finish(qs, String(c?.message || ""), String(c?.note || ""));
    } catch {
      finish([], "", "");
    }
  });
  return { started: true };
}

/**
 * If Rick asked questions and the person has not answered yet, returns { request, questions }; otherwise null.
 * "Not answered yet" = the newest note is the questions (any build request or result after it means it moved on).
 */
export function pendingClarification(jobId, tenantBindKey) {
  const notes = listJobNotes(jobId, tenantBindKey).filter((n) => n.role !== "note");
  const last = notes[notes.length - 1];
  if (!last || last.role !== "clarify-questions") return null;
  const first = notes.find((n) => n.role === "build-request");
  if (!first) return null;
  const request = String(first.content).replace(/^Started from chat:\s*/i, "");
  const questions = String(last.content)
    .split("\n")
    .map((l) => l.replace(/^\d+\.\s*/, "").trim())
    .filter(Boolean);
  return questions.length ? { request, questions } : null;
}

/** What the person is told when a restart cut a build off. Exported for the test. */
export const INTERRUPTED_BUILD_MESSAGE =
  "Rick was restarted while this was being built, so that build did not finish and nothing from it was delivered. What the earlier steps saved in the project is still there. " +
  "Send the same request again, or say \"continue\", and Rick builds on top of it.";

/**
 * Run once when the server starts: every job that is waiting on a build result nobody is going to deliver (the process that was
 * building it is gone) gets an honest result note, and `hooks.post(job, tenantBindKey, content)` puts the same words in its chat.
 * Without this the person waits forever for an answer that never comes. Returns how many jobs were closed out.
 */
export function recoverInterruptedBuilds(hooks = {}) {
  let n = 0;
  for (const { job, tenantBindKey } of listInterruptedBuildJobs()) {
    if (buildsInFlight.has(job.jobId)) continue;
    try {
      addJobNote(job.jobId, tenantBindKey, INTERRUPTED_BUILD_MESSAGE, { role: "build-result" });
      n += 1;
    } catch {
      continue; // job vanished or the database refused: leave it, the next start tries again
    }
    try {
      hooks.post?.(job, tenantBindKey, INTERRUPTED_BUILD_MESSAGE);
    } catch {
      // the chat thread may be archived; the note on the job has the message
    }
  }
  return n;
}

/** Plain-English for every refusalReason builder.ts can return — Michael never sees a raw internal code. */
const BUILD_REFUSAL_MESSAGES = {
  bwrap_unavailable: "Rick's sandbox isn't available on this machine, so nothing ran — ask Michael's setup to check it.",
  ollama_api_key_not_configured: "Rick's model key isn't set up yet, so nothing ran.",
  instruction_required: "Tell Rick what to build first.",
  change_too_large: "Rick's turn changed too much at once, so it was thrown away — try a smaller step.",
};

function testNoteFor(result) {
  if (result.android) {
    // The APK sentence (pipelineNote) says what worked; this only has to say what did not.
    return result.android.ok ? "" : " The app does not build yet (or its unit tests fail), so there is no APK — check the job's notes before trusting this.";
  }
  if (result.testsPassed === true) return ` Its own tests pass (\`${result.testCmd}\`).`;
  if (result.testsPassed === false) return ` Its own tests are still failing (\`${result.testCmd}\`) — check the job's notes before trusting this.`;
  return " No automated tests exist for this yet — ask it to add some, or check the result yourself before trusting it.";
}

/** Aider's own bookkeeping files — never the real code a build was actually asked for. */
const AIDER_BOOKKEEPING_FILE = /^\.aider\.(chat\.history|input\.history|tags\.cache)/;

/**
 * finalizeBuildTurn commits and reports ok:true whenever ANYTHING changed, even if the agent process itself
 * crashed, errored or timed out before doing real work — exitCode/timedOut are real signals it already computes
 * but nothing downstream used to read. Without this, a build that only ever wrote its own internal log file
 * (the exact thing that happened here — Michael could not tell a real build from a silently-failed one) looked
 * identical to a real success. This is the honest flag for that gap: never silently claim success.
 */
function buildTroubleNote(result) {
  const changed = Array.isArray(result.filesChanged) ? result.filesChanged : [];
  const onlyBookkeeping = changed.length > 0 && changed.every((f) => AIDER_BOOKKEEPING_FILE.test(f.path));
  if (result.timedOut) {
    return " Its own build process timed out partway through — this did not finish; do not trust it without checking.";
  }
  if (typeof result.exitCode === "number" && result.exitCode !== 0) {
    return ` Its own build process exited with an error (code ${result.exitCode})${onlyBookkeeping ? " and never actually wrote any real code — only its own internal log changed" : ""} — do not trust it without checking.`;
  }
  if (onlyBookkeeping) {
    return " It only touched its own internal log file, not any real code — this turn likely did not do what was asked.";
  }
  return null;
}

export function summarizeBuildResult(result) {
  if (result.ok) {
    const trouble = buildTroubleNote(result);
    if (trouble) return `Rick ran that build turn, but something went wrong:${trouble}`;
    const n = Array.isArray(result.filesChanged) ? result.filesChanged.length : 0;
    const testNote = testNoteFor(result);
    if (n === 0) return `Rick ran that turn but didn't change any files.${testNote}`;
    const names = result.filesChanged.slice(0, 8).map((f) => f.path).join(", ");
    return `Rick changed ${n} file${n === 1 ? "" : "s"}: ${names}${n > 8 ? ", ..." : ""}.${testNote}${typeof result.lookNote === "string" ? result.lookNote : ""}${typeof result.pipelineNote === "string" ? result.pipelineNote : ""}`;
  }
  return BUILD_REFUSAL_MESSAGES[result.refusalReason] || "Rick couldn't finish that build turn.";
}

/**
 * summarizeBuildResult's text, plus — only when the build actually succeeded — the job's repo zipped and
 * attached as a real file token, the same way any other build agent hands back the finished code rather
 * than just a word of what changed. Never throws: too big, too many files, or a moved repo just means no
 * file token, not a lost result.
 */
export function resultContentWithZip(result, job, tenantBindKey) {
  const content = summarizeBuildResult(result);
  // Web: the browser check's picture. Android: the app's main screen drawn on the JVM (Paparazzi).
  const shotPath = (result.look && result.look.ran ? result.look.screenshotPath : null) || (result.android && typeof result.android.screenshotPath === "string" ? result.android.screenshotPath : null);
  const apkPath = result.android && typeof result.android.apkPath === "string" ? result.android.apkPath : null;
  try {
    if (!result.ok) return content;
    const entries = collectZipEntries(job.repoPath);
    if (!entries.length) return content;
    const zip = createZip(entries);
    const file = saveChatFile({ tenantBindKey, name: `${job.slug || "job"}.zip`, buffer: zip });
    let shotToken = "";
    try {
      if (shotPath) {
        const shot = saveChatFile({ tenantBindKey, name: `${job.slug || "job"}-screenshot.png`, buffer: fs.readFileSync(shotPath) });
        shotToken = ` [[file:${shot.id}|${shot.name}]]`;
      }
    } catch {
      // no screenshot is not a lost build
    }
    let apkToken = "";
    try {
      if (apkPath && fs.existsSync(apkPath)) {
        const apk = saveChatFile({ tenantBindKey, name: `${job.slug || "job"}-debug.apk`, buffer: fs.readFileSync(apkPath) });
        apkToken = ` [[file:${apk.id}|${apk.name}]]`;
      }
    } catch {
      // an APK over the file limit is not a lost build: the source zip and the sentence above still say what happened
    }
    // A release (signed APK, App Bundle, Play checklist), only when the build also made one. Each file is optional: a missing one is not a lost build.
    let releaseTokens = "";
    const rel = result.release && result.release.ok ? result.release : null;
    if (rel) {
      for (const [p, label] of [[rel.apkPath, "release.apk"], [rel.aabPath, "release.aab"], [rel.checklistPath, "play-checklist.md"]]) {
        try {
          if (p && fs.existsSync(p)) {
            const f = saveChatFile({ tenantBindKey, name: `${job.slug || "job"}-${label}`, buffer: fs.readFileSync(p) });
            releaseTokens += ` [[file:${f.id}|${f.name}]]`;
          }
        } catch {
          // an oversize release file is not a lost build; the note above still says what was made
        }
      }
    }
    return `${content}${shotToken}${apkToken}${releaseTokens} [[file:${file.id}|${file.name}]]`;
  } catch {
    return content;
  } finally {
    // The temporary screenshot and APK go on EVERY path out (refused, empty repo, zip too big), not only after they were stored.
    const relFiles = result.release ? [result.release.apkPath, result.release.aabPath, result.release.checklistPath] : [];
    for (const tmp of [shotPath, apkPath, ...relFiles]) {
      if (!tmp) continue;
      try {
        fs.rmSync(tmp, { force: true });
      } catch {
        /* already gone */
      }
    }
  }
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
    const child = spawn(process.execPath, [PREVIEW_SCRIPT, "--repo-path", job.repoPath, "--jobs-repo-root", jobsRepoRoot()], {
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
