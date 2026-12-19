/**
 * Which model does which job, and what it costs (Michael, 2026-12-19: "reduce usage for Ollama", then "change Rick's model to
 * Qwen3-Coder"). Read from RICK_JOB_BUILDER_MODELS.json in the Hermes folder at the start of every build, so a model can be changed
 * (or put back) by editing one file, with no code change. A missing or broken file means the defaults: everything on gpt-oss:120b
 * in the cloud, exactly as before.
 *
 * Stages Rick asks the model about directly (the builder, Aider, is separate: `buildModel`):
 *   clarify = the questions before a build, plan = the spec and steps, review = the reviewer.
 * A stage may be routed to the 3090 (`backend: "local"`, over Tailscale). A local call that fails falls back to the cloud.
 */
import fs from "node:fs";
import path from "node:path";

export const STAGES = ["clarify", "plan", "review"] as const;
export type Stage = (typeof STAGES)[number];
export type StageRoute = { backend: "cloud" | "local"; model: string };
export type Price = { in: number; out: number; cachedIn?: number };

export type Routing = {
  /** The model Aider writes the code with (cloud). */
  buildModel: string;
  /** Aider edit format: "whole" rewrites whole files, "diff" sends only the changes (fewer output tokens). null = Aider's own choice. */
  editFormat: "whole" | "diff" | "udiff" | null;
  /** Edit format for a change to a project that already has files (a new project writes whole files either way, so only changes save tokens). null = use editFormat. */
  followupEditFormat: "whole" | "diff" | "udiff" | null;
  /** Minutes one build or repair turn may run before it is stopped (a bigger model is slower). */
  buildMaxMinutes: number;
  stages: Record<Stage, StageRoute>;
  /** Ollama on the 3090, reachable over Tailscale only. */
  localUrl: string;
  /** US dollars per million tokens, by model name, for the usage report. A model not listed is reported in tokens only. */
  prices: Record<string, Price>;
};

export const DEFAULT_MODEL = "gpt-oss:120b";
export const DEFAULT_LOCAL_URL = "http://100.66.64.8:11434";

export const ROUTING_DEFAULTS: Routing = {
  buildModel: DEFAULT_MODEL,
  editFormat: null,
  followupEditFormat: null,
  buildMaxMinutes: 10,
  stages: { clarify: { backend: "cloud", model: DEFAULT_MODEL }, plan: { backend: "cloud", model: DEFAULT_MODEL }, review: { backend: "cloud", model: DEFAULT_MODEL } },
  localUrl: DEFAULT_LOCAL_URL,
  // Ollama's pricing page (2026-12): gpt-oss:120b $0.15 in / $0.014 cached in / $0.60 out per million tokens.
  prices: { [DEFAULT_MODEL]: { in: 0.15, cachedIn: 0.014, out: 0.6 } },
};

const MODEL_NAME = /^[A-Za-z0-9][\w./:-]{0,80}$/;

export function hermesHomeDir(env: NodeJS.ProcessEnv = process.env): string {
  return env.HERMES_HOME || (env.LOCALAPPDATA ? path.join(env.LOCALAPPDATA, "hermes") : "");
}

function route(raw: unknown, d: StageRoute): StageRoute {
  const r = (raw ?? {}) as { backend?: unknown; model?: unknown };
  return { backend: r.backend === "local" ? "local" : "cloud", model: typeof r.model === "string" && MODEL_NAME.test(r.model) ? r.model : d.model };
}

/** Pure: turns the parsed file into a safe Routing (bad values fall back to the defaults). Exported for tests. */
export function parseRouting(raw: unknown): Routing {
  const d = ROUTING_DEFAULTS;
  const r = (raw ?? {}) as Record<string, unknown>;
  const stagesRaw = (r.stages ?? {}) as Record<string, unknown>;
  const prices: Record<string, Price> = { ...d.prices };
  for (const [name, p] of Object.entries((r.prices ?? {}) as Record<string, { in?: unknown; out?: unknown; cachedIn?: unknown }>)) {
    if (!MODEL_NAME.test(name) || typeof p?.in !== "number" || typeof p?.out !== "number" || p.in < 0 || p.out < 0) continue;
    prices[name] = { in: p.in, out: p.out, ...(typeof p.cachedIn === "number" && p.cachedIn >= 0 ? { cachedIn: p.cachedIn } : {}) };
  }
  const minutes = typeof r.buildMaxMinutes === "number" && r.buildMaxMinutes >= 2 && r.buildMaxMinutes <= 45 ? Math.floor(r.buildMaxMinutes) : d.buildMaxMinutes;
  return {
    buildModel: typeof r.buildModel === "string" && MODEL_NAME.test(r.buildModel) ? r.buildModel : d.buildModel,
    editFormat: r.editFormat === "whole" || r.editFormat === "diff" || r.editFormat === "udiff" ? r.editFormat : null,
    followupEditFormat: r.followupEditFormat === "whole" || r.followupEditFormat === "diff" || r.followupEditFormat === "udiff" ? r.followupEditFormat : null,
    buildMaxMinutes: minutes,
    stages: { clarify: route(stagesRaw.clarify, d.stages.clarify), plan: route(stagesRaw.plan, d.stages.plan), review: route(stagesRaw.review, d.stages.review) },
    // only an Ollama address on this PC or the Tailscale network: this file must never point a prompt at an unknown host
    localUrl: typeof r.localUrl === "string" && /^http:\/\/(100\.\d+\.\d+\.\d+|127\.0\.0\.1|localhost)(:\d+)?$/.test(r.localUrl) ? r.localUrl : d.localUrl,
    prices,
  };
}

/** Reads RICK_JOB_BUILDER_MODELS.json (or the file named by RICK_JOB_BUILDER_MODELS_FILE). Never throws. */
export function readRouting(env: NodeJS.ProcessEnv = process.env): Routing {
  const file = env.RICK_JOB_BUILDER_MODELS_FILE || (hermesHomeDir(env) ? path.join(hermesHomeDir(env), "RICK_JOB_BUILDER_MODELS.json") : "");
  if (!file) return ROUTING_DEFAULTS;
  try {
    return parseRouting(JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "")));
  } catch {
    return ROUTING_DEFAULTS;
  }
}

/** Dollars for one call, or null when the model's price is not known. */
export function costOf(prices: Record<string, Price>, model: string, promptTokens: number, completionTokens: number, cachedTokens = 0): number | null {
  const p = prices[model];
  if (!p) return null;
  const cached = Math.min(Math.max(cachedTokens, 0), promptTokens);
  return ((promptTokens - cached) * p.in + cached * (p.cachedIn ?? p.in) + completionTokens * p.out) / 1_000_000;
}
