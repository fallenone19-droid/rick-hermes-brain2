/**
 * The Supervisor (OpenAI review) is needed to publish any gate. Scheduled passes do not run
 * through an interactive shell, so OPENAI_API_KEY (exported by ~/.bashrc) was absent there and
 * every gate failed as "NO_GATE:BLOCK_OR_ESCALATE", which looks like a verdict but was not one.
 *
 * - loadSupervisorKey: loads ONLY OPENAI_API_KEY (and OPENAI_REVIEW_MODEL) from a small set of
 *   files, the same pattern as CURSOR_API_KEY. The value is never returned or logged.
 * - classifySupervisorResult: tells "unavailable" (no key, network, quota: retry later) apart
 *   from a real verdict (BLOCK/ESCALATE/REVISE: needs Michael).
 */
import fs from "node:fs";
import path from "node:path";

export const SUPERVISOR_BACKOFF_MS = 30 * 60 * 1000;
const WANTED = ["OPENAI_API_KEY", "OPENAI_REVIEW_MODEL"] as const;

export function supervisorEnvFiles(env: NodeJS.ProcessEnv, hermesHome: string): string[] {
  return [
    env.RICK_OPENAI_ENV_FILE || "",
    path.join(env.HOME || "/home/omni", ".config", "rick", "openai.env"),
    path.join(hermesHome, ".env"),
  ].filter(Boolean);
}

/** Parses only the wanted names. Accepts `NAME=v`, `export NAME=v`, quotes. */
export function parseSupervisorEnv(text: string): Partial<Record<(typeof WANTED)[number], string>> {
  const out: Partial<Record<(typeof WANTED)[number], string>> = {};
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!m || !(WANTED as readonly string[]).includes(m[1]!)) continue;
    const value = m[2]!.replace(/^["']|["']$/g, "");
    if (value) out[m[1] as (typeof WANTED)[number]] = value;
  }
  return out;
}

/** Sets OPENAI_API_KEY in env when it is missing. Returns where it came from (never the value). */
export function loadSupervisorKey(
  env: NodeJS.ProcessEnv,
  hermesHome: string,
  read: (file: string) => string | null = (file) => {
    try {
      return fs.readFileSync(file, "utf8");
    } catch {
      return null;
    }
  },
): "env" | "file" | "missing" {
  if (String(env.OPENAI_API_KEY || "").trim()) return "env";
  for (const file of supervisorEnvFiles(env, hermesHome)) {
    const text = read(file);
    if (text == null) continue;
    const found = parseSupervisorEnv(text);
    if (found.OPENAI_API_KEY) {
      env.OPENAI_API_KEY = found.OPENAI_API_KEY;
      if (found.OPENAI_REVIEW_MODEL && !env.OPENAI_REVIEW_MODEL) env.OPENAI_REVIEW_MODEL = found.OPENAI_REVIEW_MODEL;
      return "file";
    }
  }
  return "missing";
}

export type SupervisorReviewLike = {
  decision?: string;
  summary?: string;
  reviewId?: string;
  issues?: Array<{ code?: string; message?: string }>;
} | null | undefined;

export type SupervisorOutcome =
  | { kind: "unavailable"; reason: string }
  | { kind: "verdict"; decision: string; summary: string }
  | { kind: "none" };

export function classifySupervisorResult(review: SupervisorReviewLike): SupervisorOutcome {
  if (!review) return { kind: "none" };
  const unavailable =
    String(review.reviewId || "").startsWith("unavail_") ||
    (review.issues || []).some((i) => i.code === "OPENAI_SUPERVISOR_UNAVAILABLE") ||
    /supervisor unavailable/i.test(String(review.summary || ""));
  if (unavailable) {
    const msg = (review.issues || []).find((i) => i.code === "OPENAI_SUPERVISOR_UNAVAILABLE")?.message || review.summary || "unavailable";
    const reason = /OPENAI_API_KEY absent/i.test(msg) ? "OPENAI_API_KEY missing in this environment" : String(msg).replace(/sk-[A-Za-z0-9_-]+/g, "sk-redacted").slice(0, 120);
    return { kind: "unavailable", reason };
  }
  return { kind: "verdict", decision: String(review.decision || "UNKNOWN"), summary: String(review.summary || "").slice(0, 200) };
}

export function supervisorBackoffActive(until: string | null | undefined, now: Date): boolean {
  const t = Date.parse(until || "");
  return Number.isFinite(t) && now.getTime() < t;
}
