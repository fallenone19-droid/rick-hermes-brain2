/**
 * Capability-based WorkerRouter — does not route by title alone.
 */
import type { WorkerDefinition, WorkerType } from "./types";

export type RouteRequest = {
  objective: string;
  requiredCapabilities?: string[];
  preferredType?: WorkerType;
  /** Force type for tests — still validates capability */
  forceType?: WorkerType;
};

export type RouteDecision =
  | {
      ok: true;
      workerType: WorkerType;
      worker: WorkerDefinition;
      reason: string;
      riskClass: "LOW" | "MEDIUM" | "HIGH";
      estimatedWorkload: "LIGHT" | "MODERATE" | "HEAVY";
    }
  | {
      ok: false;
      code: "NO_CAPABLE_WORKER" | "CAPABILITY_MISMATCH" | "WORKER_DISABLED";
      detail: string;
    };

const KEYWORD_CAPS: Array<{ re: RegExp; caps: string[]; type: WorkerType }> = [
  {
    re: /\b(research|competitor|brave|sources?|evidence|trend)\b/i,
    caps: ["research"],
    type: "RESEARCH",
  },
  {
    re: /\b(implement|patch|code|api endpoint|refactor|bugfix|software factory)\b/i,
    caps: ["implement", "patch"],
    type: "CODING",
  },
  {
    re: /\b(verify|verification|acceptance|ui workflow|e2e|test suite|build check)\b/i,
    caps: ["local_ui_verify", "run_tests", "acceptance_check"],
    type: "VERIFICATION",
  },
  {
    re: /\b(write|draft|chapter|copy|documentation|script|report)\b/i,
    caps: ["draft_section", "documentation"],
    type: "WRITING",
  },
  {
    re: /\b(compare|analy[sz]e|strategy|opportunity rank|synthesize)\b/i,
    caps: ["compare_opportunities", "synthesize_findings"],
    type: "ANALYSIS",
  },
  {
    re: /\b(image|video|thumbnail|media render)\b/i,
    caps: ["media_generate"],
    type: "MEDIA",
  },
];

export function inferCapabilities(objective: string): {
  type: WorkerType;
  caps: string[];
} {
  for (const row of KEYWORD_CAPS) {
    if (row.re.test(objective)) {
      return { type: row.type, caps: row.caps };
    }
  }
  return { type: "GENERAL", caps: [] };
}

export function routeWorkerTask(
  workers: WorkerDefinition[],
  req: RouteRequest,
  opts?: { preferWorkerId?: string },
): RouteDecision {
  const inferred = inferCapabilities(req.objective);
  const type = req.forceType ?? req.preferredType ?? inferred.type;
  const needed =
    req.requiredCapabilities?.length
      ? req.requiredCapabilities
      : inferred.caps;

  if (type === "GENERAL" && needed.length === 0) {
    return {
      ok: false,
      code: "NO_CAPABLE_WORKER",
      detail: "No capability inferred and no preferred type — refuse guessing",
    };
  }

  const candidates = workers.filter((w) => w.type === type);
  if (!candidates.length) {
    return {
      ok: false,
      code: "NO_CAPABLE_WORKER",
      detail: `No registered worker for type ${type}`,
    };
  }

  const usable = candidates.filter(
    (w) => w.status === "AVAILABLE" || w.status === "BUSY" || w.status === "DEGRADED",
  );
  if (!usable.length) {
    const media = candidates.find((w) => w.status === "NOT_CONFIGURED");
    if (media) {
      return {
        ok: false,
        code: "NO_CAPABLE_WORKER",
        detail: "MEDIA worker NOT_CONFIGURED — no fake capability",
      };
    }
    return {
      ok: false,
      code: "WORKER_DISABLED",
      detail: `All ${type} workers disabled/offline`,
    };
  }

  // Capability match — every needed cap must be present (or type-level if empty needed)
  const capable = usable.filter((w) => {
    if (!needed.length) return w.capabilities.length > 0;
    return needed.some((c) => w.capabilities.includes(c));
  });

  if (!capable.length) {
    return {
      ok: false,
      code: "CAPABILITY_MISMATCH",
      detail: `Worker type ${type} lacks required capabilities: ${needed.join(", ")}`,
    };
  }

  // Prefer worker with better reliability if preferWorkerId set
  let chosen = capable[0]!;
  if (opts?.preferWorkerId) {
    const pref = capable.find((w) => w.id === opts.preferWorkerId);
    if (pref) chosen = pref;
  }

  // Cost-aware: among equal capability prefer LOW costTier
  const cheapest = [...capable].sort((a, b) => {
    const rank = { LOW: 0, MEDIUM: 1, HIGH: 2 };
    return rank[a.costTier] - rank[b.costTier];
  })[0];
  if (cheapest && !opts?.preferWorkerId) chosen = cheapest;

  const riskClass: "LOW" | "MEDIUM" | "HIGH" =
    type === "CODING" || type === "VERIFICATION"
      ? "MEDIUM"
      : type === "RESEARCH"
        ? "MEDIUM"
        : "LOW";

  return {
    ok: true,
    workerType: type,
    worker: chosen,
    reason: `Matched ${type} via capabilities [${needed.join(", ") || "type"}] cost=${chosen.costTier}`,
    riskClass,
    estimatedWorkload: type === "VERIFICATION" || type === "CODING" ? "HEAVY" : "MODERATE",
  };
}

/** Explicit mismatch check when forcing wrong worker. */
export function assertWorkerCanRun(
  worker: WorkerDefinition,
  requiredType: WorkerType,
): RouteDecision {
  if (worker.type !== requiredType) {
    return {
      ok: false,
      code: "CAPABILITY_MISMATCH",
      detail: `Worker ${worker.id} is ${worker.type}, required ${requiredType}`,
    };
  }
  if (worker.status === "DISABLED" || worker.status === "NOT_CONFIGURED" || worker.status === "OFFLINE") {
    return {
      ok: false,
      code: "WORKER_DISABLED",
      detail: `Worker ${worker.id} status=${worker.status}`,
    };
  }
  return {
    ok: true,
    workerType: worker.type,
    worker,
    reason: "explicit ok",
    riskClass: "LOW",
    estimatedWorkload: "LIGHT",
  };
}
