/**
 * The build pipeline (Michael, 2026-12-18: "he needs the framework, the pipeline, the steps"). A chat build used to be one
 * model pass: request in, files out. A real program needs steps around that pass, so a NEW project now goes through:
 *   1. PLAN   : the model turns the request into a short spec, the assumptions it had to make, what kind of project it is
 *               and 1 to MAX_STEPS build steps (a small app is one step). Written to PLAN.md by the HOST.
 *   2. BUILD  : each step is its own build turn (own tests, repair turns and answer checks, exactly as before), told the spec,
 *               the plan and the one step to do now. A step that fails stops the build and says which step.
 *   3. REVIEW : a second, separate model call that only reads (request, spec, files, what the checks said) and lists concrete
 *               defects. Major ones get ONE fix turn (with the usual repair turns); there is no review loop.
 * The planner and reviewer talk to the model from the host (never from the box); the builder is unchanged. Planning and
 * review are extras: if either fails (no answer, bad JSON) the build carries on as a plain one-step build.
 */
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import path from "node:path";
import { androidBuildAvailable, seedAndroidTemplate, wantsAndroid } from "../rick-android/android";
import { ANDROID_OPTIONAL_LIBRARIES, ANDROID_TEMPLATE_LIBRARIES } from "../rick-android/template";
import { partsNote, pickRecipes } from "../rick-android/recipes";
import { personsWords } from "./clarify";
import { runAcceptance, type AcceptanceResult } from "./acceptance";
import { focusFilesFor, JOB_BUILDER_MODEL, listProjectFilesForChat, runBuildTurnWithRepair, type BuildTurnResult, type ProjectKind, type RunBuildTurnOpts } from "./builder";
import { PROJECT_MEMORY_FILE } from "./project-memory";
import { readRouting, type Routing, type Stage } from "./routing";
import { logUsage, usageFromBody } from "./usage";

export const PLAN_FILE = "PLAN.md";
export const PIPELINE_MAX_STEPS = 4;
const REVIEW_MAX_FILE_BYTES = 12_000;
const REVIEW_MAX_TOTAL_BYTES = 60_000;

/** One model call with a system and a user message, returning the text. Injectable so tests never touch the network. */
export type Ask = (system: string, user: string, stage?: Stage) => Promise<string>;

export function cloudAsk(apiKey: string, o: { model?: string; timeoutMs?: number } = {}): Ask {
  const key = apiKey.trim();
  return (system, user, stage) =>
    new Promise((resolve, reject) => {
      if (!key) return reject(new Error("no API key"));
      const model = o.model ?? JOB_BUILDER_MODEL;
      const body = JSON.stringify({ model, stream: false, temperature: 0.2, messages: [{ role: "system", content: system }, { role: "user", content: user }] });
      const req = https.request(
        { host: "ollama.com", port: 443, method: "POST", path: "/v1/chat/completions", headers: { "content-type": "application/json", "content-length": Buffer.byteLength(body), authorization: `Bearer ${key}` }, timeout: o.timeoutMs ?? 180_000 },
        (res) => {
          const chunks: Buffer[] = [];
          res.on("data", (c: Buffer) => chunks.push(c));
          res.on("end", () => {
            try {
              if ((res.statusCode ?? 0) >= 400) return reject(new Error(`model server answered ${res.statusCode}`));
              const raw = Buffer.concat(chunks).toString("utf8");
              const j = JSON.parse(raw) as { choices?: Array<{ message?: { content?: string } }> };
              const text = j.choices?.[0]?.message?.content;
              const u = usageFromBody(raw);
              logUsage({ stage: stage ?? "ask", backend: "cloud", model, promptTokens: u?.promptTokens ?? Math.ceil((system.length + user.length) / 4), completionTokens: u?.completionTokens ?? Math.ceil((text ?? "").length / 4), ...(u?.cachedTokens !== undefined ? { cachedTokens: u.cachedTokens } : {}), ...(u ? {} : { estimated: true }) });
              if (!text) return reject(new Error("model sent no text"));
              resolve(text);
            } catch (e) {
              reject(e instanceof Error ? e : new Error(String(e)));
            }
          });
        },
      );
      req.on("timeout", () => req.destroy(new Error("model call timed out")));
      req.on("error", reject);
      req.end(body);
    });
}

