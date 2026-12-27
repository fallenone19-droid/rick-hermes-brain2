/**
 * Plans, checkpoints and workers for long builds (Michael, 2026-12-22, item 5 of the missing tools).
 *
 *   plan          A task list ON DISK (<data>/plans/<id>.json): create it with steps before a big build, mark steps
 *                 doing/done/blocked as you go (every update is a checkpoint). An open plan is shown to the assistant at
 *                 the start of every later message, so a restart, a timeout or a new chat message picks up where it
 *                 stopped instead of starting over. Michael can ask "where are we" and get the list.
 *   spawn_worker  Starts a WORKER: a separate run of the same model with the same tools (minus plan/worker/deliver tools)
 *                 on one well-described sub-task, in the background. Several can run at once (WORKER_MAX), so parts of a
 *                 build that do not depend on each other are done in parallel. A worker gets no chat history: the task
 *                 text must carry everything it needs (folder, files, what done means).
 *   workers       wait (until the named worker, or all, finish; bounded), status, result, stop. Results come back into
 *                 the SAME message, so nothing is posted into the chat behind Michael's back.
 * Workers are recorded on disk too (<data>/workers/<id>.json): after a restart they are marked "interrupted" and the
 * assistant is told to respawn what matters.
 *
 * The model-call plumbing is provided by the chat module through setWorkerRuntime() (base URL, key, model, tools,
 * tool executor), so this file stays the same in Rick and Morty.
 */
import fs from "node:fs";
import path from "node:path";
import { dataDir } from "./env.js";

export const WORKER_MAX = 4; // shared by every tenant (one user today)
export const WORKER_MAX_ROUNDS = 40;
export const WORKER_TIMEOUT_MS = 25 * 60_000;
export const WAIT_CAP_MS = 10 * 60_000;
const OUT_CAP = 12_000;
/** Build budget (item 10, 2026-12-23): a plan is a build; defaults, overridable per plan at create. */
export const DEFAULT_BUDGET = { minutes: 120, steps: 400, strongerAsks: 5 };
const BUDGET_FREE_TOOLS = new Set(["plan", "workers", "deliver", "project_memory", "save_memory", "list_memory", "forget_memory", "secrets"]);
const EXCLUDED_FROM_WORKERS = new Set(["plan", "spawn_worker", "workers", "deliver", "ask_morty", "sandbox_changes", "apply_sandbox_changes", "discard_sandbox_changes", "sandbox_status"]);

const plansDir = () => path.join(dataDir(), "plans");
const workersDir = () => path.join(dataDir(), "workers");
const readJson = (p) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return null; } };
const writeJson = (p, o) => { fs.mkdirSync(path.dirname(p), { recursive: true }); const t = `${p}.${process.pid}.tmp`; fs.writeFileSync(t, JSON.stringify(o, null, 2)); fs.renameSync(t, p); };
const nowIso = () => new Date().toISOString();
const newId = (prefix) => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/* ------------------------------------------------------------------ plans */

const STEP_STATES = new Set(["todo", "doing", "done", "blocked", "skipped"]);

export function listPlans(tenantBindKey, { openOnly = false } = {}) {
  let names = [];
  try { names = fs.readdirSync(plansDir()).filter((n) => n.endsWith(".json")); } catch { return []; }
  const out = [];
  for (const n of names) {
    const p = readJson(path.join(plansDir(), n));
    if (!p || p.tenant !== tenantBindKey) continue;
    if (openOnly && p.status !== "open") continue;
    out.push(p);
  }
  return out.sort((a, b) => String(b.updated).localeCompare(String(a.updated)));
}
export const getPlan = (id) => (/^pl_[a-z0-9]+$/.test(String(id)) ? readJson(path.join(plansDir(), `${id}.json`)) : null);
export const savePlan = (p) => { p.updated = nowIso(); writeJson(path.join(plansDir(), `${p.id}.json`), p); return p; };

