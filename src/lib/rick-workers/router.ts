/**
 * Capability-based WorkerRouter — does not route by title alone.
 */
import { classifyTask } from "./task-classifier";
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

export function inferCapabilities(objective: string): {
  type: WorkerType;
  caps: string[];
} {
  const c = classifyTask(objective);
  return { type: c.type, caps: c.caps };
}

export function routeWorkerTask(
  workers: WorkerDefinition[],
  req: RouteRequest,
  opts?: { preferWorkerId?: string },
): RouteDecision {
  const classified = classifyTask(req.objective);
  const inferred = { type: classified.type, caps: classified.caps };
  const type = req.forceType ?? req.preferredType ?? inferred.type;
  const needed =
    req.requiredCapabilities?.length
      ? req.requiredCapabilities
      : inferred.caps;

  if (type === "GENERAL" && needed.length === 0) {
    return {
      ok: false,
      code: "NO_CAPABLE_WORKER",
      detail: `Not sure which worker fits (${classified.reason}) — refuse guessing: ask which kind of work this is (coding, research, writing, analysis, verification or media)`,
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
    reason: `Matched ${type} via capabilities [${needed.join(", ") || "type"}] cost=${chosen.costTier}${req.forceType || req.preferredType ? "" : ` (${classified.reason})`}`,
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