/** The same call against Ollama on the 3090 (plain http over Tailscale). Short connect time: a switched-off 3090 must not hold a build up. */
export function localAsk(baseUrl: string, model: string, o: { timeoutMs?: number } = {}): Ask {
  const u = new URL(baseUrl);
  return (system, user, stage) =>
    new Promise((resolve, reject) => {
      const body = JSON.stringify({ model, stream: false, temperature: 0.2, messages: [{ role: "system", content: system }, { role: "user", content: user }] });
      const req = http.request(
        { host: u.hostname, port: u.port || 80, method: "POST", path: "/v1/chat/completions", headers: { "content-type": "application/json", "content-length": Buffer.byteLength(body) }, timeout: o.timeoutMs ?? 240_000 },
        (res) => {
          const chunks: Buffer[] = [];
          res.on("data", (c: Buffer) => chunks.push(c));
          res.on("end", () => {
            try {
              if ((res.statusCode ?? 0) >= 400) return reject(new Error(`local model server answered ${res.statusCode}`));
              const raw = Buffer.concat(chunks).toString("utf8");
              const text = (JSON.parse(raw) as { choices?: Array<{ message?: { content?: string } }> }).choices?.[0]?.message?.content;
              const usage = usageFromBody(raw);
              logUsage({ stage: stage ?? "ask", backend: "local", model, promptTokens: usage?.promptTokens ?? Math.ceil((system.length + user.length) / 4), completionTokens: usage?.completionTokens ?? Math.ceil((text ?? "").length / 4), ...(usage ? {} : { estimated: true }) });
              if (!text) return reject(new Error("local model sent no text"));
              resolve(text);
            } catch (e) {
              reject(e instanceof Error ? e : new Error(String(e)));
            }
          });
        },
      );
      req.setTimeout(o.timeoutMs ?? 240_000, () => req.destroy(new Error("local model call timed out")));
      // a 3090 that is off or asleep answers nothing: give up after 5 s of connecting and let the caller fall back to the cloud
      req.on("socket", (sock) => {
        const t = setTimeout(() => req.destroy(new Error("3090 not reachable")), 5000);
        sock.once("connect", () => clearTimeout(t));
        sock.once("close", () => clearTimeout(t));
      });
      req.on("error", reject);
      req.end(body);
    });
}

/**
 * The model call the pipeline uses: each stage goes where RICK_JOB_BUILDER_MODELS.json says (the 3090 or the cloud, which model),
 * every call is counted in the token log, and a failed 3090 call is repeated in the cloud so a switched-off GPU never stops a build.
 */
export function routedAsk(apiKey: string, routing: Routing = readRouting(), deps: { local?: typeof localAsk; cloud?: typeof cloudAsk } = {}): Ask {
  const local = deps.local ?? localAsk;
  const cloud = deps.cloud ?? cloudAsk;
  return async (system, user, stage) => {
    const r = stage ? routing.stages[stage] : { backend: "cloud" as const, model: routing.stages.plan.model };
    if (r.backend === "local") {
      try {
        return await local(routing.localUrl, r.model)(system, user, stage);
      } catch {
        /* fall back to the cloud below */
      }
    }
    return cloud(apiKey, { model: r.backend === "cloud" ? r.model : JOB_BUILDER_MODEL })(system, user, stage);
  };
}

export type Plan = {
  kind: ProjectKind;
  /** One or two sentences: what is being built. */
  summary: string;
  /** What it must do, as checkable statements. */
  requirements: string[];
  /** Things the request left open that the planner decided for the user. Shown to the user so they can say "no, I wanted X". */
  assumptions: string[];
  steps: Array<{ title: string; instruction: string }>;
};

const PLAN_SYSTEM =
  "You are the planner for a coding agent that builds small programs with no network. Read the user's request and answer with ONE JSON object and nothing else:\n" +
  '{"kind":"web"|"code","summary":"...","requirements":["..."],"assumptions":["..."],"steps":[{"title":"...","instruction":"..."}]}\n' +
  'kind: "web" = something a person opens and clicks (a web page/app); "code" = functions, a library or a command-line tool with no page. ' +
  "requirements: 3 to 10 short, testable statements of what it must do, including edge cases the request implies. " +
  "assumptions: every choice you had to make because the request was vague (names, features, look); at most 6; empty if none. " +
  `steps: the build order. A small program is ONE step. Use 2 to ${PIPELINE_MAX_STEPS} steps only when it clearly has separate parts (for example: data and logic first, then the screen, then extra features); each step must leave the project working and tested. ` +
  "Each step's instruction says exactly what to build in that step, in the user's own words and ids where they gave any. Never invent features the user did not ask for.";