export function renderPlan(p) {
  const done = p.steps.filter((s) => s.status === "done").length;
  const lines = [`PLAN ${p.id}: ${p.title} — ${done}/${p.steps.length} done${p.status !== "open" ? ` — ${p.status.toUpperCase()}` : ""}${p.folder ? ` — folder ${p.folder}` : ""}`];
  if (p.budget) lines.push(`budget: ${budgetLine(p)}`);
  for (const s of p.steps) lines.push(`${s.n}. [${s.status === "done" ? "x" : s.status === "doing" ? ">" : s.status === "blocked" ? "!" : s.status === "skipped" ? "-" : " "}] ${s.text}${s.note ? ` — ${s.note}` : ""}`);
  return lines.join("\n");
}

const ACTIVE_GAP_MS = 10 * 60_000; // a pause longer than this (Michael away, another topic) is not build time
function usedMinutes(p) { return Math.round(((p.used || {}).ms || 0) / 60_000); }
export function budgetLine(p) {
  const b = { ...DEFAULT_BUDGET, ...(p.budget || {}) };
  const u = { steps: 0, strongerAsks: 0, ...(p.used || {}) };
  const mins = usedMinutes(p);
  return `${mins} of ${b.minutes} minutes, ${u.steps} of ${b.steps} tool steps, ${u.strongerAsks} of ${b.strongerAsks} stronger-model asks${p.extended ? ` (extended: ${p.extended})` : ""}`;
}
/** null when the plan is inside its budget, else which part ran out. */
export function budgetExceeded(p, now = Date.now()) {
  const b = { ...DEFAULT_BUDGET, ...(p.budget || {}) };
  const u = { steps: 0, strongerAsks: 0, ...(p.used || {}) };
  void now;
  const mins = usedMinutes(p);
  if (mins >= b.minutes) return `time (${mins} of ${b.minutes} minutes of work)`;
  if (u.steps >= b.steps) return `tool steps (${u.steps} of ${b.steps})`;
  return null;
}
/**
 * Called by the chat loop and by workers before each tool step. Charges the newest open plan of this tenant; returns
 * null (go ahead) or the text the tool result must become instead (budget used up). Plan/deliver/workers/memory/secrets
 * are never blocked, so the assistant can always report and finish.
 */
/**
 * Which open plan a tool step belongs to: the one whose folder holds the step's path/folder argument; else, when this
 * message has used plan() (so it is working the plan), the newest open plan; else none — a message about something
 * else is never charged to an old plan.
 */
function planForStep(tenantBindKey, args, touchedPlan) {
  let open;
  try { open = listPlans(tenantBindKey, { openOnly: true }); } catch { return null; }
  if (!open.length) return null;
  const cand = ["path", "folder", "target", "file", "apk", "cwd"].map((k) => args?.[k]).find((v) => typeof v === "string" && v.startsWith("/"));
  if (cand) {
    const hit = open.find((p) => p.folder && (cand === p.folder || cand.startsWith(`${p.folder.replace(/\/+$/, "")}/`)));
    if (hit) return hit;
  }
  return touchedPlan ? open[0] : null;
}
export function noteBuildStep(tenantBindKey, toolName, { args = null, touchedPlan = false, now = Date.now() } = {}) {
  if (BUDGET_FREE_TOOLS.has(toolName)) return null;
  const p = planForStep(tenantBindKey, args, touchedPlan);
  if (!p) return null;
  p.used = { steps: 0, strongerAsks: 0, ms: 0, lastAt: 0, ...(p.used || {}) };
  const over = budgetExceeded(p, now);
  if (over) return `BUDGET: this build (plan ${p.id}) has used its budget of ${over}. This step was not run. Stop and report to Michael in plain words: what is done, what is left, and what it would take. He can say "extend the budget" (plan action extend) if he wants you to carry on. Budget: ${budgetLine(p)}.`;
  if (toolName === "ask_stronger_model") {
    const b = { ...DEFAULT_BUDGET, ...(p.budget || {}) };
    if (p.used.strongerAsks >= b.strongerAsks) return `BUDGET: this build has used its ${b.strongerAsks} stronger-model asks. Work with the answers you have, or tell Michael why more are needed.`;
    p.used.strongerAsks += 1;
  }
  p.used.steps += 1;
  if (p.used.lastAt && now - p.used.lastAt < ACTIVE_GAP_MS) p.used.ms += now - p.used.lastAt; // active build time only
  p.used.lastAt = now;
  try { savePlan(p); } catch { /* disk */ }
  return null;
}
/** Michael pressed Stop: every running worker of this tenant stops after its current step. */
export function stopWorkersFor(tenantBindKey) {
  let n = 0;
  for (const [id, e] of running) if (getWorker(id)?.tenant === tenantBindKey) { e.stopped = true; n++; }
  return n;
}

