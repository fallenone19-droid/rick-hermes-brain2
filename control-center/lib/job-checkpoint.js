/**
 * Job checkpoints and resume (Michael, 2026-12-27, chat upgrade item 5: "he should be able to go back and work on it").
 *
 * Plumber run 3 ended with the fix list in hand and a reply that said "say keep going": the step window of one message
 * ran out before the work did, and the next message had to rebuild the picture from prose. Now:
 *   - every stop short of finishing (step window, plan budget, repeat, Stop button, model failure) writes ONE checkpoint
 *     per chat thread: <data>/checkpoints/<threadId>.json with why it stopped, the folder, the plan, the files changed in
 *     that turn (from the What-changed diffs), the last steps, the model's own summary and the DONE CHECK line;
 *   - the next message in that thread gets a RESUME block built from the file (not from the model's memory): carry on
 *     from there, do not start over, do not recreate files. "keep going" is also Michael's yes to extend the plan budget;
 *   - when only the per-message step window ran out and the work is real (files changed or a plan is being worked), the
 *     loop continues by itself for up to AUTO_CONTINUE_WINDOWS more windows, with a short checkpoint turn between them,
 *     instead of stopping to ask. The plan budget, the repeat watch and the Stop button still end it.
 * A normal finish closes the checkpoint. No dependencies.
 */
import fs from "node:fs";
import path from "node:path";
import { dataDir } from "./env.js";
import { DEFAULT_BUDGET, getPlan, listPlans, savePlan } from "./build-plan.js";

export const AUTO_CONTINUE_WINDOWS = 3;
export const EXTENSION = { minutes: 60, steps: 200 };
const SUMMARY_MAX = 3000;
const dir = () => path.join(dataDir(), "checkpoints");
const fileFor = (threadId) => path.join(dir(), `${String(threadId).replace(/[^A-Za-z0-9_.-]/g, "_")}.json`);
const readJson = (p) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return null; } };
const writeJson = (p, o) => { fs.mkdirSync(path.dirname(p), { recursive: true }); const t = `${p}.${process.pid}.tmp`; fs.writeFileSync(t, JSON.stringify(o, null, 2)); fs.renameSync(t, p); };
const clean = (s, n) => String(s || "").replace(/\s+/g, " ").trim().slice(0, n);

/** CHAT_AUTO_CONTINUE=0 turns the automatic windows off (tests, or Michael). */
export function autoContinueWindows(env = process.env) {
  if (env.CHAT_AUTO_CONTINUE === "0") return 0;
  const n = Number(env.CHAT_AUTO_CONTINUE);
  return Number.isFinite(n) && n >= 0 ? Math.min(10, Math.floor(n)) : AUTO_CONTINUE_WINDOWS;
}

/** Michael telling the assistant to carry on, in the usual words. */
export function isKeepGoing(text) {
  const t = clean(text, 200).toLowerCase().replace(/^(ok(ay)?|yes|yeah|sure|please|go ahead|alright)[,.! ]*/g, "").trim();
  return /^(keep going|keep working|continue|carry on|go on|resume|finish it|finish the (job|site|app|build)|pick (it )?up where you (left off|stopped)|keep at it)\b/.test(t);
}

export function openCheckpoint(threadId) {
  const cp = readJson(fileFor(threadId));
  return cp && cp.status === "open" ? cp : null;
}

/**
 * Called after a stop. `changes` are the What-changed records of the turn; `steps` the loop's own step log;
 * `summary` the model's closing text; `doneNote` the DONE CHECK line; `job` the job record when the turn was job work.
 */
export function saveCheckpoint(threadId, { tenantBindKey, why, rounds = 0, windows = 0, request = "", changes = [], steps = [], summary = "", doneNote = "", job = null, touchedPlan = false, now = new Date() } = {}) {
  // `file` is the resolved absolute path the tool really wrote; `path` is what the model typed (shown back to it).
  const turnFiles = (changes || []).filter((c) => c && c.path).map((c) => ({ path: c.path, file: c.file || c.path, kind: c.kind, added: c.added || 0, removed: c.removed || 0 }));
  // The plan this checkpoint belongs to: one whose folder holds a file this turn changed, else (only when this message
  // used plan()) the newest open plan. An old plan from another chat is never attached to unrelated work (review, 12-27).
  let plan = null;
  try {
    const open = listPlans(tenantBindKey, { openOnly: true });
    const inFolder = (p, f) => p.folder && (f === p.folder || String(f).startsWith(`${String(p.folder).replace(/\/+$/, "")}/`));
    plan = open.find((p) => turnFiles.some((f) => inFolder(p, f.file))) || (touchedPlan ? open[0] : null) || null;
  } catch { plan = null; }
  // A resumed turn that stops again keeps the original ask, every file so far and the resume count (review, 12-27).
  const prev = openCheckpoint(threadId);
  const files = prev?.files?.length ? [...prev.files.filter((f) => !turnFiles.some((t) => t.path === f.path)), ...turnFiles] : turnFiles;
  const keepPrev = Boolean(prev) && (isKeepGoing(request) || !clean(request, 600));
  const folder = job?.repoPath || plan?.folder || (turnFiles[0] ? path.dirname(turnFiles[0].file) : "") || prev?.folder || "";
  const cp = {
    status: "open",
    threadId,
    tenant: tenantBindKey,
    at: now.toISOString(),
    why: String(why || "limit"),
    rounds,
    windows,
    request: keepPrev ? prev.request : clean(request, 600),
    lastRequest: clean(request, 600),
    folder,
    planId: plan?.id || null,
    jobId: job?.jobId || null,
    jobName: job?.name || "",
    files: files.slice(-40),
    turnFiles: turnFiles.length,
    lastSteps: (steps || []).slice(-12).map((s) => {
      const a = s?.args && typeof s.args === "object" ? s.args : {};
      const what = a.command ?? a.path ?? a.folder ?? a.url ?? a.action ?? "";
      return clean(`${s?.name || "tool"}${what ? `: ${what}` : ""}`, 120);
    }),
    summary: String(summary || "").trim().slice(0, SUMMARY_MAX),
    doneNote: clean(doneNote, 600),
    resumed: prev?.resumed || 0,
  };
  writeJson(fileFor(threadId), cp);
  return cp;
}

