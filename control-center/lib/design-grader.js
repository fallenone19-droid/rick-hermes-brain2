/**
 * The cloud critic for the polish pass (Michael, 2026-12-30: "route only the polish question to a cloud vision model;
 * log cost per look").
 *
 * The first look stays on the 3090's qwen3-vl:8b: it reads a page well enough for the plain question, and the page's
 * own measurements (lib/design-lint.js) decide dots, cut-off text, contrast and alignment. The one POLISH question per
 * look ("what separates this from an A?") is where the small model's opinions were noise — spacing, pill colours,
 * sizes, different on every look of the same unchanged page — so that question, and only that one, goes to a
 * stronger cloud vision model.
 *   Rick:  direct, his Ollama cloud key, model DESIGN_GRADER_MODEL (default RICK_STRONGER_MODEL, glm-5.4, which is
 *          vision-capable on ollama.com). The key never leaves his process.
 *   Morty: through Rick's loopback POST /api/internal/grade-design (the ask-model token in Rick's data folder).
 * Cost per look: every call is a row in model_escalations (caller "design-grader:<who>", model, prompt and completion
 * tokens; Ollama cloud is a subscription, so tokens and seconds are the cost). The stronger-model budget does NOT
 * count these rows; the grader has its own cap, DESIGN_GRADER_DAILY_CALLS (default 150 looks a day, UTC; 0 = off).
 * The DESIGN CHECK head names the grader, its tokens and seconds and the day's total; the design log has the numbers.
 * CHAT_POLISH_GRADER=local keeps the whole check on the 3090. Any failure falls back to the local model: a look is
 * never lost to the cloud.
 */
import fs from "node:fs";
import { getDbInternal } from "./db.js";
import { ledgerRecord, ledgerFinish } from "./stronger-model.js";

const TIMEOUT_MS = 120_000;
const MAX_TOKENS = 3000;
export const GRADER_CALLER = "design-grader";

let runtime = null;
/** Rick: { kind: "direct", base, key: () => string, model, fetch?, timeoutMs? }. Morty: { kind: "rick", url, tokenFile, fetch? }. */
export function setDesignGraderRuntime(r) { runtime = r; }
export function getDesignGraderRuntime() { return runtime; }
export const graderEnabled = (env = process.env) => !/^(local|0|off)$/i.test(String(env.CHAT_POLISH_GRADER || "").trim());
export function graderDailyCap(env = process.env) {
  const raw = String(env.DESIGN_GRADER_DAILY_CALLS ?? "").trim();
  if (raw === "") return 150;
  const v = Number(raw);
  return Number.isFinite(v) && v >= 0 ? Math.floor(v) : 150;
}

const dayStart = (now) => `${now.toISOString().slice(0, 10)}T00:00:00.000Z`;
/** Today's cloud looks on this side's ledger: { calls, tokens }. */
export function graderUsageToday(now = new Date()) {
  const r = getDbInternal().prepare("SELECT COUNT(*) AS calls, COALESCE(SUM(prompt_tokens + completion_tokens), 0) AS tokens FROM model_escalations WHERE at >= ? AND caller LIKE ? AND (ok = 1 OR error = 'pending')").get(dayStart(now), `${GRADER_CALLER}%`);
  return { calls: r.calls, tokens: r.tokens };
}
export const fmtTokens = (n) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n || 0));
/** "glm-5.4 cloud, 1.9k tokens, 7 s; today 12 looks, 21.4k tokens" — the cost line for the DESIGN CHECK head (no parentheses: the head's regex). */
export function costLine(g) {
  const today = g?.today ? `; today ${g.today.calls} look${g.today.calls === 1 ? "" : "s"}, ${fmtTokens(g.today.tokens)} tokens` : "";
  return `${g.model} cloud, ${fmtTokens((g.promptTokens || 0) + (g.completionTokens || 0))} tokens, ${Math.round((g.ms || 0) / 1000)} s${today}`;
}


/**
 * Rick's side (also Rick's loopback route for Morty). png: Buffer of the screenshot; prompt: the polish question.
 * Never throws: { text, model, promptTokens, completionTokens, ms, today } or { error, model?, ms? }.
 */