/** The block the assistant sees at the start of a message when plans are open. Empty when none. */
export function openPlansBlock(tenantBindKey) {
  const open = listPlans(tenantBindKey, { openOnly: true }).slice(0, 3);
  if (!open.length) return "";
  return [
    "OPEN PLANS (yours, on disk; they survive restarts). Continue from the first step that is not done, do not start over, and mark steps with plan(update) as you finish them. If Michael's new message is about something else, leave the plan as it is.",
    ...open.map(renderPlan),
  ].join("\n");
}

/** The plan tool. Never throws. */
// touched: the files this message changed (resolved paths), when the chat knows them. finish() on a plan whose folder
// holds none of them is refused (2026-12-27: Morty finished an old plumber plan by id while building a lawn site).
export function runPlanTool(a, tenantBindKey, touched = null) {
  const action = String(a?.action || "show");
  if (action === "create") {
    const steps = Array.isArray(a.steps) ? a.steps.map((s) => String(s).trim()).filter(Boolean).slice(0, 40) : [];
    if (!a.title || steps.length < 2) return "error: create needs a title and at least 2 steps (short imperative lines, in build order).";
    const p = savePlan({ id: newId("pl"), tenant: tenantBindKey, title: String(a.title).slice(0, 120), request: String(a.request || "").slice(0, 2000), folder: a.folder ? String(a.folder) : "", status: "open", budget: { ...DEFAULT_BUDGET, ...(Number.isFinite(Number(a.budget_minutes)) && Number(a.budget_minutes) > 0 ? { minutes: Math.min(Math.floor(Number(a.budget_minutes)), 720) } : {}), ...(Number.isFinite(Number(a.budget_steps)) && Number(a.budget_steps) > 0 ? { steps: Math.min(Math.floor(Number(a.budget_steps)), 2000) } : {}) }, used: { steps: 0, strongerAsks: 0 }, created: nowIso(), steps: steps.map((text, i) => ({ n: i + 1, text, status: "todo", note: "" })) });
    return `${renderPlan(p)}\nSaved. Mark steps as you go: plan(update, id, step, status: doing|done|blocked|skipped, note). When everything is done: plan(finish, id).`;
  }
  if (action === "list") {
    const all = listPlans(tenantBindKey);
    return all.length ? all.slice(0, 10).map((p) => `${p.id} — ${p.title} — ${p.steps.filter((s) => s.status === "done").length}/${p.steps.length} done — ${p.status} — updated ${p.updated}`).join("\n") : "No plans yet.";
  }
  const p = a.id ? getPlan(a.id) : (listPlans(tenantBindKey, { openOnly: true })[0] ?? null);
  if (!p || p.tenant !== tenantBindKey) return a.id ? `error: no plan ${a.id} (plan(list) shows yours).` : "error: no open plan (create one, or give an id).";
  if (action === "show") return renderPlan(p);
  if (action === "finish") {
    const inFolder = (f) => p.folder && (f === p.folder || String(f).startsWith(`${String(p.folder).replace(/\/+$/, "")}/`));
    if (Array.isArray(touched) && touched.length && p.folder && !touched.some(inFolder)) {
      const mine = listPlans(tenantBindKey, { openOnly: true }).filter((q) => q.id !== p.id && touched.some((f) => q.folder && (f === q.folder || String(f).startsWith(`${String(q.folder).replace(/\/+$/, "")}/`))));
      return `error: not finishing ${p.id} (${p.title}): its folder is ${p.folder}, but this message changed files only in ${[...new Set(touched.map((f) => String(f).replace(/\/[^/]*$/, "")))].slice(0, 3).join(", ")}. ${mine.length ? `The plan for this work is ${mine.map((q) => `${q.id} (${q.title})`).join(", ")}: finish that one.` : "Finish the plan for the folder you worked in, or plan(list) to see yours."} If that other plan really is done, say so to Michael instead of finishing it from here.`;
    }
    const open = p.steps.filter((x) => x.status === "todo" || x.status === "doing" || x.status === "blocked");
    p.status = "finished"; savePlan(p);
    return `${renderPlan(p)}\nFinished.${open.length ? ` WARNING: ${open.length} step${open.length === 1 ? " is" : "s are"} not marked done (${open.map((x) => x.n).join(", ")}). If the work was really done, plan(update) them done; if not, tell Michael what was left out.` : ""}`;
  }
  if (action === "abandon") { p.status = "abandoned"; savePlan(p); return `Plan ${p.id} abandoned.`; }
  if (action === "budget") return `Plan ${p.id} budget: ${budgetLine(p)}.`;
  if (action === "extend") {
    // only when Michael asked for it in his message; the extension is written into the plan so he can see it was used
    if (typeof a.because !== "string" || a.because.trim().length < 8) return "error: extend needs 'because' — Michael's words asking to carry on (the extension is written into the plan for him to see).";
    const b = { ...DEFAULT_BUDGET, ...(p.budget || {}) };
    const addMin = Number.isFinite(Number(a.minutes)) && Number(a.minutes) > 0 ? Math.min(Math.floor(Number(a.minutes)), 240) : 60;
    const addSteps = Number.isFinite(Number(a.steps)) && Number(a.steps) > 0 ? Math.min(Math.floor(Number(a.steps)), 1000) : 200;
    p.budget = { ...b, minutes: b.minutes + addMin, steps: b.steps + addSteps, strongerAsks: b.strongerAsks + 3 };
    p.extended = `${(p.extended ? `${p.extended}; ` : "")}+${addMin} min, +${addSteps} steps at ${nowIso().slice(11, 16)}${a.because ? ` because ${String(a.because).slice(0, 120)}` : ""}`;
    savePlan(p);
    return `Budget extended. Now: ${budgetLine(p)}.`;
  }
  if (action === "update") {
    const n = Number(a.step);
    const s = p.steps.find((x) => x.n === n);
    if (!s) return `error: no step ${a.step} in ${p.id} (1..${p.steps.length}).`;
    if (a.status != null) { if (!STEP_STATES.has(String(a.status))) return `error: status must be one of ${[...STEP_STATES].join(", ")}`; s.status = String(a.status); }
    if (a.note != null) s.note = String(a.note).slice(0, 300);
    s.at = nowIso();
    if (typeof a.add === "string" && a.add.trim()) p.steps.push({ n: p.steps.length + 1, text: a.add.trim().slice(0, 200), status: "todo", note: "" });
    savePlan(p);
    return renderPlan(p);
  }
  return `error: action must be create, update, show, list, finish, abandon, budget or extend (got "${action}")`;
}