const REVIEW_SYSTEM =
  "You are a strict code reviewer for a program built by an agent. You are given the user's request, the spec, the files, and what the automatic checks said. " +
  "Find real defects only: behaviour that contradicts the request or spec, edge cases that would give wrong results, features that are missing, code that cannot work. " +
  "Do not comment on style, naming or things the request did not ask for. Answer with ONE JSON object and nothing else:\n" +
  '{"verdict":"ok"|"fix","defects":[{"severity":"major"|"minor","what":"...","fix":"..."}]}\n' +
  'Use "fix" only if there is at least one major defect. A major defect is one the user would notice as wrong or missing. At most 6 defects.';

/** Pulls the first JSON object out of model text (it may be fenced or have words around it). Null if none parses. */
export function extractJson(text: string): unknown | null {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  const cands = [fenced?.[1], text].filter((x): x is string => Boolean(x));
  for (const c of cands) {
    const start = c.indexOf("{");
    const end = c.lastIndexOf("}");
    if (start < 0 || end <= start) continue;
    try {
      return JSON.parse(c.slice(start, end + 1));
    } catch {
      /* try the next candidate */
    }
  }
  return null;
}

const strs = (v: unknown, max: number, len: number): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim().length > 0).map((x) => x.replace(/\s+/g, " ").trim().slice(0, len)).slice(0, max) : [];

/** Validates what the planner said. Null when it is not usable (the build then runs as one plain step). */
export function parsePlan(text: string): Plan | null {
  const j = extractJson(text) as Record<string, unknown> | null;
  if (!j || typeof j !== "object") return null;
  const rawSteps = Array.isArray(j.steps) ? j.steps : [];
  const steps = rawSteps
    .map((s) => (s && typeof s === "object" ? (s as Record<string, unknown>) : null))
    .filter((s): s is Record<string, unknown> => Boolean(s) && typeof s!.instruction === "string" && String(s!.instruction).trim().length > 0)
    .slice(0, PIPELINE_MAX_STEPS)
    .map((s, i) => ({ title: typeof s.title === "string" && s.title.trim() ? s.title.trim().slice(0, 80) : `Step ${i + 1}`, instruction: String(s.instruction).trim().slice(0, 2000) }));
  if (!steps.length) return null;
  return {
    kind: j.kind === "code" ? "code" : j.kind === "android" ? "android" : "web",
    summary: typeof j.summary === "string" ? j.summary.trim().slice(0, 400) : "",
    requirements: strs(j.requirements, 10, 300),
    assumptions: strs(j.assumptions, 6, 300),
    steps,
  };
}

const PLAN_ANDROID_NOTE =
  "\n\nThis request is for an ANDROID app. Set kind to \"android\". It is built in Kotlin with Jetpack Compose on a ready starter project that has NO network: the only libraries that exist are " +
  `${ANDROID_TEMPLATE_LIBRARIES.join(", ")}, plus these on request: ${ANDROID_OPTIONAL_LIBRARIES.map((l) => `${l.name} (${l.use})`).join("; ")}. Plan only features that need nothing else (no Hilt, no Retrofit, no Firebase, no icons-extended). ` +
  "Keep the real logic in plain Kotlin functions that unit tests can check, and the screens in Compose.";

export async function planBuild(request: string, ask: Ask, o: { android?: boolean } = {}): Promise<Plan | null> {
  try {
    const plan = parsePlan(await ask(PLAN_SYSTEM + (o.android ? PLAN_ANDROID_NOTE : ""), `The user's request:\n\n${request}`, "plan"));
    return plan && o.android ? { ...plan, kind: "android" } : plan;
  } catch {
    return null;
  }
}