export async function gradeDirect({ png, prompt, who = "self", tenantBindKey = "", note = "", now = new Date(), env = process.env }, rt = runtime) {
  if (!rt || rt.kind !== "direct") return { error: "the cloud critic is not configured on this side" };
  const key = typeof rt.key === "function" ? rt.key() : rt.key;
  if (!key) return { error: "no OLLAMA_API_KEY in this process" };
  if (!Buffer.isBuffer(png) || !png.length || !String(prompt || "").trim()) return { error: "nothing to grade" };
  const cap = graderDailyCap(env);
  if (cap === 0) return { error: "cloud critic switched off (DESIGN_GRADER_DAILY_CALLS=0)" };
  const u = graderUsageToday(now);
  if (u.calls >= cap) return { error: `today's ${cap} cloud looks are used up (DESIGN_GRADER_DAILY_CALLS raises it)` };
  const estimate = Math.ceil(String(prompt).length / 4) + 1200; // the picture is about a thousand tokens on these models
  const id = ledgerRecord({ tenantBindKey, caller: `${GRADER_CALLER}:${who}`, at: now.toISOString(), model: rt.model, question: `polish look ${String(note || "").slice(0, 200)}`.trim(), promptTokens: estimate, completionTokens: 0, ok: false, error: "pending" });
  const t0 = Date.now();
  try {
    // Ollama's native chat API (ollama.com serves it for cloud models too), not the OpenAI-style one: it takes `think:false`,
    // and through /v1 glm-5.4 spent the whole answer reasoning and printed nothing (seen 12-30, 15 s a look, both devices).
    const root = String(rt.base).replace(/\/+$/, "").replace(/\/v1$/, "");
    const headers = { "content-type": "application/json", authorization: `Bearer ${String(key).trim()}` };
    const user = { role: "user", content: String(prompt), images: [png.toString("base64")] };
    const post = (messages) => (rt.fetch || fetch)(`${root}/api/chat`, { method: "POST", headers, body: JSON.stringify({ model: rt.model, stream: false, think: false, options: { num_predict: MAX_TOKENS, temperature: 0 }, messages }), signal: AbortSignal.timeout(rt.timeoutMs || TIMEOUT_MS) });
    const usage = { p: 0, c: 0 };
    const take = (data) => { usage.p += data?.prompt_eval_count || 0; usage.c += data?.eval_count || 0; return String(data?.message?.content || "").trim(); };
    let res = await post([user]);
    let data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(`${rt.model} answered ${res.status}${data?.error ? `: ${String(data.error?.message || data.error).slice(0, 120)}` : ""}`);
    let text = take(data);
    const thought = !!data?.message?.thinking;
    if (!text) {
      // it thought instead of answering: prefill the answer, as the local route does, so the first token is already the verdict
      res = await post([user, { role: "assistant", content: '{"grade":"' }]);
      data = await res.json().catch(() => null);
      if (res.ok) { const tail = take(data); if (tail) text = tail.startsWith('{"grade":"') ? tail : `{"grade":"${tail}`; }
    }
    if (!text) throw new Error(thought ? `${rt.model} only reasoned, no answer` : `${rt.model} answered with nothing`);
    const promptTokens = usage.p || estimate;
    const completionTokens = usage.c || Math.ceil(text.length / 4);
    ledgerFinish(id, { ok: true, promptTokens, completionTokens });
    return { text, model: rt.model, promptTokens, completionTokens, ms: Date.now() - t0, today: graderUsageToday(now) };
  } catch (e) {
    const error = String(e?.name === "TimeoutError" ? `${rt.model} timed out` : e?.message || e).slice(0, 160);
    ledgerFinish(id, { ok: false, error });
    return { error, model: rt.model, ms: Date.now() - t0 };
  }
}

/** Morty's side: Rick's loopback route grades; Rick's key, Rick's ledger, Rick's cap. */
async function gradeViaRick({ png, prompt, who = "morty", note = "" }, rt) {
  let token;
  try { token = fs.readFileSync(rt.tokenFile, "utf8").trim(); } catch { return { error: "Rick's internal token file isn't there (is his server running?)" }; }
  if (!token) return { error: "Rick's internal token file is empty" };
  const t0 = Date.now();
  try {
    const res = await (rt.fetch || fetch)(`${String(rt.url).replace(/\/$/, "")}/api/internal/grade-design`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-internal-token": token },
      body: JSON.stringify({ png: png.toString("base64"), prompt, who, note }),
      signal: AbortSignal.timeout(TIMEOUT_MS + 10_000),
    });
    const body = await res.json().catch(() => null);
    if (res.status === 403) return { error: "Rick refused the token (HTTP 403); restart Morty so he reads Rick's current token" };
    if (res.status === 404) return { error: "Rick has no grade-design route (an older Rick is running)" };
    if (!res.ok || !body) return { error: `Rick answered ${res.status}${body?.error ? ` (${body.error})` : ""}` };
    if (!body.ok) return { error: body.error || "Rick failed without a reason" };
    return { text: String(body.text || ""), model: String(body.model || ""), promptTokens: body.promptTokens || 0, completionTokens: body.completionTokens || 0, ms: body.ms ?? Date.now() - t0, today: body.today };
  } catch (e) {
    return { error: `couldn't reach Rick (${String(e?.message || e).slice(0, 100)})` };
  }
}

/** What designCheck calls. null when no cloud critic is set up here (the local model answers then). Never throws. */
export async function gradeWithCloud(args, rt = runtime) {
  if (!rt) return null;
  try { return rt.kind === "rick" ? await gradeViaRick(args, rt) : await gradeDirect(args, rt); } catch (e) { return { error: String(e?.message || e).slice(0, 160) }; }
}