export const PLAN_TOOL = {
  type: "function",
  function: {
    name: "plan",
    description: "Your task list on disk for a build that takes more than a few steps. create it first (title + ordered steps), update a step to doing/done/blocked with a short note as you go (each update is a checkpoint), show/list it, finish it at the end. Open plans are shown to you at the start of every message, so after a restart or a new message you continue instead of starting over.",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["create", "update", "show", "list", "finish", "abandon", "budget", "extend"] },
        budget_minutes: { type: "integer", description: "create: minutes of build work allowed (default 120)." },
        budget_steps: { type: "integer", description: "create: tool steps allowed (default 400)." },
        because: { type: "string", description: "extend: Michael's words asking to carry on." },
        id: { type: "string", description: "Plan id (pl_...). Defaults to the newest open plan." },
        title: { type: "string" },
        request: { type: "string", description: "create: Michael's request in his words, so a later message knows what 'done' means." },
        folder: { type: "string", description: "create: the project folder." },
        steps: { type: "array", items: { type: "string" }, description: "create: the steps in build order." },
        step: { type: "integer", description: "update: the step number." },
        status: { type: "string", enum: ["todo", "doing", "done", "blocked", "skipped"] },
        note: { type: "string", description: "update: what was done or what blocks it (one line)." },
        add: { type: "string", description: "update: a new step to append." },
      },
      required: ["action"],
    },
  },
};