export function renderPlan(request: string, plan: Plan): string {
  const list = (xs: string[]) => (xs.length ? xs.map((x) => `- ${x}`).join("\n") : "- (none)");
  return [
    "# Plan", "", "## Request", request.trim(), "", "## What is being built", plan.summary || "(no summary)", "",
    `## Kind\n${plan.kind}`, "", "## Requirements", list(plan.requirements), "", "## Assumptions made for you", list(plan.assumptions), "",
    "## Build steps", plan.steps.map((s, i) => `${i + 1}. **${s.title}**: ${s.instruction}`).join("\n"), "",
  ].join("\n");
}

/** The instruction one build step gets: the request, the spec, the whole plan, and the one thing to do now. */
export function stepInstruction(request: string, plan: Plan, index: number): string {
  const s = plan.steps[index]!;
  const total = plan.steps.length;
  const req = plan.requirements.length ? `\n\nThe finished program must satisfy:\n${plan.requirements.map((r) => `- ${r}`).join("\n")}` : "";
  if (total === 1) return `${request.trim()}${req}`;
  return (
    `${request.trim()}${req}\n\nThis is built in ${total} steps: ${plan.steps.map((x, i) => `${i + 1}) ${x.title}`).join("; ")}.\n` +
    `Do ONLY step ${index + 1} now: ${s.instruction}\nKeep it working and tested at the end of this step; do not build the later steps yet.`
  );
}

export type ReviewDefect = { severity: "major" | "minor"; what: string; fix: string };
export type Review = { verdict: "ok" | "fix"; defects: ReviewDefect[] };

export function parseReview(text: string): Review | null {
  const j = extractJson(text) as Record<string, unknown> | null;
  if (!j || typeof j !== "object") return null;
  const defects = (Array.isArray(j.defects) ? j.defects : [])
    .map((d) => (d && typeof d === "object" ? (d as Record<string, unknown>) : null))
    .filter((d): d is Record<string, unknown> => Boolean(d) && typeof d!.what === "string")
    .slice(0, 6)
    .map((d) => ({ severity: d.severity === "major" ? ("major" as const) : ("minor" as const), what: String(d.what).trim().slice(0, 400), fix: typeof d.fix === "string" ? d.fix.trim().slice(0, 400) : "" }));
  // The verdict is derived from the defects, never taken on trust: "fix" only when a major one is actually listed.
  return { verdict: defects.some((d) => d.severity === "major") ? "fix" : "ok", defects };
}

function filesForReview(repoPath: string): string {
  let total = 0;
  const parts: string[] = [];
  for (const f of listProjectFilesForChat(repoPath)) {
    if (f === PLAN_FILE || f === PROJECT_MEMORY_FILE || f === "README.md" || f === "acceptance.json") continue;
    let text: string;
    try {
      text = fs.readFileSync(path.join(repoPath, f), "utf8");
    } catch {
      continue;
    }
    const clipped = text.length > REVIEW_MAX_FILE_BYTES ? `${text.slice(0, REVIEW_MAX_FILE_BYTES)}\n/* ...cut... */` : text;
    if (total + clipped.length > REVIEW_MAX_TOTAL_BYTES) break;
    total += clipped.length;
    parts.push(`=== ${f} ===\n${clipped}`);
  }
  return parts.join("\n\n");
}

function checksLine(r: Extract<BuildTurnResult, { ok: true }>): string {
  const t = r.testsPassed === true ? `the builder's own tests pass (${r.testCmd})` : r.testsPassed === false ? "the builder's own tests FAIL" : "there are no automated tests";
  const a = r.acceptance;
  const ac = !a ? "" : a.status === "passed" ? `; its answer checks pass (${a.cases.length})` : a.status === "failed" ? "; its answer checks FAIL" : "";
  return t + ac;
}

/** Added to the reviewer's rules for an Android app: the look counts as part of "works" (the person is going to hold it in their hand). */
export const REVIEW_ANDROID_NOTE =
  "\n\nThis is an ANDROID app and its look is part of the review. Also report as MAJOR any of: a screen that is not built from the design kit in AppTheme.kt (AppTheme, AppScaffold, AppCard, SectionTitle, EmptyState) or uses hard-coded colors instead of MaterialTheme.colorScheme; " +
  "a list or main screen with no padding or spacing (plain Text lines stacked edge to edge); no empty state for a list that can be empty; a screen that adds things but has no clear add button; tap targets that are tiny; " +
  "AppPreview() missing, empty, or not drawing the SAME main screen with realistic sample data (it must not use a database, ViewModel or Context); the app still named \"App\" with the default icon colors when the request names a product. A bare, unstyled screen is a major defect even if it works.";

