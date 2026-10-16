/**
 * Hybrid compute routing (Michael, 2026-10-15 22:17 and 10-16 10:28). Policy only: it decides WHERE a request should run
 * and says why. It is not wired to any job yet, because until the dual-3090 PC exists nothing changes (everything runs on
 * Cursor, Claude Code, the OpenAI Supervisor and Ollama as today). Ships OFF; the 3090 stage turns it on.
 *
 * Layout once the PC exists: GPU 1 = Rick's brain (~30B Apache model), GPU 2 = creative (Wan 2.2, FLUX, voices); at night
 * both on video batches. Serving: vLLM (Apache-2.0) main, Ollama (MIT) fallback, ExLlamaV2 (MIT) only if single-user speed
 * matters. Target: about 90% of requests local.
 */
export type Provider = "local" | "cursor" | "claude" | "none";

export type TaskType = "loop_change" | "refactor" | "security" | "code" | "research" | "bulk" | "routine";

export interface RouteRequest {
  readonly taskType: TaskType;
  /** Size of the prompt plus expected context, in tokens. */
  readonly promptTokens: number;
  /** The context window of the local model that would serve this. */
  readonly localContextWindow: number;
  /** Local self-check or eval/Supervisor score, 0..1, from a first local attempt (omit before one). */
  readonly localScore?: number;
  /** How many times local already failed this same task. */
  readonly priorLocalFailures?: number;
  /** Customer-facing, money or public: needs a cloud review before it reaches Michael. */
  readonly highStakes?: boolean;
  /** False before the 3090 PC exists or while the model server is down. */
  readonly localAvailable: boolean;
  /** Month-to-date cloud spend and cap, in dollars. */
  readonly cloudSpentUsd?: number;
  readonly cloudCapUsd?: number;
}

export type RouteReason =
  | "NO_LOCAL"
  | "TASK_TYPE"
  | "TOO_BIG_FOR_LOCAL"
  | "TWO_LOCAL_FAILURES"
  | "LOW_CONFIDENCE"
  | "LOCAL_DEFAULT"
  | "CODE_TO_CURSOR"
  | "BUDGET_CAPPED";

export interface RouteDecision {
  readonly provider: Provider;
  readonly reason: RouteReason;
  readonly detail: string;
  /** True when the request left the local default. */
  readonly escalated: boolean;
  /** Local does the work, but a cloud model must check it before it reaches Michael (high stakes). */
  readonly cloudReview: boolean;
  /** A cap stopped the cloud: Michael must decide. */
  readonly needsMichael: boolean;
}

export const CONTEXT_HEADROOM = 0.8;
export const LOW_CONFIDENCE_BELOW = 0.6;
export const BUDGET_WARN_AT = 0.8;

export type BudgetState = "ok" | "warn" | "capped";

export function budgetState(spentUsd = 0, capUsd = 0): { state: BudgetState; pct: number } {
  if (!(capUsd > 0)) return { state: "ok", pct: 0 };
  const pct = Math.round((spentUsd / capUsd) * 100);
  return { state: spentUsd >= capUsd ? "capped" : spentUsd / capUsd >= BUDGET_WARN_AT ? "warn" : "ok", pct };
}

const cloudFor = (t: TaskType): Provider => (t === "code" || t === "refactor" ? "cursor" : "claude");

export function routeRequest(req: RouteRequest): RouteDecision {
  const make = (provider: Provider, reason: RouteReason, detail: string, extra: Partial<RouteDecision> = {}): RouteDecision => ({
    provider,
    reason,
    detail,
    escalated: provider !== "local" && provider !== "none",
    cloudReview: false,
    needsMichael: false,
    ...extra,
  });
  const toCloud = (reason: RouteReason, detail: string): RouteDecision => {
    if (budgetState(req.cloudSpentUsd, req.cloudCapUsd).state === "capped") {
      return make("none", "BUDGET_CAPPED", `The monthly cloud budget is used up, so "${detail}" was not sent to the cloud. Michael decides.`, { escalated: false, needsMichael: true });
    }
    return make(cloudFor(req.taskType), reason, detail);
  };

  // Nothing local to use yet (the 3090 PC does not exist, or the model server is down): today's setup.
  if (!req.localAvailable) return toCloud("NO_LOCAL", "no local model is available");
  // (1) task type
  if (req.taskType === "loop_change" || req.taskType === "security") return toCloud("TASK_TYPE", `${req.taskType.replace("_", " ")} goes straight to Claude`);
  if (req.taskType === "refactor") return toCloud("TASK_TYPE", "a big refactor goes straight to Cursor");
  // Code is Cursor's job (the hybrid rule), unless local coding workers are adopted later.
  if (req.taskType === "code") return toCloud("CODE_TO_CURSOR", "coding workers run on Cursor");
  // (2) size
  if (req.promptTokens > req.localContextWindow * CONTEXT_HEADROOM) {
    return toCloud("TOO_BIG_FOR_LOCAL", `${req.promptTokens} tokens does not fit the local window of ${req.localContextWindow}`);
  }
  // (4) failure: two local failures on the same task
  if ((req.priorLocalFailures ?? 0) >= 2) return toCloud("TWO_LOCAL_FAILURES", "local failed this task twice");
  // (3) confidence: below the threshold, retry once in the cloud
  if (req.localScore !== undefined && req.localScore < LOW_CONFIDENCE_BELOW) {
    return toCloud("LOW_CONFIDENCE", `local score ${req.localScore.toFixed(2)} is below ${LOW_CONFIDENCE_BELOW}`);
  }
  // (5) stakes: local drafts, the cloud checks before Michael sees it
  if (req.highStakes) {
    const review = budgetState(req.cloudSpentUsd, req.cloudCapUsd).state !== "capped";
    return make("local", "LOCAL_DEFAULT", review ? "high stakes: local drafts, cloud reviews before it reaches Michael" : "high stakes, but the cloud budget is used up: held for Michael", {
      cloudReview: review,
      needsMichael: !review,
    });
  }
  return make("local", "LOCAL_DEFAULT", "volume work stays local");
}

export interface RouteRecord {
  readonly at: string;
  readonly taskType: TaskType;
  readonly provider: Provider;
  readonly reason: RouteReason;
}

/** One plain log line per job: which provider ran it and why (extends PR 595's provider logging). */
export function routeLogLine(req: RouteRequest, d: RouteDecision, at = new Date()): string {
  return `${at.toISOString()} ${req.taskType} -> ${d.provider} (${d.reason}): ${d.detail}${d.cloudReview ? " [cloud review]" : ""}`;
}

/** For the Health page: local versus cloud share and the reasons for leaving local. */
export function shareSummary(records: readonly RouteRecord[]): { total: number; localPct: number; cloudPct: number; reasons: Record<string, number> } {
  const counted = records.filter((r) => r.provider !== "none");
  const local = counted.filter((r) => r.provider === "local").length;
  const reasons: Record<string, number> = {};
  for (const r of counted) if (r.provider !== "local") reasons[r.reason] = (reasons[r.reason] ?? 0) + 1;
  const pct = (n: number) => (counted.length ? Math.round((n / counted.length) * 100) : 0);
  return { total: counted.length, localPct: pct(local), cloudPct: counted.length ? 100 - pct(local) : 0, reasons };
}