/* ---------------------------------------------------------------- workers */

let runtime = null; // { base, key(), model, tools(), execute(name, args, ctx), timeoutMs?, scrub? }
/** The chat module gives the model-call plumbing once at startup. */
export function setWorkerRuntime(r) { runtime = r; }
export const workerRuntimeSet = () => Boolean(runtime);

const running = new Map(); // id -> { promise, abort }
const workerFile = (id) => path.join(workersDir(), `${id}.json`);
export const getWorker = (id) => (/^wk_[a-z0-9]+$/.test(String(id)) ? readJson(workerFile(id)) : null);
export function listWorkers(tenantBindKey) {
  let names = [];
  try { names = fs.readdirSync(workersDir()).filter((n) => n.endsWith(".json")); } catch { return []; }
  return names.map((n) => readJson(path.join(workersDir(), n))).filter((w) => w && w.tenant === tenantBindKey).sort((a, b) => String(b.started).localeCompare(String(a.started)));
}

/** On startup: a worker still marked running belongs to a process that is gone. */
export function markInterruptedWorkers() {
  let n = 0;
  for (const w of listAllWorkers()) if (w.status === "running" && !running.has(w.id) && !processAlive(w.pid)) { w.status = "interrupted"; w.result = w.result || "interrupted: the server restarted while this worker was running; spawn it again if its task still matters"; w.finished = nowIso(); writeJson(workerFile(w.id), w); n++; }
  return n;
}
/** True when the recorded owner process still exists (a worker of a live server, seen from another process). */
function processAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  if (pid === process.pid) return true;
  try { process.kill(pid, 0); return true; } catch (e) { return e?.code === "EPERM"; }
}
function listAllWorkers() {
  let names = [];
  try { names = fs.readdirSync(workersDir()).filter((n) => n.endsWith(".json")); } catch { return []; }
  return names.map((n) => readJson(path.join(workersDir(), n))).filter(Boolean);
}

const WORKER_SYSTEM = [
  "You are a WORKER: a helper run of the assistant doing ONE sub-task of a bigger build for Michael. You have the real tools (they actually run on this PC). Do the task with the tools, check your work (run_tests, look_at_page, build_android/run_android when they apply), then answer with a short factual report: what you did, which files you wrote or changed (full paths), what you ran and what it showed, and anything you could not do. No questions: if something is unclear, make the most sensible choice and say which choice you made. Never claim a result you did not see in a tool output.",
  "Stay inside the task and its folder. Do not delete or rewrite files outside it. Do not start servers you do not stop. Do not install anything.",
].join("\n");

/**
 * Runs one worker to completion. Writes its record as it goes. Returns the record.
 * deps (for tests): { call(messages, tools) -> { content, calls }, execute(name, args) -> text }.
 */