export function closeCheckpoint(threadId, how = "finished") {
  const cp = readJson(fileFor(threadId));
  if (!cp || cp.status !== "open") return false;
  cp.status = "closed";
  cp.closedAt = new Date().toISOString();
  cp.closedHow = how;
  writeJson(fileFor(threadId), cp);
  return true;
}

/** One more message is working on it: counted, so the block can say how many times this job has been resumed. */
export function noteResume(threadId) {
  const cp = readJson(fileFor(threadId));
  if (!cp || cp.status !== "open") return null;
  cp.resumed = (cp.resumed || 0) + 1;
  cp.lastResumeAt = new Date().toISOString();
  writeJson(fileFor(threadId), cp);
  return cp;
}

const WHY = {
  limit: "the step window of that message ran out",
  budget: "the build's time or step budget ran out",
  repeat: "the same steps kept being run with nothing changing",
  stopped: "Michael pressed Stop",
  error: "the model server stopped answering in the middle of the work",
};

/** The system block for the next message in a thread with an open checkpoint. */
export function resumeBlock(cp, { keepGoing = false, extended = null } = {}) {
  if (!cp) return "";
  const lines = [
    `RESUME (from the chat system, not from Michael; it is what is on disk). Your last working turn in this chat STOPPED BEFORE FINISHING: ${WHY[cp.why] || cp.why}, after ${cp.rounds} tool step${cp.rounds === 1 ? "" : "s"}${cp.windows ? ` and ${cp.windows} automatic continuation${cp.windows === 1 ? "" : "s"}` : ""}${cp.resumed ? `; this job has been resumed ${cp.resumed} time${cp.resumed === 1 ? "" : "s"} since` : ""}.`,
  ];
  if (cp.request) lines.push(`What Michael asked for then: "${cp.request}"`);
  if (cp.jobName) lines.push(`Job: ${cp.jobName}${cp.jobId ? ` (${cp.jobId})` : ""}.`);
  if (cp.folder) lines.push(`Folder: ${cp.folder}. The work there is real and still there.`);
  if (cp.planId) lines.push(`Plan: ${cp.planId} (its steps are in OPEN PLANS above; continue from the first step not done and mark steps with plan(update)).`);
  if (cp.files?.length) lines.push(`Files you changed so far: ${cp.files.map((f) => `${f.path} (${f.kind}, +${f.added} −${f.removed})`).join("; ")}.`);
  if (cp.lastSteps?.length) lines.push(`Your last steps: ${cp.lastSteps.join(" | ")}.`);
  if (cp.summary) lines.push(`Your own closing words then (what was done, what was left):\n${cp.summary}`);
  if (cp.doneNote) lines.push(`The DONE CHECK under that reply said: ${cp.doneNote}`);
  lines.push(
    keepGoing
      ? `Michael has now said to keep going: that is his yes. Carry on from exactly where you stopped: read the files that exist before touching them, do not start over, do not recreate files, do not re-plan what is already planned. Finish what was left, test it, and deliver.${extended ? ` The plan's budget was extended by ${extended.minutes} minutes and ${extended.steps} steps.` : ""}`
      : "If Michael's new message is about this same work, carry on from exactly where you stopped (read the files that exist first; do not start over or recreate files). If it is about something else, do that instead and leave this work as it is.",
  );
  return lines.join("\n");
}

/** Michael said keep going: the plan gets more room. Returns what was added, or null when there is no such plan. */
export function extendPlanBudget(planId, extension = EXTENSION) {
  const p = planId ? getPlan(planId) : null;
  if (!p || p.status !== "open") return null;
  const b = { ...DEFAULT_BUDGET, ...(p.budget || {}) };
  p.budget = { ...b, minutes: b.minutes + extension.minutes, steps: b.steps + extension.steps };
  p.extended = (p.extended || 0) + 1;
  savePlan(p);
  return { ...extension, budget: p.budget, times: p.extended };
}

/** The short turn between two automatic windows: a written checkpoint, then on with the work. */
export function checkpointPrompt(window, total, stepsSoFar) {
  return [
    `Checkpoint from the chat system (not from Michael): you have used ${stepsSoFar} tool steps in this message; this is automatic continuation ${window} of ${total}, so the work does not stop here.`,
    "In at most four short lines, write: what is done, what is left, what failed (if anything), and the very next step. Then continue the work with your tools from that next step. Do not start over and do not repeat steps that already succeeded.",
  ].join("\n");
}

/** The live step line when a window is continued automatically. */
export const continueLine = (window, total, stepsSoFar) => `[checkpoint: ${stepsSoFar} tool steps used; continuing automatically (${window} of ${total})]`;
/** The live step line when a message picks up an open checkpoint. */
export const resumeLine = (cp, keepGoing) => `[resuming from the last stop (${WHY[cp.why] || cp.why})${cp.files?.length ? `; ${cp.files.length} file${cp.files.length === 1 ? "" : "s"} changed then` : ""}${keepGoing ? "; budget extended" : ""}]`;
