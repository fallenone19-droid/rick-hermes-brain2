import fs from "node:fs";
import path from "node:path";
import type { RickEvalLatestFile, RickEvalReport } from "./types";

export function rickEvalsDir(hermesHome: string): string {
  return path.join(hermesHome, "rick-evals");
}

export function writeRickEvalReport(hermesHome: string, report: RickEvalReport): string {
  // Only a real model run may become Rick's eval score. The rubric self-check always scores 100 and means nothing here.
  if (report.runKind !== "model_run" || !report.modelId) throw new Error("rick_evals_only_model_runs_are_saved");
  const dir = rickEvalsDir(hermesHome);
  fs.mkdirSync(dir, { recursive: true });
  const latestPath = path.join(dir, "latest.json");
  const payload: RickEvalLatestFile = { kind: "rick_evals_latest_v1", ...report };
  fs.writeFileSync(latestPath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  const stamp = report.finishedAt.replace(/[:.]/g, "-");
  const slug = String(report.modelId || "model").replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 60);
  const historyPath = path.join(dir, "history", `${stamp}--${slug}.json`);
  fs.mkdirSync(path.dirname(historyPath), { recursive: true });
  fs.writeFileSync(historyPath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  return latestPath;
}

export function readRickEvalLatest(hermesHome: string): RickEvalLatestFile | null {
  const file = path.join(rickEvalsDir(hermesHome), "latest.json");
  try {
    if (!fs.existsSync(file)) return null;
    const parsed = JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "")) as RickEvalLatestFile;
    if (parsed?.kind !== "rick_evals_latest_v1") return null;
    return parsed;
  } catch {
    return null;
  }
}

export type ModelSwitchRecord = {
  model: string;
  updatedAt: string;
};

export function readActiveModel(hermesHome: string): ModelSwitchRecord | null {
  const file = path.join(rickEvalsDir(hermesHome), "active-model.json");
  try {
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "")) as ModelSwitchRecord;
  } catch {
    return null;
  }
}

export function writeActiveModel(hermesHome: string, model: string, now = new Date()): void {
  const dir = rickEvalsDir(hermesHome);
  fs.mkdirSync(dir, { recursive: true });
  const payload: ModelSwitchRecord = { model, updatedAt: now.toISOString() };
  fs.writeFileSync(
    path.join(dir, "active-model.json"),
    `${JSON.stringify(payload, null, 2)}\n`,
    "utf8",
  );
}

export const DEFAULT_EVAL_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export function evalFreshness(
  latest: RickEvalLatestFile | null,
  now = new Date(),
  maxAgeMs = DEFAULT_EVAL_MAX_AGE_MS,
): { fresh: boolean; reason: string } {
  if (!latest) return { fresh: false, reason: "NO_EVAL_RUN" };
  if (!latest.ok) return { fresh: false, reason: "LAST_EVAL_FAILED" };
  const finished = Date.parse(latest.finishedAt);
  if (!Number.isFinite(finished)) return { fresh: false, reason: "BAD_TIMESTAMP" };
  if (now.getTime() - finished > maxAgeMs) return { fresh: false, reason: "EVAL_STALE" };
  return { fresh: true, reason: "OK" };
}

export const MODEL_SWITCH_MAX_DROP = 5;
export const MODEL_SWITCH_AREA_FLOOR = 60;

/** The newest saved model run for one model id, or null. */
export function readModelRun(hermesHome: string, modelId: string): RickEvalLatestFile | null {
  const dir = path.join(rickEvalsDir(hermesHome), "history");
  try {
    const rows = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith(".json"))
      .sort()
      .reverse();
    for (const f of rows) {
      const parsed = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8").replace(/^\uFEFF/, "")) as RickEvalLatestFile;
      if (parsed?.runKind === "model_run" && parsed.modelId === modelId) return parsed;
    }
  } catch {
    /* no history yet */
  }
  return null;
}

/**
 * A model switch is allowed only when the TARGET model itself has a fresh, passing run on the fixed tasks, no
 * area under the floor, and (if an active model has a run) it is not worse than that model by more than
 * MODEL_SWITCH_MAX_DROP points. A run of some other model never counts.
 */
export function assertModelSwitchAllowed(
  hermesHome: string,
  targetModel: string,
  now = new Date(),
  maxAgeMs = DEFAULT_EVAL_MAX_AGE_MS,
): { allowed: boolean; reason: string } {
  const target = readModelRun(hermesHome, targetModel);
  if (!target) return { allowed: false, reason: "NO_EVAL_FOR_TARGET_MODEL" };
  if (target.graderSelfTest && !target.graderSelfTest.ok) return { allowed: false, reason: "GRADERS_BROKEN" };
  const fresh = evalFreshness(target, now, maxAgeMs);
  if (!fresh.fresh) return { allowed: false, reason: fresh.reason };
  if (target.areas.some((a) => a.score < MODEL_SWITCH_AREA_FLOOR)) return { allowed: false, reason: "AREA_BELOW_FLOOR" };
  const active = readActiveModel(hermesHome);
  if (!active || active.model === targetModel) return { allowed: true, reason: active ? "SAME_MODEL" : "NO_ACTIVE_MODEL" };
  const current = readModelRun(hermesHome, active.model);
  if (current && target.overallScore < current.overallScore - MODEL_SWITCH_MAX_DROP) {
    return { allowed: false, reason: "TARGET_WORSE_THAN_ACTIVE" };
  }
  return { allowed: true, reason: current ? "OK" : "NO_ACTIVE_MODEL_RUN" };
}