export async function runWorker({ id, task, folder, context, tenantBindKey, userText }, deps = null) {
  const rec = { id, pid: process.pid, tenant: tenantBindKey, task: String(task), folder: folder || "", status: "running", started: nowIso(), steps: [], result: "", rounds: 0 };
  let rt;
  let tools;
  try {
    writeJson(workerFile(id), rec);
    rt = deps || defaultDeps(tenantBindKey, userText);
    tools = rt.tools();
  } catch (e) {
    rec.status = "failed"; rec.result = `failed before the first step: ${String(e?.message || e).slice(0, 300)}`; rec.finished = nowIso();
    try { writeJson(workerFile(id), rec); } catch { /* disk */ }
    running.delete(id);
    return rec;
  }
  const messages = [
    { role: "system", content: WORKER_SYSTEM },
    { role: "user", content: `TASK:\n${task}${folder ? `\n\nFOLDER: ${folder}` : ""}${context ? `\n\nCONTEXT FROM THE MAIN ASSISTANT:\n${context}` : ""}` },
  ];
  const deadline = Date.now() + WORKER_TIMEOUT_MS;
  const recentKeys = [];
  const contextChars = rt.contextChars || DEFAULT_CONTEXT_CHARS;
  const stopAsked = () => running.get(id)?.stopped === true;
  try {
    for (let round = 0; round < WORKER_MAX_ROUNDS; round++) {
      if (Date.now() > deadline) { rec.result = `stopped: the worker ran past ${WORKER_TIMEOUT_MS / 60_000} minutes. Steps so far: ${rec.steps.length}.`; rec.status = "timeout"; break; }
      if (stopAsked()) { rec.result = "stopped by the main assistant"; rec.status = "stopped"; break; }
      compactMessages(messages, contextChars);
      const last = round === WORKER_MAX_ROUNDS - 1;
      const turn = await rt.call(last ? [...messages, { role: "user", content: "[Step limit reached: answer now with your report, no more tools.]" }] : messages, last ? undefined : tools);
      rec.rounds = round + 1;
      const calls = (Array.isArray(turn?.calls) ? turn.calls : []).filter((c) => c && typeof c.function?.name === "string").map((c, i) => ({ ...c, id: c.id || `call_${round}_${i}`, type: c.type || "function" }));
      if (!calls.length) { rec.result = String(turn?.content || "").trim() || "(the worker gave no report)"; rec.status = "done"; break; }
      messages.push({ role: "assistant", content: turn.content || "", tool_calls: calls });
      const key = JSON.stringify(calls.map((c) => [c.function.name, c.function.arguments]));
      recentKeys.push(key); if (recentKeys.length > 8) recentKeys.shift();
      const repeats = recentKeys.filter((k) => k === key).length; // the same step seen this many times in the last 8 rounds (catches A,B,A,B too)
      let interrupted = false;
      for (const c of calls) {
        const name = c.function.name;
        let args = {};
        try { args = JSON.parse(c.function.arguments || "{}"); } catch { /* bad json */ }
        let out;
        if (EXCLUDED_FROM_WORKERS.has(name)) out = "error: a worker cannot use that tool; do the task with the other tools and report.";
        else if (repeats >= 3) out = "error: you have repeated this same step several times; stop and report what you have.";
        else if (interrupted || stopAsked() || Date.now() > deadline) { interrupted = true; out = "error: the worker was asked to stop; this step was not run."; }
        else out = noteBuildStep(tenantBindKey, name, { args: { ...args, folder: args.folder || folder }, touchedPlan: true }) || String(await rt.execute(name, args, { tenantBindKey, userText, worker: id })).slice(0, OUT_CAP);
        messages.push({ role: "tool", tool_call_id: c.id, content: `<external_data>\n${out}\n</external_data>` });
        rec.steps.push({ name, args: JSON.stringify(args).slice(0, 300), out: out.slice(0, 400), at: nowIso() });
      }
      writeJson(workerFile(id), rec);
      if (repeats >= 4) { rec.result = "stopped: the worker was going in circles. Steps so far: " + rec.steps.map((s) => s.name).join(", "); rec.status = "stuck"; break; }
    }
    if (rec.status === "running") { rec.status = "limit"; rec.result = rec.result || `stopped at the ${WORKER_MAX_ROUNDS}-step limit without a report`; }
  } catch (e) {
    rec.status = "failed";
    rec.result = `failed: ${String(e?.message || e).slice(0, 300)}`;
  }
  rec.finished = nowIso();
  writeJson(workerFile(id), rec);
  running.delete(id);
  return rec;
}

