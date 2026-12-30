/**
 * ask_stronger_model (Michael, 2026-12-23, item 9 of the missing tools). Shared by Rick and Morty.
 *
 * When the assistant is stuck — a bug that survived two honest tries, a design call, a check of finished work before
 * deliver — it can put the question to a stronger model, once, and get a plain answer back (no tools on that side).
 *   Rick:  his own Ollama cloud key, model RICK_STRONGER_MODEL (default glm-5.4); the key never leaves his process.
 *   Morty: through Rick's loopback route POST /api/internal/ask-model (shared token in Rick's data/internal-token.txt),
 *          so Rick's key stays in Rick's process and Rick's budget counts Morty's asks too.
 * Budget (per process, per UTC day; env overrides): STRONGER_MODEL_DAILY_CALLS (20), STRONGER_MODEL_DAILY_TOKENS
 * (300k prompt+completion), and at most 6 asks in any 10 minutes so a loop cannot burn the day in one message.
 * Every ask is a row in model_escalations (migration 018), which is also the budget ledger. Secret files are refused;
 * question, context and attached files are blanked for key-looking values before they leave.
 */
import fs from "node:fs";
import path from "node:path";
import { getDbInternal } from "./db.js";
import { newId } from "./security.js";
import { blankSecrets, isSecretName } from "./code-tools.js";

const QUESTION_MAX = 8_000;
const CONTEXT_MAX = 40_000;
const FILES_MAX_TOTAL = 60_000;
const FILE_MAX = 25_000;
const ANSWER_MAX_TOKENS = 4_000;
const TIMEOUT_MS = 240_000;
const BURST_WINDOW_MS = 10 * 60_000;
const BURST_MAX = 6;

let runtime = null;
/**
 * Rick: { kind: "direct", base, key: () => string, model, fetch? }
 * Morty: { kind: "rick", url, tokenFile, fetch? }  (asks Rick's route; Rick picks the model)
 */
export function setStrongerRuntime(r) { runtime = r; }
export function getStrongerRuntime() { return runtime; }

export function budgetLimits(env = process.env) {
  // "0" switches the tool off; non-numeric or negative → default
  const n = (k, d) => { const raw = String(env[k] ?? "").trim(); if (raw === "") return d; const v = Number(raw); return Number.isFinite(v) && v >= 0 ? Math.floor(v) : d; };
  return { dailyCalls: n("STRONGER_MODEL_DAILY_CALLS", 20), dailyTokens: n("STRONGER_MODEL_DAILY_TOKENS", 300_000) };
}
/** Rough token count for a prompt we are about to send (4 chars per token), used to refuse before paying. */
export const estimateTokens = (chars) => Math.ceil(chars / 4);

function dayStart(now) { return `${now.toISOString().slice(0, 10)}T00:00:00.000Z`; }

/** Today's use so far: calls, tokens, and how many in the last ten minutes. */
export function usageToday(now = new Date()) {
  const db = getDbInternal();
  // ok=1 answered; error='pending' is an ask in flight (reserved so parallel callers cannot all pass the check at once)
  // the design grader's looks (lib/design-grader.js, caller "design-grader:…") share the ledger but have their own cap
  const day = db.prepare("SELECT COUNT(*) AS calls, COALESCE(SUM(prompt_tokens + completion_tokens), 0) AS tokens FROM model_escalations WHERE at >= ? AND (ok = 1 OR error = 'pending') AND caller NOT LIKE 'design-grader%'").get(dayStart(now));
  // bounded at `now` on both sides: "the last ten minutes" of a pinned clock must not count rows stamped later by the real one (the budget test flaked after noon UTC, 12-30)
  const burst = db.prepare("SELECT COUNT(*) AS n FROM model_escalations WHERE at >= ? AND at <= ? AND caller NOT LIKE 'design-grader%'").get(new Date(now.getTime() - BURST_WINDOW_MS).toISOString(), now.toISOString()).n;
  return { calls: day.calls, tokens: day.tokens, burst };
}