function isAndroidProject(repoPath: string): boolean {
  return fs.existsSync(path.join(repoPath, "app", "build.gradle.kts")) && fs.existsSync(path.join(repoPath, "settings.gradle.kts"));
}

export async function reviewBuild(o: { repoPath: string; request: string; plan: Plan | null; result: Extract<BuildTurnResult, { ok: true }>; ask: Ask }): Promise<Review | null> {
  try {
    const spec = o.plan ? `Spec:\n${o.plan.requirements.map((r) => `- ${r}`).join("\n")}\n\n` : "";
    const files = filesForReview(o.repoPath);
    if (!files) return null;
    return parseReview(await o.ask(REVIEW_SYSTEM + (isAndroidProject(o.repoPath) ? REVIEW_ANDROID_NOTE : ""), `The user's request:\n${o.request.trim()}\n\n${spec}What the automatic checks said: ${checksLine(o.result)}.\n\nThe files:\n\n${files}`, "review"));
  } catch {
    return null;
  }
}

export function reviewFixInstruction(review: Review): string {
  const major = review.defects.filter((d) => d.severity === "major");
  return (
    "A reviewer read your work and found these problems. Fix each one, keep everything else working, keep the tests and acceptance checks passing, and update them if the behaviour changes:\n" +
    major.map((d, i) => `${i + 1}. ${d.what}${d.fix ? ` (suggested fix: ${d.fix})` : ""}`).join("\n")
  );
}

/** What an already-started project is: the Android starter's files mean android; otherwise whatever the caller said. */
export function detectProjectKind(repoPath: string): ProjectKind | null {
  return fs.existsSync(path.join(repoPath, "app", "build.gradle.kts")) && fs.existsSync(path.join(repoPath, "settings.gradle.kts")) ? "android" : null;
}

export type PipelineInfo = {
  planned: boolean;
  kind: ProjectKind;
  steps: number;
  assumptions: string[];
  reviewed: boolean;
  defectsFound: number;
  majorDefects: number;
  fixTurn: boolean;
  /** The fix turn ran AND its result builds/passes; false when it failed outright or its checks still fail. */
  fixApplied: boolean;
  /** Set when the build stopped part-way: which step and why. */
  stoppedAt?: string;
};

export type PipelineResult = { result: BuildTurnResult; pipeline: PipelineInfo };

function merge(prev: Extract<BuildTurnResult, { ok: true }> | null, next: Extract<BuildTurnResult, { ok: true }>): Extract<BuildTurnResult, { ok: true }> {
  if (!prev) return next;
  const byPath = new Map(prev.filesChanged.map((f) => [f.path, f]));
  for (const f of next.filesChanged) {
    const before = byPath.get(f.path);
    byPath.set(f.path, before?.status === "A" && f.status === "M" ? before : f);
  }
  return { ...next, filesChanged: [...byPath.values()], addedLines: prev.addedLines + next.addedLines, commitSha: next.commitSha ?? prev.commitSha, repairTurns: (prev.repairTurns ?? 0) + (next.repairTurns ?? 0) };
}