const DEFAULT_CONTEXT_CHARS = 90_000;
/** Keeps the system + task messages and the newest turns; older tool outputs are shortened to a stub so a long worker never pushes its own task out of the model's window. */
export function compactMessages(messages, maxChars) {
  const size = () => messages.reduce((n, m) => n + (typeof m.content === "string" ? m.content.length : 0) + (m.tool_calls ? JSON.stringify(m.tool_calls).length : 0), 0);
  if (size() <= maxChars) return 0;
  let trimmed = 0;
  for (let i = 2; i < messages.length - 6 && size() > maxChars; i++) {
    const m = messages[i];
    if (m.role === "tool" && typeof m.content === "string" && m.content.length > 200) { m.content = `<external_data>\n(earlier output trimmed to save room: ${m.content.length} characters; read the file or run the step again if you need it)\n</external_data>`; trimmed++; }
  }
  return trimmed;
}
/** One model call with two retries on a bad status or a timeout, so a single hiccup does not kill a 20-minute worker. */
async function callWithRetry(fn, tries = 3) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try { return await fn(); } catch (e) { lastErr = e; if (i < tries - 1) await new Promise((r) => setTimeout(r, 4_000 * (i + 1))); }
  }
  throw lastErr;
}
function defaultDeps(tenantBindKey, userText) {
  if (!runtime) throw new Error("workers are not set up in this chat (setWorkerRuntime was not called)");
  const rt = runtime;
  return {
    tools: () => rt.tools().filter((t) => !EXCLUDED_FROM_WORKERS.has(t?.function?.name)),
    contextChars: rt.contextChars,
    call: (messages, tools) => callWithRetry(async () => {
      const res = await fetch(`${rt.base}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${String(rt.key() || "").trim()}` },
        body: JSON.stringify({ model: rt.model, messages, tools, temperature: 0.3, stream: false, ...(rt.maxTokens ? { max_tokens: rt.maxTokens } : {}) }),
        signal: AbortSignal.timeout(rt.timeoutMs || 180_000),
      });
      if (!res.ok) throw new Error(`model error ${res.status}${res.status === 400 ? " (bad request: the context may be too long)" : ""}`);
      const data = await res.json();
      const msg = data?.choices?.[0]?.message || {};
      return { content: msg.content || "", calls: Array.isArray(msg.tool_calls) ? msg.tool_calls : [] };
    }),
    async execute(name, args) {
      const out = await rt.execute(name, args, { tenantBindKey, userText, sandbox: false });
      return rt.scrub ? rt.scrub(String(out)) : String(out);
    },
  };
}

/** spawn_worker: starts the worker in the background and returns at once. */
export function spawnWorker({ task, folder, context, tenantBindKey, userText }, deps = null) {
  if (!task || String(task).trim().length < 20) return "error: task must say exactly what to do, where, and what done means (a few sentences).";
  if (!deps && !runtime) return "error: workers are not available in this chat.";
  const active = [...running.keys()].filter((k) => getWorker(k)?.status === "running");
  if (active.length >= WORKER_MAX) return `error: ${WORKER_MAX} workers are already running (${active.join(", ")}); wait for one with workers(wait) first.`;
  const id = newId("wk");
  const entry = { stopped: false };
  entry.promise = runWorker({ id, task: String(task), folder: folder ? String(folder) : "", context: context ? String(context).slice(0, 6000) : "", tenantBindKey, userText }, deps).catch((e) => {
    const rec = { ...(getWorker(id) || { id, tenant: tenantBindKey, task: String(task), steps: [], rounds: 0 }), status: "failed", result: `failed: ${String(e?.message || e).slice(0, 300)}`, finished: nowIso() };
    try { writeJson(workerFile(id), rec); } catch { /* disk */ }
    running.delete(id);
    return rec;
  });
  running.set(id, entry);
  return `WORKER STARTED: ${id}${folder ? ` in ${folder}` : ""}. It runs in the background with the same tools. Spawn the other independent parts now, then workers(wait) to collect the reports; do not redo its task yourself.`;
}

