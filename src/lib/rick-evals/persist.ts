import fs from "node:fs";
import path from "node:path";
import type { RickEvalLatestFile, RickEvalReport } from "./types";

export function rickEvalsDir(hermesHome: string): string {
  return path.join(hermesHome, "rick-evals");
}

export function writeRickEvalReport(hermesHome: string, report: RickEvalReport): string {
  const dir = rickEvalsDir(hermesHome);
  fs.mkdirSync(dir, { recursive: true });
  const latestPath = path.join(dir, "latest.json");
  const payload: RickEvalLatestFile = { kind: "rick_evals_latest_v1", ...report };
  fs.writeFileSync(latestPath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  const stamp = report.finishedAt.replace(/[:.]/g, "-");
  const historyPath = path.join(dir, "history", `${stamp}.json`);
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

export function assertModelSwitchAllowed(
  hermesHome: string,
  targetModel: string,
  now = new Date(),
  maxAgeMs = DEFAULT_EVAL_MAX_AGE_MS,
): { allowed: boolean; reason: string } {
  const latest = readRickEvalLatest(hermesHome);
  const fresh = evalFreshness(latest, now, maxAgeMs);
  if (!fresh.fresh) {
    return { allowed: false, reason: fresh.reason };
  }
  const active = readActiveModel(hermesHome);
  if (!active) {
    return { allowed: true, reason: "NO_ACTIVE_MODEL" };
  }
  if (active.model === targetModel) {
    return { allowed: true, reason: "SAME_MODEL" };
  }
  const finished = Date.parse(latest!.finishedAt);
  const activeAt = Date.parse(active.updatedAt);
  if (
    Number.isFinite(finished) &&
    Number.isFinite(activeAt) &&
    finished < activeAt
  ) {
    return { allowed: false, reason: "EVAL_BEFORE_LAST_MODEL_CHANGE" };
  }
  return { allowed: true, reason: "OK" };
}