export async function runPipeline(
  opts: RunBuildTurnOpts,
  deps: { ask: Ask; build?: typeof runBuildTurnWithRepair; checkAcceptance?: (repoPath: string) => AcceptanceResult; androidAvailable?: () => boolean } = { ask: routedAsk(process.env.OLLAMA_API_KEY ?? "") },
): Promise<PipelineResult> {
  const build = deps.build ?? runBuildTurnWithRepair;
  const check = deps.checkAcceptance ?? runAcceptance;
  const request = opts.instruction;
  // A project that already has files is a follow-up change: no new plan (the notes and files carry the context); still reviewed.
  const existing = listProjectFilesForChat(opts.repoPath).some((f) => f !== "README.md" && f !== PROJECT_MEMORY_FILE && f !== PLAN_FILE);
  const androidOk = (deps.androidAvailable ?? androidBuildAvailable)();
  const androidNew = !existing && androidOk && wantsAndroid(request);
  const plan = existing ? null : await planBuild(request, deps.ask, { android: androidNew });
  // Ready-made parts (charts, tabs, reminders...) for the features the request and the answers name; the model is told to use them.
  const recipes = androidNew ? pickRecipes(personsWords(request)) : [];
  if (androidNew) seedAndroidTemplate(opts.repoPath, { recipes });
  const parts = partsNote(recipes);
  const info: PipelineInfo = { planned: Boolean(plan), kind: plan?.kind ?? "web", steps: plan?.steps.length ?? 1, assumptions: plan?.assumptions ?? [], reviewed: false, defectsFound: 0, majorDefects: 0, fixTurn: false, fixApplied: false };
  if (plan) fs.writeFileSync(path.join(opts.repoPath, PLAN_FILE), renderPlan(request, plan), "utf8");
  const kind: ProjectKind | undefined = androidNew ? "android" : existing ? detectProjectKind(opts.repoPath) ?? opts.kind : plan?.kind ?? opts.kind;
  if (androidNew) info.kind = "android";

  let acc: Extract<BuildTurnResult, { ok: true }> | null = null;
  const total = plan?.steps.length ?? 1;
  for (let i = 0; i < total; i++) {
    const instruction = (plan ? stepInstruction(request, plan, i) : request) + parts;
    const r = await build({ ...opts, instruction, kind }, undefined, check);
    if (!r.ok) {
      info.stoppedAt = `step ${i + 1} of ${total}${plan ? ` (${plan.steps[i]!.title})` : ""}: ${r.refusalReason}`;
      // Work from earlier steps is kept (each step is its own commit); report the failure of this one.
      return { result: acc ? { ...acc, acceptance: acc.acceptance } : r, pipeline: info };
    }
    acc = merge(acc, r);
    // a step whose own checks fail after its repair turns ends the build there, honestly, instead of stacking more on a broken base
    if (r.testsPassed === false || r.acceptance?.status === "failed") {
      info.stoppedAt = `step ${i + 1} of ${total}: its checks still fail after the repair turns`;
      return { result: acc, pipeline: info };
    }
  }
  if (!acc) return { result: { ok: false, refusalReason: "error" as never, detail: "the pipeline built nothing" }, pipeline: info };

  const review = await reviewBuild({ repoPath: opts.repoPath, request, plan, result: acc, ask: deps.ask });
  if (review) {
    info.reviewed = true;
    info.defectsFound = review.defects.length;
    info.majorDefects = review.defects.filter((d) => d.severity === "major").length;
    if (review.verdict === "fix") {
      info.fixTurn = true;
      const fixText = reviewFixInstruction(review);
      const fix = await build({ ...opts, instruction: fixText, kind, stage: "review-fix", focusFiles: focusFilesFor(listProjectFilesForChat(opts.repoPath), fixText) }, undefined, check);
      // A fix turn that fails outright must not throw away the working build before it.
      if (fix.ok) {
        acc = merge(acc, fix);
        info.fixApplied = fix.testsPassed !== false && fix.acceptance?.status !== "failed";
      }
    }
  }
  return { result: acc, pipeline: info };
}

/** One plain sentence about what the pipeline did, for the chat reply. */
export function describePipeline(p: PipelineInfo | undefined): string {
  if (!p) return "";
  const bits: string[] = [];
  if (p.planned) bits.push(`planned it as ${p.steps} step${p.steps === 1 ? "" : "s"}`);
  if (p.reviewed) bits.push(p.fixTurn ? `a reviewer found ${p.majorDefects} real problem${p.majorDefects === 1 ? "" : "s"} and I ${p.fixApplied ? "fixed " + (p.majorDefects === 1 ? "it" : "them") : "tried to fix " + (p.majorDefects === 1 ? "it" : "them") + " but the fix did not build or pass its checks"}` : p.defectsFound ? "a reviewer found only minor points" : "a reviewer found no problems");
  let s = bits.length ? ` I ${bits.join("; ")}.` : "";
  if (p.assumptions.length) s += ` Things I assumed, tell me if wrong: ${p.assumptions.join("; ")}.`;
  if (p.stoppedAt) s += ` I stopped at ${p.stoppedAt}.`;
  return s;
}