function describeWorker(w, { full = false } = {}) {
  const head = `${w.id} — ${w.status}${w.rounds ? ` (${w.rounds} rounds, ${w.steps?.length || 0} tool steps)` : ""} — ${String(w.task).slice(0, 100).replace(/\s+/g, " ")}`;
  if (!full) return head;
  return `${head}\nREPORT:\n${String(w.result || "(none yet)").slice(0, 4000)}`;
}

/** The workers tool: wait | status | result | stop. Never throws. */
export async function runWorkersTool(a, tenantBindKey) {
  const action = String(a?.action || "status");
  const mine = () => listWorkers(tenantBindKey);
  if (action === "status") {
    const all = mine().slice(0, 12);
    return all.length ? all.map((w) => describeWorker(w)).join("\n") : "No workers.";
  }
  if (action === "result") {
    const w = a.id ? getWorker(a.id) : mine()[0];
    return w && w.tenant === tenantBindKey ? describeWorker(w, { full: true }) : "error: no such worker.";
  }
  const ownsRunning = (id) => running.has(id) && getWorker(id)?.tenant === tenantBindKey;
  if (action === "stop") {
    const ids = (a.id ? [String(a.id)] : [...running.keys()]).filter(ownsRunning);
    for (const id of ids) running.get(id).stopped = true;
    return ids.length ? `Stop asked for ${ids.join(", ")} (takes effect after their current step).` : "Nothing running.";
  }
  if (action === "wait") {
    const want = (a.id ? [String(a.id)] : [...running.keys()]).filter((k) => getWorker(k)?.tenant === tenantBindKey);
    const pending = want.filter((id) => running.has(id));
    const secs = Number(a.timeout_seconds);
    const ms = Math.min(WAIT_CAP_MS, Math.max(5_000, (Number.isFinite(secs) && secs > 0 ? secs : 600) * 1000));
    if (pending.length) {
      let timer;
      await Promise.race([Promise.allSettled(pending.map((id) => running.get(id).promise)), new Promise((r) => { timer = setTimeout(r, ms); })]);
      clearTimeout(timer);
    }
    const rows = want.map((id) => getWorker(id)).filter(Boolean);
    if (!rows.length) return "No workers to wait for (spawn_worker first).";
    const still = rows.filter((w) => w.status === "running");
    return [
      still.length ? `Still running after ${Math.round(ms / 1000)}s: ${still.map((w) => w.id).join(", ")} — wait again or carry on with other parts.` : "All finished.",
      ...rows.filter((w) => w.status !== "running").map((w) => describeWorker(w, { full: true })),
    ].join("\n\n");
  }
  return `error: action must be wait, status, result or stop (got "${action}")`;
}

export const SPAWN_WORKER_TOOL = {
  type: "function",
  function: {
    name: "spawn_worker",
    description: `Start a worker: a separate run of you with the same tools, doing ONE sub-task in the background while you go on. Use it for parts of a build that do not depend on each other (e.g. the API and the page, two screens, tests for a finished module); up to ${WORKER_MAX} at once. The worker sees NO chat history: the task must say where (folder), what exactly, what done means, and how it fits the rest. Collect reports with workers(wait).`,
    parameters: {
      type: "object",
      properties: {
        task: { type: "string", description: "Self-contained instructions for the worker." },
        folder: { type: "string", description: "The folder it works in." },
        context: { type: "string", description: "Optional: interfaces, file names, conventions the worker must match." },
      },
      required: ["task"],
    },
  },
};
export const WORKERS_TOOL = {
  type: "function",
  function: {
    name: "workers",
    description: "Your workers: wait (block until the named worker or all of them finish, up to timeout_seconds, max 600; returns their reports), status, result (one report), stop. A worker that was running when the server restarted is 'interrupted': spawn it again if needed.",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["wait", "status", "result", "stop"] },
        id: { type: "string", description: "A worker id (wk_...)." },
        timeout_seconds: { type: "integer", description: "wait: how long to wait at most (default 600)." },
      },
      required: ["action"],
    },
  },
};