/** null when an ask may go ahead, else the plain reason it may not. */
export function budgetCheck(now = new Date(), env = process.env, aboutToSpend = 0) {
  const lim = budgetLimits(env);
  if (lim.dailyCalls === 0) return "not asked: the stronger model is switched off (STRONGER_MODEL_DAILY_CALLS=0).";
  const u = usageToday(now);
  if (u.burst >= BURST_MAX) return `not asked: ${BURST_MAX} asks in the last ten minutes already. Work with the answers you have; ask again later if still stuck.`;
  if (u.calls >= lim.dailyCalls) return `not asked: today's budget of ${lim.dailyCalls} asks to the stronger model is used up (resets at midnight UTC). If this is important, tell Michael — STRONGER_MODEL_DAILY_CALLS raises it.`;
  if (u.tokens + aboutToSpend > lim.dailyTokens) return `not asked: today's token budget for the stronger model (${lim.dailyTokens.toLocaleString()}) is used up (resets at midnight UTC). Tell Michael if more is needed — STRONGER_MODEL_DAILY_TOKENS raises it.`;
  return null;
}

export function budgetText(now = new Date(), env = process.env) {
  const lim = budgetLimits(env);
  const u = usageToday(now);
  const rows = getDbInternal().prepare("SELECT at, caller, model, ok, prompt_tokens, completion_tokens, substr(question, 1, 90) AS q FROM model_escalations WHERE at >= ? AND caller NOT LIKE 'design-grader%' ORDER BY at DESC LIMIT 10").all(dayStart(now));
  return [
    `Stronger model today (UTC): ${u.calls} of ${lim.dailyCalls} asks, ${u.tokens.toLocaleString()} of ${lim.dailyTokens.toLocaleString()} tokens; ${u.burst} in the last ten minutes (max ${BURST_MAX}).`,
    ...rows.map((r) => `- ${r.at.slice(11, 16)} ${r.caller} → ${r.model}${r.ok ? ` (${r.prompt_tokens + r.completion_tokens} tokens)` : " FAILED"}: ${r.q}`),
  ].join("\n");
}

/** One ledger row (also used by lib/design-grader.js for the cloud critic's looks). */
export function ledgerRecord(row) { return record(row); }
export function ledgerFinish(id, r) { return finish(id, r); }
function record(row) {
  const id = newId("esc");
  getDbInternal().prepare("INSERT INTO model_escalations (escalation_id, tenant_bind_key, caller, at, model, question, prompt_tokens, completion_tokens, ok, error) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .run(id, row.tenantBindKey || "", row.caller || "", row.at, row.model || "", row.question.slice(0, 2000), row.promptTokens || 0, row.completionTokens || 0, row.ok ? 1 : 0, row.error ? String(row.error).slice(0, 300) : null);
  return id;
}
/** Budget check + reservation in one transaction: concurrent asks cannot all slip under the cap. */
function reserve(row, env, estimate) {
  // synchronous check + insert: nothing can interleave inside one JS turn, so parallel asks see each other's reservation
  const over = budgetCheck(new Date(row.at), env, estimate);
  if (over) return { over };
  return { id: record({ ...row, promptTokens: estimate, completionTokens: 0, ok: false, error: "pending" }) };
}
function finish(id, { ok, promptTokens, completionTokens, error }) {
  getDbInternal().prepare("UPDATE model_escalations SET ok = ?, prompt_tokens = ?, completion_tokens = ?, error = ? WHERE escalation_id = ?").run(ok ? 1 : 0, promptTokens || 0, completionTokens || 0, error ? String(error).slice(0, 300) : null, id);
}

/** Attached files as one text block; secret files and missing files are named, never read. */
export function readAttachments(files, resolvePath = (p) => p, secretReason = null) {
  const out = [];
  let total = 0;
  for (const raw of (Array.isArray(files) ? files : []).slice(0, 8)) {
    let p = resolvePath(String(raw));
    try { p = fs.realpathSync(p); } catch { /* checked below */ }
    if (/^\/(proc|sys|dev)(\/|$)/.test(p)) { out.push(`--- ${raw}: not attached (a running program's state, not a project file)`); continue; }
    const why = isSecretName(p) || isSecretName(String(raw)) ? "secret file" : secretReason ? secretReason(p) : "";
    if (why) { out.push(`--- ${raw}: not attached (${why})`); continue; }
    try {
      const st = fs.statSync(p);
      if (!st.isFile()) { out.push(`--- ${raw}: not a file`); continue; }
      const buf = fs.readFileSync(p);
      if (buf.subarray(0, 8192).includes(0)) { out.push(`--- ${raw}: not attached (binary file)`); continue; }
      let text = buf.toString("utf8");
      if (text.length > FILE_MAX) text = `${text.slice(0, FILE_MAX)}\n... (cut at ${FILE_MAX} characters)`;
      if (total + text.length > FILES_MAX_TOTAL) { out.push(`--- ${raw}: not attached (attachments already at ${FILES_MAX_TOTAL} characters)`); continue; }
      total += text.length;
      out.push(`--- ${raw} (${path.extname(p).slice(1) || "text"})\n${text}`);
    } catch (e) {
      out.push(`--- ${raw}: could not read (${String(e.code || e.message).slice(0, 60)})`);
    }
  }
  return blankSecrets(out.join("\n\n"));
}

const SYSTEM = "You are a senior engineer helping another AI assistant that got stuck while building software for its owner, Michael. Answer the question directly and concretely: name the likely cause, give the exact change or decision, and say what to check to confirm it. Plain words, short paragraphs, code only where it is the answer. If the question cannot be answered from what is given, say exactly what is missing. You have no tools and cannot run anything; do not pretend to.";

/** Builds the messages for a direct call. Exported for tests and for Rick's route. */
export function buildAskMessages({ question, context, attachments }) {
  const parts = [`QUESTION:\n${question}`];
  if (context) parts.push(`CONTEXT (code, errors, what was tried):\n${context}`);
  if (attachments) parts.push(`FILES:\n${attachments}`);
  return [{ role: "system", content: SYSTEM }, { role: "user", content: parts.join("\n\n") }];
}

/** One non-streaming chat completion against an OpenAI-style endpoint. Returns { text, promptTokens, completionTokens }. */
export async function callModelOnce({ base, key, model, messages, fetchFn = fetch, maxTokens = ANSWER_MAX_TOKENS, timeoutMs = TIMEOUT_MS }) {
  const res = await fetchFn(`${String(base).replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${String(key).trim()}` },
    body: JSON.stringify({ model, messages, temperature: 0.2, max_tokens: maxTokens, stream: false }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = await res.json().catch(() => null);
  const errText = data?.error?.message || (typeof data?.error === "string" ? data.error : "");
  if (!res.ok) throw new Error(`the model endpoint answered ${res.status}${errText ? `: ${String(errText).slice(0, 160)}` : ""}`);
  const msg = data?.choices?.[0]?.message;
  const content = Array.isArray(msg?.content) ? msg.content.map((p) => (typeof p === "string" ? p : p?.text || "")).join("") : msg?.content;
  const reasoning = msg?.reasoning || msg?.reasoning_content;
  const text = String(content || "").trim() || (reasoning ? `(the model only reasoned, no final answer)\n${String(reasoning).slice(0, 2000)}` : "");
  if (!text) throw new Error("the model answered with nothing");
  return { text, promptTokens: data?.usage?.prompt_tokens || 0, completionTokens: data?.usage?.completion_tokens || 0 };
}

/**
 * Shared core used by Rick's tool handler AND Rick's loopback route (caller "morty"). Checks the budget, calls the model,
 * records the row. Never throws; returns the answer text or an "error:"/"not asked:" line.
 */
export async function askDirect({ question, context = "", attachments = "", caller, tenantBindKey, now = new Date(), env = process.env }, rt = runtime) {
  if (!rt || rt.kind !== "direct") return "error: the stronger model is not configured on this side.";
  const key = typeof rt.key === "function" ? rt.key() : rt.key;
  if (!key) return "error: the stronger model needs OLLAMA_API_KEY in this process; it is not set.";
  const q = blankSecrets(String(question || "").trim().slice(0, QUESTION_MAX));
  const c = blankSecrets(String(context || "").slice(0, CONTEXT_MAX));
  const att = blankSecrets(String(attachments || "").slice(0, FILES_MAX_TOTAL + 2_000));
  const messages = buildAskMessages({ question: q, context: c, attachments: att });
  const estimate = estimateTokens(messages.reduce((n, m) => n + m.content.length, 0)) + ANSWER_MAX_TOKENS / 4;
  const at = now.toISOString();
  const r0 = reserve({ tenantBindKey, caller, at, model: rt.model, question: q }, env, estimate);
  if (r0.over) return r0.over;
  try {
    const r = await callModelOnce({ base: rt.base, key, model: rt.model, messages, fetchFn: rt.fetch || fetch });
    // when the endpoint sends no usage, keep the estimate so the token budget still fills
    finish(r0.id, { ok: true, promptTokens: r.promptTokens || estimate, completionTokens: r.completionTokens || estimateTokens(r.text.length) });
    const u = usageToday(now);
    const lim = budgetLimits(env);
    return `${rt.model} answered:\n\n${r.text}\n\n(stronger-model budget today: ${u.calls} of ${lim.dailyCalls} asks)`;
  } catch (e) {
    finish(r0.id, { ok: false, error: e.message });
    return `error: could not ask ${rt.model} (${String(e.message).slice(0, 200)})`;
  }
}

/** Morty's side: the question goes to Rick's loopback route; Rick's process holds the key and the budget. */
async function askViaRick({ question, context, attachments, caller }, rt) {
  let token;
  try { token = fs.readFileSync(rt.tokenFile, "utf8").trim(); } catch { return "error: can't reach Rick for the stronger model — his internal token file isn't there (is his server running?)."; }
  if (!token) return "error: Rick's internal token file is empty.";
  try {
    const res = await (rt.fetch || fetch)(`${rt.url.replace(/\/$/, "")}/api/internal/ask-model`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-internal-token": token },
      body: JSON.stringify({ question, context, attachments, caller }),
      signal: AbortSignal.timeout(TIMEOUT_MS + 10_000),
    });
    const body = await res.json().catch(() => null);
    if (res.status === 403) return "error: Rick refused the token (HTTP 403); restart Morty so he reads Rick's current token.";
    if (!res.ok || !body) return `error: Rick answered ${res.status}${body?.error ? ` (${body.error})` : ""}`;
    return body.ok ? String(body.answer || "") : `error: ${body.error || "Rick failed without a reason"}`;
  } catch (e) {
    return `error: couldn't reach Rick for the stronger model (${String(e.message).slice(0, 120)}); is his server running?`;
  }
}

/** The tool handler. ctx: { tenantBindKey, resolvePath?, caller? }. Never throws. */
export async function runAskStrongerModel(a, ctx = {}) { // ctx: { tenantBindKey, caller, resolvePath?, secretReason? }
  try {
    if (String(a?.action || "ask") === "budget") {
      if (runtime?.kind === "rick") return "The budget lives on Rick's side (he holds the key); it is shown after each answer.";
      return budgetText();
    }
    const question = String(a?.question || "").trim();
    if (!question) return "error: question is required — say what you are stuck on, what you tried, and what you expected.";
    const attachments = readAttachments(a?.files, ctx.resolvePath, ctx.secretReason || null);
    const args = { question, context: String(a?.context || ""), attachments, caller: ctx.caller || "self", tenantBindKey: ctx.tenantBindKey, ...(ctx.now ? { now: ctx.now } : {}) }; // ctx.now: tests pin the clock
    if (!runtime) return "error: the stronger model is not configured.";
    return runtime.kind === "rick" ? await askViaRick(args, runtime) : await askDirect(args, runtime);
  } catch (e) {
    return `error: ${String(e?.message || e).slice(0, 200)}`;
  }
}

export const ASK_STRONGER_MODEL_TOOL = {
  type: "function",
  function: {
    name: "ask_stronger_model",
    description: "Put a hard question to a stronger (and costlier) model and get a plain answer back. Use it when you are genuinely stuck: a bug that survived two honest attempts, a design decision you are unsure of, or a second opinion on finished work before you deliver. Give the whole picture: the question, what you tried, the exact error, and the files involved (files are attached by path; secret files are never sent). It cannot run anything. There is a daily budget; when it is used up the tool says so. action 'budget' shows today's use. Tell Michael when an answer came from it.",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["ask", "budget"] },
        question: { type: "string", description: "The question, with what you expected and what happened" },
        context: { type: "string", description: "Code, error output, what was tried (up to 40k characters)" },
        files: { type: "array", items: { type: "string" }, description: "Paths of files to attach (up to 8, 25k characters each)" },
      },
      required: ["question"],
    },
  },
};
